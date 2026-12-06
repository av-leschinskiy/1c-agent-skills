#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { resolveServer } from '../../skills/checking-bsl-code/scripts/resolve-server.mjs';

// Эта версия поддерживает register_workspace_folder у клиентов без MCP roots.
const VERSION = '1.1.0-rc.10';
const HASHES = {
  jar: 'ea6ebb5bcb46d92a6afd44db07d9ea5bb2c60f1f4c5ce77e1c79097004fd8ae7',
  win32: '695a81b41ad49cc0bb8dae36f94c152275b16ae5bf6ae2fc550136897008b03d',
  linux: '6457c9ddea82cd639068d261a0796ae24defcd115ac4670dcd0ae63b21c49e25',
  darwin: '301b17aa99ea9a758b5055a4b68e14c38dcc84182c0a78ab17ef35c40acb4d36',
};

try {
  const { cmd, prefix } = await resolveServer(VERSION, HASHES, process.env.BSL_MCP_SERVER);
  const child = spawn(cmd, [...prefix, 'mcp'], { stdio: 'inherit' });
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
  child.on('error', (error) => {
    console.error(`bsl-language-server: ${error.message}`);
    process.exitCode = 1;
  });
  child.on('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
} catch (error) {
  console.error(`bsl-language-server: ${error.message}`);
  process.exitCode = 1;
}
