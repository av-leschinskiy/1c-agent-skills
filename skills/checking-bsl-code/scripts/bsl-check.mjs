#!/usr/bin/env node
// Проверка кода 1С BSL Language Server: скачивает закреплённую версию в кэш пользователя,
// анализирует каталоги исходников, печатает замечания и возвращает код:
// 0 — нет замечаний уровня --fail-on и выше, 1 — есть, 2 — ошибка вызова или запуска.
// Запуск и опции — node bsl-check.mjs --help.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, createWriteStream, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync,
  readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { homedir, platform, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const VERSION = '1.0.7';
const RELEASE = `https://github.com/1c-syntax/bsl-language-server/releases/download/v${VERSION}`;
// sha256 ассетов релиза v1.0.7 — из GitHub API релиза (поле digest).
const ASSETS = {
  jar: { name: `bsl-language-server-${VERSION}-exec.jar`, sha256: '9f62765edd344d66456da24c906eaf623a03c56e90e5aafee466200100909f64' },
  win32: { name: 'bsl-language-server_win.zip', sha256: 'fed523e3b6d1d64c65a0df08ff74088c4d26eb3c550a2ff776c84ac2c8655c30' },
  linux: { name: 'bsl-language-server_nix.zip', sha256: 'af6ba0184e284aa866745b074510e001bae67c07cfe41e533b99f3cb5e71304e' },
  darwin: { name: 'bsl-language-server_mac.zip', sha256: 'c889da055738204817a140fae3e68429fae839060c6b5edcc3da4fe7a5eff53c' },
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
                        например main или HEAD; в отчёте только замечания на изменённых строках
  --fail-on <уровень>   error (по умолчанию), warning, information или hint: с какого уровня
                        замечания дают код 1
  --bsl-ls <путь>       свой BSL LS: .jar (нужна Java 17+) или исполняемый файл;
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

function cacheRoot() {
  const base = process.env.LOCALAPPDATA || process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(base, '1c-agent-skills', 'bsl-language-server', VERSION);
}

function javaMajor() {
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java';
  const run = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (run.error || run.status !== 0) return { java, major: 0 };
  const m = /version "(\d+)(?:\.(\d+))?/.exec(`${run.stderr}${run.stdout}`);
  if (!m) return { java, major: 0 };
  const major = m[1] === '1' ? Number(m[2]) : Number(m[1]);
  return { java, major };
}

async function download(asset, target) {
  if (existsSync(target)) return;
  mkdirSync(dirname(target), { recursive: true });
  const url = `${RELEASE}/${asset.name}`;
  process.stderr.write(`Скачиваю ${url} (один раз, в ${dirname(target)})\n`);
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) fail(`не скачать ${url}: HTTP ${response.status}`);
  const partial = `${target}.part`;
  const hash = createHash('sha256');
  const body = Readable.fromWeb(response.body);
  body.on('data', (chunk) => hash.update(chunk));
  await pipeline(body, createWriteStream(partial));
  const digest = hash.digest('hex');
  if (digest !== asset.sha256) {
    rmSync(partial, { force: true });
    fail(`sha256 ${asset.name} не совпал: ${digest}, ожидался ${asset.sha256}`);
  }
  renameSync(partial, target);
}

function unzip(zip, dir) {
  mkdirSync(dir, { recursive: true });
  const tries = platform() === 'linux'
    ? [['unzip', ['-q', '-o', zip, '-d', dir]], ['python3', ['-I', '-m', 'zipfile', '-e', zip, dir]], ['bsdtar', ['-xf', zip, '-C', dir]]]
    : [['tar', ['-xf', zip, '-C', dir]]];
  for (const [cmd, cmdArgs] of tries) {
    const run = spawnSync(cmd, cmdArgs, { stdio: 'ignore' });
    if (!run.error && run.status === 0) {
      restoreExecutable(dir);
      return;
    }
  }
  fail(`не распаковать ${zip}: нужен ${tries.map(([c]) => c).join(' или ')}`);
}

// unzip из Python и часть других распаковщиков теряют права: лаунчер и Java сборки
// остаются без флага исполнения. Возвращаем его файлам в bin/, MacOS/ и jspawnhelper.
function restoreExecutable(dir) {
  if (platform() === 'win32') return;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (['bin', 'MacOS'].includes(basename(current)) || entry.name === 'jspawnhelper') {
        chmodSync(path, statSync(path).mode | 0o755);
      }
    }
  }
}

function findLauncher(dir) {
  const names = platform() === 'win32' ? ['bsl-language-server.exe'] : ['bsl-language-server'];
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (names.includes(entry.name) && (platform() === 'win32' || ['bin', 'MacOS'].includes(basename(current)))) return path;
    }
  }
  return undefined;
}

async function resolveServer(explicit) {
  const given = explicit || process.env.BSL_LANGUAGE_SERVER;
  const { java, major } = javaMajor();
  if (given) {
    if (!existsSync(given)) fail(`BSL LS не найден: ${given}`);
    if (given.endsWith('.jar')) {
      if (major < 17) fail('для .jar нужна Java 17+ в PATH или JAVA_HOME');
      return { cmd: java, prefix: ['-jar', given] };
    }
    return { cmd: given, prefix: [] };
  }
  const cache = cacheRoot();
  if (major >= 17) {
    const jar = join(cache, ASSETS.jar.name);
    await download(ASSETS.jar, jar);
    return { cmd: java, prefix: ['-jar', jar] };
  }
  const asset = ASSETS[platform()];
  if (!asset) fail(`нет сборки BSL LS для ${platform()}; поставьте Java 17+`);
  const imageDir = join(cache, 'image');
  let launcher = existsSync(imageDir) ? findLauncher(imageDir) : undefined;
  if (launcher) restoreExecutable(imageDir);
  if (!launcher) {
    const zip = join(cache, asset.name);
    await download(asset, zip);
    rmSync(imageDir, { recursive: true, force: true });
    unzip(zip, imageDir);
    launcher = findLauncher(imageDir);
    if (!launcher) fail(`в ${asset.name} нет исполняемого bsl-language-server`);
  }
  return { cmd: launcher, prefix: [] };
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
    if (ranges.length > 0) changes.set(path, ranges);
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
const sources = args.src.map((src) => resolve(src));
const changed = args.changed ? changedLines(args.changed, sources) : undefined;
const failRank = LEVELS.indexOf(args.failOn);

const issues = [];
let server;
let files = 0;
for (const srcDir of sources) {
  if (!existsSync(srcDir) || !statSync(srcDir).isDirectory()) fail(`нет каталога ${srcDir}`);
  const out = resolve(args.out, basename(srcDir));
  const reportFile = join(out, 'bsl-json.json');
  rmSync(reportFile, { force: true });
  const changes = changed && new Map([...changed].filter(([path]) => isInside(srcDir, path)));
  if (changes?.size === 0) {
    process.stderr.write(`${srcDir}: нет новых или изменённых строк BSL/OS\n`);
    continue;
  }
  server ??= await resolveServer(args.bslLs);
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
