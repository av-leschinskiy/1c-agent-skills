"""Contract and documentation checks requiring only the Python standard library."""

import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "mcp/objects"))
sys.path.insert(0, str(ROOT / "scripts"))
import doctor
import test_http

EXT = ROOT / "extensions/СервисОбъектов"


class Repository(unittest.TestCase):
    def test_xml(self):
        for folder in [EXT, ROOT / "tests/fixture"]:
            self.assertTrue((folder / "Configuration.xml").is_file())
            for file in folder.rglob("*.xml"):
                with self.subTest(path=file):
                    ElementTree.parse(file)

    def test_routes(self):
        service = EXT / "HTTPServices/СервисОбъектов"
        module = (service / "Ext/Module.bsl").read_text(encoding="utf-8-sig")
        handlers = re.findall(r'Функция (\w+)\(Запрос\)\s+Возврат ОтветHTTP\(СервисОбъектовСервис\.'
                              r'Обработать(GET|POST)\("([a-z_]+)"', module)
        methods = {}
        permissions = set()
        for route in ElementTree.parse(service.with_suffix(".xml")).iterfind(".//{*}URLTemplate"):
            path = route.findtext("./{*}Properties/{*}Template")
            for method in route.iterfind(".//{*}Method/{*}Properties"):
                template = route.findtext("./{*}Properties/{*}Name")
                permissions.add(f"HTTPService.СервисОбъектов.URLTemplate.{template}.Method.{method.findtext('{*}Name')}")
                methods[method.findtext("{*}Handler")] = (method.findtext("{*}HTTPMethod"), path)
        rights = ElementTree.parse(EXT / "Roles/СервисОбъектовИспользование/Ext/Rights.xml")
        self.assertEqual(rights.findtext("{*}setForNewObjects"), "false")
        self.assertEqual({obj.findtext("{*}name") for obj in rights.findall("{*}object")}, permissions)
        for obj in rights.findall("{*}object"):
            self.assertEqual([(r.findtext("{*}name"), r.findtext("{*}value")) for r in obj.findall("{*}right")],
                             [("Use", "true")])
        readme = (ROOT / "mcp/objects/README.md").read_text(encoding="utf-8")
        docs = re.findall(r"^\| `([a-z_]+)` \| (?:(GET|POST) )?`(/[^\x60]+)`", readme, re.MULTILINE)
        self.assertCountEqual([name for _, _, name in handlers], test_http.READ | test_http.WRITE)
        self.assertCountEqual([name for name, _, _ in docs], test_http.READ | test_http.WRITE)
        documented = {name: (method or "POST", path) for name, method, path in docs}
        for handler, method, name in handlers:
            self.assertEqual(methods[handler], documented[name])
            self.assertEqual(methods[handler][0], method)
        schema = (EXT / "CommonModules/СервисОбъектовИнструменты/Ext/Module.bsl").read_text(encoding="utf-8-sig")
        self.assertCountEqual(re.findall(r'Добавить\(Список, "([a-z_]+)"', schema), test_http.READ | test_http.WRITE)

    def test_skills(self):
        skills = list((ROOT / "skills").glob("*/SKILL.md"))
        self.assertCountEqual((path.parent.name for path in skills), doctor.SKILLS.values())
        install = (ROOT / "docs/install.md").read_text(encoding="utf-8")
        for profile, skill in doctor.SKILLS.items():
            self.assertIn(f"| `{profile}` | `{skill}` |", install)
        for path in skills:
            source = path.read_text(encoding="utf-8")
            head, frontmatter, body = source.split("---\n", 2)
            self.assertEqual(head, "")
            self.assertEqual(frontmatter.splitlines()[0], "name: " + path.parent.name)
            self.assertRegex(frontmatter, r"\ndescription: >-\n  \S")
            self.assertTrue(body.lstrip().startswith("# "))

    def test_testpilot_evals(self):
        folder = ROOT / "skills/testing-with-testpilot/evals"
        suite = json.loads((folder / "evals.json").read_text(encoding="utf-8"))
        self.assertEqual(suite["skill_name"], doctor.SKILLS["testpilot"])
        cases = suite["evals"]
        self.assertTrue(cases)
        self.assertEqual(len({case["id"] for case in cases}), len(cases))
        for case in cases:
            self.assertTrue(case["prompt"] and case["expected_output"] and case["assertions"])
        triggers = json.loads((folder / "triggers.json").read_text(encoding="utf-8"))
        self.assertEqual({t["should_trigger"] for t in triggers}, {True, False})
        self.assertTrue(all(t["query"].strip() for t in triggers))

    def test_local_links(self):
        for src in [*ROOT.glob("*.md"), *(p for d in ("skills", "mcp", "docs", "templates")
                                        for p in (ROOT / d).rglob("*.md") if "node_modules" not in p.parts)]:
            for link in re.findall(r'\]\(([^)\s]+)\)', src.read_text(encoding="utf-8")):
                url = urlsplit(link)
                if url.scheme:
                    continue
                path = src.parent / unquote(url.path) if url.path else src
                with self.subTest(source=src, link=link):
                    self.assertTrue(path.exists(), path)
                    if url.fragment:
                        titles = re.findall(r"^#+ (.+)$", path.read_text(encoding="utf-8"), re.MULTILINE)
                        anchors = [re.sub(r'[^\w -]', '', s.lower()).replace(' ', '-') for s in titles]
                        self.assertIn(unquote(url.fragment), anchors)

    def test_doctor(self):
        doctor_cmd = [sys.executable, str(ROOT / "scripts/doctor.py")]
        with tempfile.TemporaryDirectory() as directory:
            for profile in ("testing", "testpilot"):
                skill = doctor.SKILLS[profile]
                cmd = doctor_cmd + [profile, "--skills-dir", directory]
                self.assertEqual(subprocess.run(cmd, capture_output=True).returncode, 1)
                (Path(directory) / skill).symlink_to(ROOT / "skills" / skill, target_is_directory=True)
                subprocess.run(cmd, capture_output=True, check=True)
        env = dict(os.environ, ONEC_HTTP_URL="", ONEC_AUTHORIZATION="dummy-secret")
        fail = subprocess.run(doctor_cmd + ["objects"], env=env, capture_output=True)
        self.assertEqual(fail.returncode, 1)
        self.assertNotIn(b"dummy-secret", fail.stderr + fail.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
