"""Run the HTTP suite in a disposable local 1C file database on Linux with Apache 2.4."""

import argparse
import base64
import http.client
import os
import secrets
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = "СервисОбъектов"


def test_config(work, writer, reader):
    # Only the disposable copy can bootstrap accounts. Never run this in an existing infobase.
    config = shutil.copytree(ROOT / "tests/fixture", work / "configuration")
    (config / "Ext").mkdir()
    module = (ROOT / "tests/bootstrap.bsl").read_text(encoding="utf-8-sig")
    module = module.replace("@writer@", writer).replace("@reader@", reader)
    (config / "Ext/SessionModule.bsl").write_text(module, encoding="utf-8-sig", newline="\r\n")
    return config


def prepare(work, ibcmd, config, cfe):
    def run(*args):
        subprocess.run([ibcmd, *args, f"--data={work}/data", f"--db-path={work}/base"],
                       cwd=work, check=True, stdin=subprocess.DEVNULL)

    run("infobase", "create")
    for src, options in [(config, []), (cfe or ROOT / "extensions" / EXTENSION, [f"--extension={EXTENSION}"])]:
        run("config", "load" if src == cfe else "import", *options, str(src))
        run("config", "apply", *options, "--force")
        run("config", "check", *options)
    run("extension", "list")


def configure(work, platform, port):
    (work / "web").mkdir()
    db = escape(str(work / "base"), {'"': '&quot;'})
    (work / "default.vrd").write_text(f"""<?xml version="1.0" encoding="UTF-8"?>
<point xmlns="http://v8.1c.ru/8.2/virtual-resource-system" base="/" ib="File=&quot;{db}&quot;;">
  <httpServices publishExtensionsByDefault="true"/>
</point>
""", encoding="utf-8")
    config = work / "httpd.conf"
    config.write_text(f"""ServerRoot "{work}"
ServerName localhost
Listen 127.0.0.1:{port}
PidFile httpd.pid
ErrorLog /dev/stderr
DefaultRuntimeDir "{work}"
KeepAlive Off
LoadModule mpm_prefork_module /usr/lib/apache2/modules/mod_mpm_prefork.so
LoadModule authz_core_module /usr/lib/apache2/modules/mod_authz_core.so
LoadModule _1cws_module "{platform}/wsap24.so"
DocumentRoot "{work}/web"
<Directory "{work}/web">
    Require all granted
    SetHandler 1c-application
    ManagedApplicationDescriptor "{work}/default.vrd"
</Directory>
""", encoding="utf-8")
    return config


def bootstrap(port):
    # The first anonymous session creates the two temporary users before any tests run.
    client = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
    try:
        client.request("GET", "/hs/objects/types?q=.&limit=1")
        response = client.getresponse()
        if response.status != 200:
            raise RuntimeError(f"Test users setup failed (HTTP {response.status})")
        response.read()
    finally:
        client.close()


def run_tests(work, platform, writer, reader):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        config = configure(work, platform, port)
    with subprocess.Popen(["apache2", "-X", "-f", str(config)], cwd=work) as server:
        try:
            for _ in range(100):
                if server.poll() is not None:
                    raise RuntimeError("Apache failed to start")
                if (work / "httpd.pid").exists():
                    try:
                        with socket.create_connection(("127.0.0.1", port), timeout=1):
                            break
                    except OSError:
                        pass
                time.sleep(0.1)
            else:
                raise TimeoutError("Apache did not start")
            bootstrap(port)
            os.environ.update(ONEC_HTTP_URL=f"http://127.0.0.1:{port}", ONEC_WRITE_FIXTURE="1", ONEC_EXTENDED_FIXTURE="1",
                              ONEC_USER="writer", ONEC_PASSWORD=writer, ONEC_FIXTURE_READER="reader",
                              ONEC_READER_PASSWORD=reader)
            # Check the installed version and RPC contract with the restricted account.
            env = dict(os.environ, ONEC_AUTHORIZATION="Basic " + base64.b64encode(("reader:" + reader).encode()).decode())
            subprocess.run([sys.executable, str(ROOT / "scripts/doctor.py"), "objects"], check=True, env=env)
            tests = unittest.defaultTestLoader.discover(str(ROOT / "mcp/objects"), pattern="test_http.py")
            result = unittest.TextTestRunner(verbosity=2).run(tests)
            if not result.wasSuccessful() or not result.testsRun or result.skipped:
                raise SystemExit(1)
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cfe", type=Path, help="Load a local build instead of the extension source")
    args = parser.parse_args()
    if args.cfe:
        args.cfe = args.cfe.resolve(strict=True)
    ibcmd = shutil.which("ibcmd")
    if not ibcmd or not shutil.which("apache2") or not sys.platform.startswith("linux") or os.getuid() == 0:
        sys.exit("Run as a non-root Linux user with ibcmd and apache2 on PATH")
    platform = Path(ibcmd).resolve().parent
    with tempfile.TemporaryDirectory(prefix="test-objects-") as directory:
        work = Path(directory).resolve()
        writer, reader = secrets.token_hex(24), secrets.token_hex(24)
        prepare(work, ibcmd, test_config(work, writer, reader), args.cfe)
        run_tests(work, platform, writer, reader)
