#!/usr/bin/env node
// Проверка кода 1С BSL Language Server: скачивает закреплённую версию в кэш пользователя,
// анализирует каталоги исходников, печатает замечания и возвращает код:
// 0 — нет замечаний уровня --fail-on и выше, 1 — есть, 2 — ошибка вызова или запуска.
// Запуск и опции — node bsl-check.mjs --help.

import { spawnSync } from 'node:child_process';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveServer } from './resolve-server.mjs';

const VERSION = '1.0.7';
const HASHES = {
  jar: '9f62765edd344d66456da24c906eaf623a03c56e90e5aafee466200100909f64',
  win32: 'fed523e3b6d1d64c65a0df08ff74088c4d26eb3c550a2ff776c84ac2c8655c30',
  linux: 'af6ba0184e284aa866745b074510e001bae67c07cfe41e533b99f3cb5e71304e',
  darwin: 'c889da055738204817a140fae3e68429fae839060c6b5edcc3da4fe7a5eff53c',
};
const LEVELS = ['error', 'warning', 'information', 'hint'];
const SKILL_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const DEFAULT_CONFIG = join(SKILL_DIR, 'bsl-language-server.json');

const HELP = `Использование:
  node bsl-check.mjs --src <каталог> [--src <каталог> ...] [опции]

Опции:
  --src <каталог>       каталог исходников: расширение или конфигурация в XML; можно несколько
  --config <файл>       настройки BSL LS; по умолчанию .bsl-language-server.json текущего
                        каталога, иначе настройки скилла
  --out <каталог>       куда писать отчёты; по умолчанию logs/bsl
  --changed <ревизия>   анализировать изменённые и новые модули относительно ревизии git,
                        например main или HEAD; ошибки разбора всего модуля и замечания на изменённых строках
  --fail-on <уровень>   error (по умолчанию), warning, information или hint: с какого уровня
                        замечания дают код 1
  --bsl-ls <путь>       свой BSL LS: .jar (нужна Java 21+) или исполняемый файл;
                        то же — переменная BSL_LANGUAGE_SERVER
  --help                эта справка

Коды: 0 — замечаний уровня --fail-on и выше нет, 1 — есть, 2 — ошибка вызова или запуска.`;

function fail(message) {
  process.stderr.write(`Ошибка: ${message}\n`);
  process.exit(2);
}

function parseArgs(argv) {
  const args = { src: [], out: 'logs/bsl', failOn: 'error' };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) fail(`у ${key} нет значения`);
      i += 1;
      return v;
    };
    if (key === '--help' || key === '-h') { process.stdout.write(`${HELP}\n`); process.exit(0); }
    else if (key === '--src') args.src.push(value());
    else if (key === '--config') args.config = value();
    else if (key === '--out') args.out = value();
    else if (key === '--changed') args.changed = value();
    else if (key === '--fail-on') args.failOn = value().toLowerCase();
    else if (key === '--bsl-ls') args.bslLs = value();
    else fail(`неизвестная опция ${key}; справка — --help`);
  }
  if (args.src.length === 0) fail('нужен хотя бы один --src');
  if (!LEVELS.includes(args.failOn)) fail(`--fail-on: одно из ${LEVELS.join(', ')}`);
  return args;
}

function changedLines(rev, sources) {
  const git = (gitArgs, cwd) => {
    const run = spawnSync('git', ['--literal-pathspecs', ...gitArgs], {
      cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    });
    if (run.error || run.status !== 0) fail(`git ${gitArgs.join(' ')}: ${run.stderr || run.error}`);
    return run.stdout;
  };
  const root = git(['rev-parse', '--show-toplevel']).trim();
  const base = git(['rev-parse', '--verify', '--end-of-options', `${rev}^{commit}`], root).trim();
  const diff = ['diff', '--find-renames', '--no-ext-diff', '--no-textconv', '--no-color'];
  const entries = git([...diff, '--name-status', '-z', '--diff-filter=AMRT', base, '--'], root).split('\0');
  const changes = new Map();

  const modulePath = (name) => {
    const path = resolve(root, name);
    if (/\.(bsl|os)$/.test(name) && sources.some((src) => isInside(src, path))
      && lstatSync(path, { throwIfNoEntry: false })?.isFile()) return normalize(path);
    return undefined;
  };

  for (let i = 0; i < entries.length - 1;) {
    const status = entries[i++][0];
    const previous = status === 'R' ? entries[i++] : undefined;
    const name = entries[i++];
    const path = modulePath(name);
    if (!path) continue;
    if (status === 'A' || status === 'T' || (previous && !/\.(bsl|os)$/.test(previous))) {
      changes.set(path, null);
      continue;
    }
    const paths = previous ? [previous, name] : [name];
    const patch = git([...diff, '--text', '--unified=0', '--inter-hunk-context=0', base, '--', ...paths], root);
    const ranges = [];
    for (const match of patch.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
      const start = Number(match[1]);
      const count = Number(match[2] ?? 1);
      if (count > 0) ranges.push([start, start + count]);
    }
    // A deletion can cause a parse error on a surviving line. Ignore pure renames.
    if (patch.includes('@@ -')) changes.set(path, ranges);
  }

  for (const name of git(['ls-files', '-z', '--others', '--exclude-standard'], root).split('\0')) {
    const path = modulePath(name);
    if (path && !changes.has(path)) changes.set(path, null);
  }
  return changes;
}

function normalize(path) {
  const p = resolve(path);
  return platform() === 'win32' ? p.toLowerCase() : p;
}

function isInside(directory, path) {
  const rel = relative(directory, path);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function exclusionGlob(path) {
  const escape = (segment) => segment.replace(/[\[*?{}]/g, (character) => `[${character}]`);
  if (platform() !== 'win32') return escape(path);
  // BSL LS передаёт Windows glob путь без диска и начального разделителя.
  const segments = path.slice(parse(path).root.length).split(sep);
  return segments.length > 1 ? `**/${segments.slice(1).map(escape).join('/')}` : segments[0];
}

function excludedPaths(src, changes) {
  const included = new Set(changes.keys());
  for (const path of changes.keys()) {
    let parent = dirname(path);
    while (parent !== normalize(src) && !included.has(parent)) {
      included.add(parent);
      parent = dirname(parent);
    }
  }

  const exclusions = [];
  const dirs = [src];
  while (dirs.length > 0) {
    const dir = dirs.pop();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (!included.has(normalize(path))) {
        if (entry.isDirectory()) exclusions.push(`${exclusionGlob(path)}/`);
        else if (entry.isSymbolicLink() || /(?:bsl|os)$/.test(entry.name)) exclusions.push(exclusionGlob(path));
      } else if (entry.isDirectory()) dirs.push(path);
    }
  }
  return exclusions;
}

function readJson(file) {
  if (!existsSync(file)) return undefined;
  const text = readFileSync(file, 'utf8').replace(/^﻿/, '');
  return JSON.parse(text);
}

function analyze(server, src, config, changes) {
  const temp = mkdtempSync(join(tmpdir(), 'bsl-check-'));
  try {
    let runConfig = resolve(config);
    if (changes) {
      const settings = readJson(config);
      settings.excludePaths = [...(settings.excludePaths ?? []), ...excludedPaths(src, changes)];
      runConfig = join(temp, 'config.json');
      writeFileSync(runConfig, JSON.stringify(settings));
    }
    const run = spawnSync(server.cmd, [...server.prefix, '--analyze', '--srcDir', src,
      '--reporter', 'json', '--outputDir', temp, '--configuration', runConfig, '--silent'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const report = readJson(join(temp, 'bsl-json.json'));
    return { run, report };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const args = parseArgs(process.argv.slice(2));
const config = args.config ?? (existsSync('.bsl-language-server.json') ? '.bsl-language-server.json' : DEFAULT_CONFIG);
if (!existsSync(config)) fail(`нет файла настроек ${config}`);
const sources = [...new Set(args.src.map((src) => resolve(src)))];
const changed = args.changed ? changedLines(args.changed, sources) : undefined;
const failRank = LEVELS.indexOf(args.failOn);

const issues = [];
let server;
let files = 0;
const outputs = new Set();
for (const srcDir of sources) {
  if (!existsSync(srcDir) || !statSync(srcDir).isDirectory()) fail(`нет каталога ${srcDir}`);
  const name = basename(srcDir) || 'root';
  let out = resolve(args.out, name);
  for (let n = 2; outputs.has(out.toLowerCase()); n++) out = resolve(args.out, name + '-' + n);
  outputs.add(out.toLowerCase());
  const reportFile = join(out, 'bsl-json.json');
  rmSync(reportFile, { force: true });
  const changes = changed && new Map([...changed].filter(([path]) => isInside(srcDir, path)));
  if (changes?.size === 0) {
    process.stderr.write(`${srcDir}: нет новых или изменённых модулей BSL/OS\n`);
    continue;
  }
  server ??= await resolveServer(VERSION, HASHES, args.bslLs || process.env.BSL_LANGUAGE_SERVER)
    .catch((error) => fail(error.message));
  const { run, report } = analyze(server, srcDir, config, changes);
  if (run.error || run.status !== 0 || !report) {
    fail(`BSL LS не построил отчёт для ${srcDir} (код ${run.status}): ${(run.stderr || String(run.error ?? '')).trim().slice(-2000)}`);
  }
  for (const info of report.fileinfos ?? []) {
    const path = info.path.startsWith('file:') ? fileURLToPath(info.path) : resolve(info.path);
    const ranges = changes?.get(normalize(path));
    if (changes && ranges === undefined) {
      fail(`BSL LS проанализировал модуль вне списка изменений: ${path}. Для --changed нужен BSL LS с поддержкой excludePaths.`);
    }
    if (ranges) {
      info.diagnostics = (info.diagnostics ?? []).filter((diagnostic) => {
        if (diagnostic.code === 'ParseError' || diagnostic.code === 'QueryParseError') return true;
        const line = diagnostic.range.start.line + 1;
        return ranges.some(([start, end]) => line >= start && line < end);
      });
    }
    files += 1;
    for (const d of info.diagnostics ?? []) {
      issues.push({
        path,
        line: d.range.start.line + 1,
        column: d.range.start.character + 1,
        level: String(d.severity).toLowerCase(),
        code: d.code,
        message: d.message,
      });
    }
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(reportFile, JSON.stringify(report, null, 2));
  process.stderr.write(`Отчёт: ${reportFile}\n`);
}

issues.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)
  || a.path.localeCompare(b.path) || a.line - b.line);
const cwd = process.cwd() + sep;
for (const i of issues) {
  const shown = i.path.startsWith(cwd) ? i.path.slice(cwd.length) : i.path;
  process.stdout.write(`${shown}:${i.line}:${i.column}: ${i.level} ${i.code}: ${i.message}\n`);
}
const counts = LEVELS.map((level) => `${level} ${issues.filter((i) => i.level === level).length}`).join(', ');
const failing = issues.filter((i) => LEVELS.indexOf(i.level) <= failRank).length;
process.stdout.write(`Итог: файлов ${files}${changed ? ` (изменённых относительно ${args.changed})` : ''}; ${counts}; `
  + `${failing === 0 ? `замечаний уровня ${args.failOn} и выше нет` : `замечаний уровня ${args.failOn} и выше: ${failing}`}\n`);
process.exit(failing === 0 ? 0 : 1);
