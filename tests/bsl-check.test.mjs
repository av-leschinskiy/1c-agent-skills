import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../skills/checking-bsl-code/scripts/bsl-check.mjs', import.meta.url));
const valid = 'Процедура Проверить()\n\tЕсли Истина Тогда\n\t\tСообщить("OK");\n\tКонецЕсли;\nКонецПроцедуры\n';
const broken = valid.replace('\tКонецЕсли;\n', '');

function project(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'bsl-test-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  function write(name, code) {
    mkdirSync(join(cwd, name, 'src'), {recursive: true});
    writeFileSync(join(cwd, name, 'src', name + '.bsl'), code);
  }
  const git = (...args) => execFileSync('git', args, {cwd});
  function check(...args) {
    const result = spawnSync(process.execPath, [cli, '--src', 'one/src', '--out', 'reports', ...args],
      {cwd, encoding: 'utf8'});
    assert.equal(result.status, 1, result.stderr + result.stdout);
    const paths = [...result.stderr.matchAll(/^Отчёт: (.+)$/gm)].map(m => resolve(cwd, m[1]));
    return paths.map(path => JSON.parse(readFileSync(path, 'utf8')).fileinfos[0]);
  }
  return {write, git, check};
}

test('deletion alone keeps module parse errors and filters old style diagnostics', t => {
  const {write, git, check} = project(t);
  git('init', '--quiet');
  write('one', valid);
  git('add', '.');
  git('-c', 'user.name=test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base');
  write('one', broken);
  const [info] = check('--changed', 'HEAD');
  assert.deepEqual(info.diagnostics.map(d => d.code), ['ParseError']);
});

test('two source roots named src keep both reports', t => {
  const {write, check} = project(t);
  write('one', broken);
  write('two', valid);
  const [one, two] = check('--src', 'two/src');
  assert.match(one.path, /one\.bsl$/);
  assert.match(two.path, /two\.bsl$/);
  assert.ok(one.diagnostics.some(d => d.code === 'ParseError'));
});
