"""Check selected 1C toolkit components without installing or modifying them."""

import argparse
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlsplit
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
SKILLS = {"development": "checking-bsl-code", "testing": "testing-with-yaxunit",
          "ui-testing": "testing-with-vanessa", "testpilot": "testing-with-testpilot"}
EXT = ROOT / "extensions/СервисОбъектов"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_bsl():
    version = subprocess.check_output(["node", "--version"], text=True).strip()
    require(int(version[1:].split(".")[0]) >= 22, "Нужен Node.js 22+")
    print("Node.js", version)
    for path in ("skills/checking-bsl-code/scripts/bsl-check.mjs", "mcp/bsl-language-server/start.mjs"):
        script = ROOT / path
        subprocess.run(["node", "--check", str(script)], check=True)
        pin = re.search(r"const VERSION = '([^']+)'", script.read_text(encoding="utf-8"))
        require(pin, f"Не найдена версия в {path}")
        print(f"{path} — BSL LS {pin[1]} (версия из клона)")


def check_objects():
    url = urlsplit(os.getenv("ONEC_HTTP_URL", ""))
    require(url.scheme in ("http", "https") and url.hostname and url.username is None
            and not url.query and not url.fragment, "Задайте ONEC_HTTP_URL с корнем публикации без учётных данных")
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    auth = os.getenv("ONEC_AUTHORIZATION")
    if auth:
        require(url.scheme == "https" or url.hostname in ("localhost", "127.0.0.1", "::1"),
                "Для отправки авторизации на удалённую машину нужен HTTPS")
        headers["Authorization"] = auth
    connection = http.client.HTTPSConnection if url.scheme == "https" else http.client.HTTPConnection

    def rpc(method, params=None):
        request = {"jsonrpc": "2.0", "method": method, "params": params or {}}
        notify = method == "notifications/initialized"
        if not notify:
            request["id"] = 1
        client = connection(url.hostname, url.port, timeout=10)
        try:
            client.request("POST", url.path.rstrip("/") + "/hs/objects/mcp", json.dumps(request), headers)
            reply = client.getresponse()
            require(reply.status == (202 if notify else 200), f"{method} — HTTP {reply.status}")
            if not notify:
                body = json.load(reply)
                require(body.get("id") == 1 and "result" in body, f"{method} — ошибка JSON-RPC")
                return body["result"]
        finally:
            client.close()

    init = rpc("initialize", {"protocolVersion": "2025-11-25", "capabilities": {},
                              "clientInfo": {"name": "doctor", "version": "1"}})
    info = init["serverInfo"]
    version = ElementTree.parse(EXT / "Configuration.xml").findtext(".//{*}Version")
    require(info["name"] == "onec-objects", "Проверьте адрес MCP")
    require(info["version"] == version, f"В базе {info['version']}, в клоне {version}. Проверьте загрузку расширения")
    rpc("notifications/initialized")
    tools = rpc("tools/list")["tools"]
    schema = (EXT / "CommonModules/СервисОбъектовИнструменты/Ext/Module.bsl").read_text(encoding="utf-8-sig")
    expected = set(re.findall(r'Добавить\(Список, "([a-z_]+)"', schema))
    require(expected and len(tools) == len(expected) and {t["name"] for t in tools} == expected,
            "Список инструментов публикации расходится с клоном")
    sample = rpc("tools/call", {"name": "find_types", "arguments": {"q": ".", "limit": 1}})
    require(not sample["isError"] and sample["structuredContent"]["items"], "Нет доступных ссылочных типов")
    print(f"onec-objects {version}, инструментов {len(tools)}, чтение метаданных доступно")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profiles", nargs="+", choices=[*SKILLS, "objects"])
    parser.add_argument("--skills-dir", type=Path, help="Каталог ссылок на навыки клиента")
    parser.add_argument("--yaxunit", type=Path, help="Установленный файл движка .cfe")
    parser.add_argument("--vanessa", type=Path, help="Обработка Vanessa .epf")
    args = parser.parse_args()
    failed = False
    for profile in dict.fromkeys(args.profiles):
        try:
            if profile == "objects":
                check_objects()
                continue
            skill = SKILLS[profile]
            source = ROOT / "skills" / skill
            require((source / "SKILL.md").is_file(), f"Отсутствует {skill}")
            if args.skills_dir:
                require((args.skills_dir / skill).resolve() == source.resolve(), f"Проверьте ссылку {skill}")
            print(f"{skill} — " + ("ссылка проверена" if args.skills_dir else "проверен только клон"))
            if profile == "development":
                check_bsl()
            elif profile == "testing" and args.yaxunit:
                require(args.yaxunit.is_file(), "Файл YAxUnit недоступен")
            elif profile == "ui-testing" and args.vanessa:
                require(args.vanessa.is_file(), "Файл Vanessa недоступен")
        except (OSError, ValueError, KeyError, TypeError, AttributeError, ElementTree.ParseError,
                subprocess.CalledProcessError, http.client.HTTPException) as error:
            print(f"{profile} — {error}", file=sys.stderr)
            failed = True
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
