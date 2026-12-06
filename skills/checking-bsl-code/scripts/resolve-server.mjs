import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync,
} from 'node:fs';
import { homedir, platform } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

function cacheRoot(version) {
  const base = process.env.LOCALAPPDATA || process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(base, '1c-agent-skills', 'bsl-language-server', version);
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

async function download(version, name, digest, cache) {
  const target = join(cache, name);
  if (existsSync(target)) return target;
  mkdirSync(cache, { recursive: true });
  const url = `https://github.com/1c-syntax/bsl-language-server/releases/download/v${version}/${name}`;
  process.stderr.write(`Скачиваю ${url} в ${cache}\n`);
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`не скачать ${name}: HTTP ${response.status}`);
  const staging = mkdtempSync(join(cache, 'download-'));
  try {
    const partial = join(staging, name);
    const hash = createHash('sha256');
    const body = Readable.fromWeb(response.body);
    body.on('data', (chunk) => hash.update(chunk));
    await pipeline(body, createWriteStream(partial));
    if (hash.digest('hex') !== digest) throw new Error(`sha256 ${name} не совпал с релизом`);
    try {
      renameSync(partial, target);
    } catch (error) {
      // Windows может запретить замену JAR, уже открытого другим процессом.
      if (!existsSync(target)) throw error;
    }
    return target;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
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
  throw new Error(`не распаковать ${zip}: нужен ${tries.map(([c]) => c).join(' или ')}`);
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

// Хеши опубликованных GitHub-ассетов передаёт потребитель вместе с версией.
export async function resolveServer(version, hashes, given) {
  const { java, major } = javaMajor();
  if (given) {
    if (!existsSync(given)) throw new Error(`BSL LS не найден: ${given}`);
    if (given.endsWith('.jar')) {
      if (!major) throw new Error('для .jar нужна Java в PATH или JAVA_HOME (для закреплённой версии — Java 21+)');
      return { cmd: java, prefix: ['-jar', given] };
    }
    return { cmd: resolve(given), prefix: [] };
  }
  const cache = cacheRoot(version);
  if (major >= 21) {
    const jar = await download(version, `bsl-language-server-${version}-exec.jar`, hashes.jar, cache);
    return { cmd: java, prefix: ['-jar', jar] };
  }
  const system = platform();
  const suffix = { linux: 'nix', win32: 'win', darwin: 'mac' }[system];
  if (!suffix) throw new Error(`нет сборки BSL LS для ${system}; установите Java 21+`);
  const legacyImage = join(cache, 'image');
  if (existsSync(legacyImage)) {
    const launcher = findLauncher(legacyImage);
    if (launcher) {
      restoreExecutable(legacyImage);
      return { cmd: launcher, prefix: [] };
    }
  }

  // Старые версии распаковывали архив прямо в image. После прерывания там могут
  // остаться отдельные файлы. Новую сборку публикуем целиком, из временного каталога.
  const image = join(cache, 'runtime');
  if (existsSync(image)) {
    const launcher = findLauncher(image);
    if (!launcher) throw new Error(`в кэше ${image} отсутствует bsl-language-server`);
    return { cmd: launcher, prefix: [] };
  }
  const zip = await download(version, `bsl-language-server_${suffix}.zip`, hashes[system], cache);
  const staging = mkdtempSync(join(cache, 'unpack-'));
  try {
    unzip(zip, staging);
    if (!findLauncher(staging)) throw new Error(`в ${zip} нет исполняемого bsl-language-server`);
    try {
      renameSync(staging, image);
    } catch (error) {
      // Другой процесс мог успеть опубликовать ту же проверенную сборку.
      if (!existsSync(image) || !findLauncher(image)) throw error;
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  return { cmd: findLauncher(image), prefix: [] };
}
