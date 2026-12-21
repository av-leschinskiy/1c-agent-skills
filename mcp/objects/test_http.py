"""Integration tests for an existing 1C publication. Writes require the isolated fixture in README.md."""

import base64
import http.client
import json
import os
import unittest
import uuid
from urllib.parse import urlencode, urlsplit


READ = {"find_types", "describe_type", "find_objects", "read_object",
        "find_registers", "describe_register", "read_register",
        "read_register_set", "preview_register_set"}
WRITE = {"create_object", "update_object", "post_document", "unpost_document",
         "set_deletion_mark", "write_register", "delete_register_record", "write_register_set"}


class Objects(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.url = urlsplit(os.environ["ONEC_HTTP_URL"])
        if cls.url.scheme not in {"http", "https"} or not cls.url.hostname or cls.url.username:
            raise ValueError("Expected an HTTP(S) publication URL without credentials")
        cls.headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
        if os.getenv("ONEC_USER"):
            token = (os.environ["ONEC_USER"] + ":" + os.getenv("ONEC_PASSWORD", "")).encode()
            cls.headers["Authorization"] = "Basic " + base64.b64encode(token).decode()

    def setUp(self):
        if any(os.getenv(flag) == "1" for flag in ("ONEC_WRITE_FIXTURE", "ONEC_EXTENDED_FIXTURE")):
            schema = self.tool("describe_type", name="Справочник.Товары")
            self.assertIn("МаркерТестаMCP22", {field["name"] for field in schema["fields"]},
                          "Writes require the disposable configuration from tests/fixture")

    def request(self, path="mcp", body=None, status=200, **headers):
        connection = http.client.HTTPSConnection if self.url.scheme == "https" else http.client.HTTPConnection
        client = connection(self.url.hostname, self.url.port, timeout=30)
        try:
            target = self.url.path.rstrip("/") + "/hs/objects/" + path
            if isinstance(body, dict):
                body = json.dumps(body, ensure_ascii=False).encode()
            client.request("GET" if body is None else "POST", target, body, {**self.headers, **headers})
            response = client.getresponse()
            data = response.read()
            self.assertEqual(response.status, status, path)
            if status == 202:
                self.assertFalse(data)
            if data and response.getheader("Content-Type", "").startswith("application/json"):
                return json.loads(data)
            if status == 200:
                self.fail("Expected JSON from " + path)
        finally:
            client.close()

    def rpc(self, method, params=None, error=None, request_id="тест"):
        result = self.request(body={"jsonrpc": "2.0", "id": request_id, "method": method, "params": params or {}})
        self.assertEqual(result["jsonrpc"], "2.0")
        self.assertEqual(result["id"], request_id)
        if error is not None:
            self.assertEqual(result["error"]["code"], error)
        else:
            return result["result"]

    def tool(self, tool, failure=None, **args):
        result = self.rpc("tools/call", {"name": tool, "arguments": args})
        data = result["structuredContent"]
        self.assertEqual(json.loads(result["content"][0]["text"]), data)
        self.assertEqual(result["isError"], failure is not None, data.get("error", {}).get("code"))
        if failure:
            self.assertEqual(data["error"]["code"], failure)
        return data

    def test_transport(self):
        for version in ("2025-03-26", "2025-06-18", "2025-11-25"):
            init = self.rpc("initialize", {"protocolVersion": version, "capabilities": {},
                                         "clientInfo": {"name": "test", "version": "1"}})
            self.assertEqual(init["protocolVersion"], version)
            self.assertEqual(init["serverInfo"]["name"], "onec-objects")
            self.assertEqual(set(init["capabilities"]), {"tools", "resources"})
        self.request(body={"jsonrpc": "2.0", "method": "notifications/initialized"}, status=202)
        self.assertEqual(self.rpc("ping", request_id=0), {})
        self.request(status=405)
        self.request(body={}, status=403, Origin="https://example.org")
        self.request(body={}, status=415, **{"Content-Type": "text/plain"})
        self.request(body={}, status=400, **{"MCP-Protocol-Version": "unknown"})
        self.assertEqual(self.request(body=b"{")["error"]["code"], -32700)
        self.assertEqual(self.request(body=b"[]")["error"]["code"], -32600)
        self.assertEqual(self.request(body=b'{"jsonrpc":"2.0","method":"ping","id":null}')["error"]["code"], -32600)
        self.assertEqual(self.request(body=b'{}{}')["error"]["code"], -32700)
        self.rpc("unknown", error=-32601)
        self.rpc("tools/call", error=-32602)

    def test_contract(self):
        tools = self.rpc("tools/list")["tools"]
        self.assertEqual(len(tools), len(READ | WRITE))
        self.assertEqual({t["name"] for t in tools}, READ | WRITE)
        for tool in tools:
            self.assertEqual(tool["annotations"]["readOnlyHint"], tool["name"] in READ)
            self.assertFalse(tool["inputSchema"]["additionalProperties"])
            if tool["name"] in WRITE:
                self.assertTrue(tool["_meta"]["anthropic/requiresUserInteraction"])
        self.tool("unknown", "unknown_tool")
        for invalid in [0, 101, 2.5, "2", True, None]:
            self.tool("find_types", "invalid_data", q=".", limit=invalid)
        self.tool("find_types", "invalid_data", Q=".")
        self.tool("describe_type", "invalid_type", name="Справочник.НетТакогоТипаДляТеста")
        self.request("types?q=.&limit=-2", status=400)

    def test_resources_and_rest(self):
        uri = "objects://types"
        self.assertEqual([r["uri"] for r in self.rpc("resources/list")["resources"]], [uri])
        self.assertEqual(self.rpc("resources/templates/list")["resourceTemplates"], [])
        self.rpc("resources/read", {"uri": "objects://unknown"}, error=-32002)
        item, = self.rpc("resources/read", {"uri": uri})["contents"]
        self.assertEqual(item["mimeType"], "application/json")
        self.assertEqual(json.loads(item["text"]), self.request("types?q=.&limit=100"))
        for tool, path in [("find_types", "types"), ("find_registers", "registers")]:
            self.assertEqual(self.tool(tool, q=".", limit=2), self.request(path + "?q=.&limit=2"))

    @unittest.skipUnless(os.getenv("ONEC_WRITE_FIXTURE") == "1" and os.getenv("ONEC_FIXTURE_READER"),
                         "requires disposable fixture with a read-only account")
    def test_read_only(self):
        name = "MCP-" + uuid.uuid4().hex[:10]
        args = dict(type="Справочник.Товары", header={"Наименование": name}, tables={})
        account = os.environ["ONEC_FIXTURE_READER"] + ":" + os.environ["ONEC_READER_PASSWORD"]
        self.headers = {**self.headers, "Authorization": "Basic " + base64.b64encode(account.encode()).decode()}
        schema = self.tool("describe_type", name=args["type"])
        self.assertFalse(schema["operations"]["create"]["allowed"])
        error = self.tool("create_object", "forbidden", **args)
        self.assertEqual(self.request("object", args, status=403), error)
        self.assertEqual(self.tool("find_objects", type=args["type"], q=name)["items"], [])

    @unittest.skipUnless(os.getenv("ONEC_WRITE_FIXTURE") == "1", "requires disposable fixture")
    def test_object_conflict(self):
        first = {"Количество": 10}
        doc = self.create("Документ.Поставка", {"Дата": "2026-01-01T00:00:00"}, Товары=[first])
        a = self.tool("read_object", **doc)
        b = self.tool("read_object", **doc)
        self.assertTrue(a["version"])
        self.assertEqual(a["version"], b["version"])
        rows = [first, {"Количество": 5}]
        self.tool("update_object", **doc, expectedVersion=b["version"], tables={"Товары": rows})
        saved = self.tool("read_object", **doc)
        self.assertNotEqual(saved["version"], a["version"])
        stale = dict(**doc, expectedVersion=a["version"])
        update = dict(**stale, tables={"Товары": [{"Количество": 11}]})
        error = self.tool("update_object", "conflict", **update)
        self.assertEqual(self.request("object/update", update, status=409), error)
        self.tool("post_document", "conflict", **stale)
        self.tool("unpost_document", "conflict", **stale)
        self.tool("set_deletion_mark", "conflict", **stale, marked=True)
        fresh = self.tool("read_object", **doc)
        self.assertEqual(fresh["version"], saved["version"])
        self.assertEqual([r["Количество"] for r in fresh["tables"]["Товары"]], [10, 5])
        rows[0]["Количество"] = 11
        self.tool("update_object", **doc, expectedVersion=fresh["version"], tables={"Товары": rows})
        self.assertEqual([r["Количество"] for r in self.tool("read_object", **doc)["tables"]["Товары"]], [11, 5])

    @unittest.skipUnless(os.getenv("ONEC_WRITE_FIXTURE") == "1", "requires disposable fixture")
    def test_history_with_partial_filter(self):
        products = [self.create("Справочник.Товары", {"Наименование": "MCP-" + uuid.uuid4().hex[:10]})["id"]
                    for _ in range(3)]
        name = "РегистрСведений.Цены"
        for product in products:
            self.tool("write_register", name=name, period="2099-01-01", dimensions={"Номенклатура": product},
                      values={"Цена": 10})
        query = dict(name=name, dimensions={}, mode="history", limit=1)
        found = []
        for _ in range(3):
            page = self.tool("read_register", **query)
            found.append(page["items"][0]["dimensions"]["Номенклатура"])
            if page["hasMore"]:
                query["cursor"] = page["nextCursor"]
        self.assertCountEqual(found, products)
        for product in products:
            self.tool("delete_register_record", name=name, period="2099-01-01", dimensions={"Номенклатура": product})

    @unittest.skipUnless(os.getenv("ONEC_WRITE_FIXTURE") == "1", "requires disposable fixture")
    def test_pages_and_compact(self):
        dt = "2026-01-01T00:00:00"
        key = dict(name="РегистрНакопления.Остатки", recorder=self.create("Документ.Поставка", {"Дата": dt}))
        product = self.create("Справочник.Товары", {"Наименование": "MCP-" + uuid.uuid4().hex[:10]})
        fields = dict(Период=dt, Номенклатура=product["id"], ВидДвижения="Приход")
        original = self.apply_changes(key, {"add": [dict(fields, Количество=i) for i in range(1, 121)]})
        history = dict(name=key["name"], mode="history", dimensions={"Номенклатура": product["id"]})
        page = self.tool("read_register", **history, limit=100)
        tail = self.tool("read_register", **history, cursor=page["nextCursor"], limit=30)
        self.assertFalse(tail["hasMore"])
        self.assertEqual(sorted(r["values"]["Количество"] for r in page["items"] + tail["items"]), list(range(1, 121)))
        self.tool("read_register", "invalid_data", **history, cursor="bad")
        page = self.tool("read_register_set", **key, limit=100)
        self.assertEqual(len(page["items"]), 100)
        self.assertEqual(page["total"], 120)
        self.tool("read_register", "invalid_data", **history, cursor={})
        self.tool("read_register_set", "invalid_data", **key, after=0, limit=10)
        self.tool("read_register_set", "invalid_data", **key, limit=101)
        self.assertTrue(page["hasMore"])
        continuation = dict(**key, limit=30, after=page["nextAfter"], version=page["version"])
        self.tool("read_register_set", "invalid_data", **dict(continuation, after=121))
        tail = self.request("register/set/read", continuation)
        self.assertFalse(tail["hasMore"])
        self.assertEqual(page["items"] + tail["items"], original["items"])
        self.tool("read_register_set", "invalid_data", **key, after=1, limit=5)
        changes = {"update": [{"line": 1, "fields": {"Количество": 999}}]}
        args = dict(**key, version=page["version"], changes=changes, compact=True)
        preview = self.tool("preview_register_set", **args)
        self.assertEqual(preview["preview"], self.tool("preview_register_set", **dict(args, compact=False))["preview"])
        self.assertEqual(preview["updated"], [{"line": 1, "before": {"Количество": 1}, "after": {"Количество": 999}}])
        self.assertLess(len(json.dumps(preview)), 1000)
        saved = self.tool("write_register_set", **args, preview=preview["preview"])
        self.assertEqual(saved["total"], 120)
        self.assertNotIn("items", saved)
        self.tool("read_register_set", "conflict", **continuation)
        self.tool("write_register_set", "conflict", **args, preview=preview["preview"])
        mixed = dict(args, version=saved["version"], changes={
            "delete": [1], "update": [{"line": 2, "fields": {"Количество": 23}}],
            "add": [dict(fields, Количество=10)]})
        preview = self.tool("preview_register_set", **mixed)
        self.assertEqual(preview["updated"], [{"line": 2, "before": {"Количество": 2}, "after": {"Количество": 23}}])
        self.assertEqual(preview["deleted"][0]["fields"]["Количество"], 999)
        self.assertEqual(preview["added"][0]["fields"]["Количество"], 10)
        replaced = self.tool("preview_register_set", **dict(mixed, changes={"replace": []}))
        self.assertEqual(len(replaced["before"]), 120)
        self.assertFalse(replaced["after"])

    @unittest.skipUnless(os.getenv("ONEC_WRITE_FIXTURE") == "1", "requires disposable fixture")
    def test_write_cycle(self):
        cat, doc = "Справочник.Товары", "Документ.Поставка"
        prices, stock = "РегистрСведений.Цены", "РегистрНакопления.Остатки"
        self.tool("read_object", "invalid_id", type=cat, id="bad")
        self.assertTrue(self.tool("describe_type", name=doc)["operations"]["post"]["allowed"])
        self.assertTrue(self.tool("describe_register", name=prices)["independent"])
        self.assertFalse(self.tool("describe_register", name=stock)["writable"])
        name = "MCP-" + uuid.uuid4().hex[:12]
        args = dict(type=cat, header={"Наименование": name}, tables={})
        self.request(body={"jsonrpc": "2.0", "method": "tools/call",
                           "params": {"name": "create_object", "arguments": args}}, status=202)
        self.tool("create_object", "invalid_data", posted=True, **args)
        self.assertEqual(self.tool("find_objects", type=cat, q=name)["items"], [])
        product = self.tool("create_object", **args)
        key = dict(type=cat, id=product["id"])
        self.assertEqual(self.tool("find_objects", type=cat, q=name)["items"][0]["id"], product["id"])
        error = self.tool("update_object", "invalid_data", **key, header={"Код": "42"})
        self.assertEqual(error["error"]["details"][0]["path"], "header.Код")
        self.assertEqual(self.request("object/update", {**key, "header": {"Код": "42"}}, status=400), error)
        self.tool("update_object", **key, header={"Наименование": name + "1"})
        self.assertEqual(self.tool("read_object", **key), self.request("object?" + urlencode(key)))
        self.assertTrue(self.tool("set_deletion_mark", **key, marked=True)["marked"])
        self.assertEqual(self.tool("find_objects", type=cat, q=name)["items"], [])
        marked, = self.tool("find_objects", type=cat, q=name, state="marked")["items"]
        self.assertEqual(marked["id"], key["id"])
        self.assertTrue(marked["marked"])
        self.tool("update_object", "invalid_state", **key, header={"Наименование": name})
        self.assertFalse(self.tool("set_deletion_mark", **key, marked=False)["marked"])

        dimensions = {"Номенклатура": product["id"]}
        price = dict(name=prices, dimensions=dimensions)
        first, last = "2026-01-01", "2026-01-02"
        for period, value, created in [(first, 20, True), (last, 30, True), (last, 40, False)]:
            row = self.tool("write_register", **price, period=period, values={"Цена": value})
            self.assertEqual(row["created"], created)
        self.tool("delete_register_record", "invalid_data", name=prices, dimensions={}, period=last)
        self.tool("delete_register_record", "invalid_data", **price)
        self.tool("delete_register_record", "forbidden", name=stock, dimensions=dimensions)
        self.tool("write_register", "invalid_data", **price, period=last, values={"Цена": "9"})
        self.tool("read_register", "invalid_data", **price, mode="latest", at="2026-02-30")
        page = self.tool("read_register", **price, mode="history", limit=1)
        self.assertTrue(page["hasMore"])
        self.assertEqual(page["items"][0]["values"]["Цена"], 40)
        older = self.tool("read_register", **price, mode="history", before=page["nextBefore"])
        self.assertEqual([r["values"]["Цена"] for r in older["items"]], [20])
        self.assertEqual(self.tool("read_register", **price, mode="history", cursor=page["nextCursor"]), older)
        self.tool("read_register", "invalid_data", **price, mode="history", cursor=page["nextCursor"], before=last)
        self.assertTrue(self.tool("delete_register_record", **price, period=last)["deleted"])
        self.assertEqual(self.tool("read_register", **price, mode="latest", at=last)["items"], older["items"])
        self.tool("delete_register_record", **price, period=first)
        self.tool("delete_register_record", "validation_failed", **price, period=first)
        self.assertEqual(self.tool("read_register", **price, mode="history")["items"], [])

        delivery = self.tool("create_object", type=doc, header={"Дата": first + "T12:00:00"},
                             tables={"Товары": [{"Количество": 5}]})
        self.assertFalse(delivery["posted"])
        key = dict(type=doc, id=delivery["id"])
        self.tool("update_object", **key, header={"Комментарий": name + "1"})
        self.tool("update_object", "invalid_data", **key, tables={"Товары": [{"Количество": "x"}]})
        self.assertEqual(self.tool("read_object", **key)["tables"]["Товары"][0]["Количество"], 5)
        self.tool("update_object", **key, tables={"Товары": []})
        self.assertEqual(self.tool("read_object", **key)["tables"]["Товары"], [])
        self.tool("update_object", **key, tables={"Товары": [{"Количество": 9}]})
        self.assertTrue(self.tool("post_document", **key)["posted"])
        self.tool("post_document", "invalid_state", **key)
        self.tool("update_object", "invalid_state", **key, tables={"Товары": []})
        self.tool("set_deletion_mark", "invalid_state", **key, marked=True)
        register = dict(name=stock, dimensions=dimensions)
        movement, = self.tool("read_register", **register, mode="history")["items"]
        self.assertEqual(movement["recorder"], key)
        for mode, dates in [("balance", {"at": last}), ("turnover", {"from": first, "at": last})]:
            row, = self.tool("read_register", **register, mode=mode, **dates)["items"]
            self.assertEqual(row["values"]["Количество"], 9)
        self.assertFalse(self.tool("unpost_document", **key)["posted"])
        self.assertEqual(self.tool("read_register", **register, mode="balance", at=last)["items"], [])

    def create(self, kind, fields, **tables):
        result = self.tool("create_object", type=kind, header=fields, tables=tables)
        return {"type": kind, "id": result["id"]}

    def apply_changes(self, key, changes):
        initial = self.tool("read_register_set", **key)
        self.assertEqual(initial, self.request("register/set/read", key))
        args = dict(**key, version=initial["version"], changes=changes)
        proposed = self.tool("preview_register_set", **args)
        self.assertEqual(initial["items"], proposed["before"])
        self.assertEqual(initial, self.tool("read_register_set", **key))
        saved = self.tool("write_register_set", **args, preview=proposed["preview"])
        self.assertEqual(saved["items"], proposed["after"])
        self.assertEqual(saved, self.tool("read_register_set", **key))
        return saved

    @unittest.skipUnless(os.getenv("ONEC_WRITE_FIXTURE") == "1", "requires disposable fixture")
    def test_edit_set(self):
        dt = "2026-01-01T00:00:00"
        doc = self.create("Документ.Поставка", {"Дата": dt})
        other = self.create("Документ.Поставка", {"Дата": dt})
        first = self.tool("find_objects", type=doc["type"], limit=1)
        self.assertTrue(first["hasMore"])
        page = dict(type=doc["type"], limit=1, after=first["nextAfter"])
        self.assertNotEqual(self.tool("find_objects", **page)["items"], first["items"])
        self.assertEqual(self.tool("find_objects", **page), self.request("search?" + urlencode(page)))
        self.tool("find_objects", "invalid_parameter", **page, q="1")
        key = dict(name="РегистрНакопления.Остатки", recorder=doc)
        product = self.create("Справочник.Товары", {"Наименование": "MCP-" + uuid.uuid4().hex[:10]})
        self.tool("read_register_set", "invalid_data", name=key["name"], recorder=product)
        self.tool("read_register_set", "unsupported_operation", name="Цены", recorder=doc)
        self.tool("read_register_set", "not_found", name=key["name"], recorder={**doc, "id": str(uuid.uuid4())})
        self.tool("read_register_set", "invalid_data", name=key["name"], recorder={**doc, "extra": 1})
        fields = dict(Период=dt, Номенклатура=product["id"], ВидДвижения="Приход", Количество=12)
        initial = self.apply_changes(key, {"add": [fields, dict(fields, Количество=13), dict(fields, Количество=14)]})
        args = dict(**key, version=initial["version"])
        update = dict(line=3, fields={"Количество": 15})
        for changes in [{}, {"delete": [1, 1]}, {"update": [update], "delete": [3]}, {"delete": [10]},
                        {"delete": [False]}, {"update": [None]}, {"replace": None}, {"bad": []},
                        {"add": [{}]}, {"add": [None]}, {"update": [dict(update, unknown=True)]},
                        {"replace": [], "add": [fields]}, {"update": [dict(line=1, fields={"Регистратор": None})]},
                        {"delete": [1], "add": [dict(fields, Количество="bad")]}]:
            self.tool("preview_register_set", "invalid_data", **args, changes=changes)
        changes = {"update": [update], "delete": [1], "add": [dict(fields, ВидДвижения="Расход")]}
        preview = self.request("register/set/preview", {**args, "changes": changes})["preview"]
        self.tool("write_register_set", "invalid_data", **args, changes=changes)
        self.tool("write_register_set", "conflict", **args, changes={"replace": []}, preview=preview)
        self.assertEqual(initial, self.tool("read_register_set", **key))
        saved = self.apply_changes(key, changes)
        self.assertEqual([r["fields"]["Количество"] for r in saved["items"]], [13, 15, 12])
        self.assertEqual(saved["items"][2]["fields"]["ВидДвижения"], "Расход")
        stale = {**args, "changes": changes, "preview": preview}
        self.tool("write_register_set", "conflict", **stale)
        self.request("register/set/write", stale, status=409)
        self.assertEqual(saved, self.tool("read_register_set", **key))
        self.assertEqual([], self.tool("read_register_set", name=key["name"], recorder=other)["items"])
        self.assertEqual(len(self.apply_changes(key, {"delete": [3, 1]})["items"]), 1)
        self.assertEqual(self.apply_changes(key, {"replace": [fields]})["items"][0]["fields"]["Количество"], 12)
        self.assertEqual(self.apply_changes(key, {"replace": []})["items"], [])

    @unittest.skipUnless(os.getenv("ONEC_EXTENDED_FIXTURE") == "1", "requires extended disposable fixture")
    def test_set_rollback(self):
        dt = "2026-01-01T00:00:00"
        key = dict(name="РегистрНакопления.Остатки", recorder=self.create("Документ.Поставка", {"Дата": dt}))
        product = self.create("Справочник.Товары", {"Наименование": "MCP-" + uuid.uuid4().hex[:10]})
        fields = dict(Период=dt, Номенклатура=product["id"], ВидДвижения="Приход", Количество=17)
        original = self.apply_changes(key, {"add": [fields]})
        # The fixture's BeforeWrite handler changes 713 to 714 after the preview.
        args = dict(**key, version=original["version"], changes={"update": [{"line": 1, "fields": {"Количество": 713}}]})
        proposal = self.tool("preview_register_set", **args)
        self.tool("write_register_set", "validation_failed", **args, preview=proposal["preview"])
        self.assertEqual(self.tool("read_register_set", **key), original)

    @unittest.skipUnless(os.getenv("ONEC_EXTENDED_FIXTURE") == "1", "requires extended disposable fixture")
    def test_reference_types(self):
        dt = "2026-01-01T12:00:00"
        for tp, fields in [("ПланОбмена.Филиалы", {"Наименование": "MCP", "Код": uuid.uuid4().hex[:8]}),
                           ("БизнесПроцесс.Задание", {"Дата": dt}),
                           ("Задача.Поручение", {"Дата": dt, "Наименование": "MCP"})]:
            with self.subTest(tp=tp):
                key = self.create(tp, fields)
                obj = self.tool("read_object", **key)
                search = obj.get("number", obj.get("code"))
                self.assertIn(key["id"], [r["id"] for r in self.tool("find_objects", type=tp, q=search)["items"]])
                self.tool("update_object", **key, header=fields)
                self.assertTrue(self.tool("set_deletion_mark", **key, marked=True)["marked"])
                self.assertFalse(self.tool("set_deletion_mark", **key, marked=False)["marked"])

    @unittest.skipUnless(os.getenv("ONEC_EXTENDED_FIXTURE") == "1", "requires extended disposable fixture")
    def test_specialized_registers(self):
        dt, end = "2026-02-01T00:00:00", "2026-02-28T23:59:59"
        doc = self.create("Документ.Поставка", {"Дата": dt})
        product = self.create("Справочник.Товары", {"Наименование": "MCP-" + uuid.uuid4().hex[:10]})["id"]
        kind = self.create("ПланВидовХарактеристик.ВидыСубконто", {"Наименование": "Товары", "ТипЗначения": ["CatalogRef.Товары"]})
        self.assertEqual(self.tool("read_object", **kind)["header"]["ТипЗначения"], ["CatalogRef.Товары"])
        sub = {kind["id"]: product}
        code = uuid.uuid4().hex.upper()
        debit = self.create("ПланСчетов.Счета", {"Код": code[:2] + "." + code[2:4], "Наименование": "Дт",
                           "Вид": "Активный", "Количественный": True},
                            ВидыСубконто=[{"ВидСубконто": kind["id"], "Суммовой": True}])
        self.assertEqual(self.tool("read_object", **debit)["tables"]["ВидыСубконто"][0]["ВидСубконто"], kind["id"])
        credit = self.create("ПланСчетов.Счета", {"Код": code[4:6] + "." + code[6:8], "Наименование": "Кт",
                                                "Вид": "Пассивный"})
        calc = self.create("ПланВидовРасчета.Начисления", {"Наименование": "Начисление", "Код": code[:5]})
        self.assertIn("БазовыеВидыРасчета", self.tool("read_object", **calc)["tables"])
        cases = [
            ("РегистрСведений.Скидки", dict(Период=dt, Номенклатура=product, Цена=7), "Цена"),
            ("РегистрБухгалтерии.Проводки", dict(Период=dt, СчетДт=debit["id"], СчетКт=credit["id"],
                                                 СубконтоДт=sub, Организация=product, Сумма=7, КоличествоДт=2), "Сумма"),
            ("РегистрБухгалтерии.Операции", dict(Период=dt, ВидДвижения="Дебет", Счет=debit["id"],
                                                 Субконто=sub, Организация=product, Сумма=7), "Сумма"),
            ("РегистрРасчета.Расчеты", dict(ПериодРегистрации=dt, ВидРасчета=calc["id"], ПериодДействияНачало=dt,
                                           ПериодДействияКонец=end, БазовыйПериодНачало=dt, БазовыйПериодКонец=end,
                                           ФизическоеЛицо=product, Организация=product, Результат=7), "Результат")]
        for name, fields, field in cases:
            with self.subTest(name=name):
                self.assertIn(name, [r["name"] for r in self.tool("find_registers", q=name)["items"]])
                schema = self.tool("describe_register", name=name)
                self.assertTrue(schema["setWritable"])
                self.assertIn(doc["type"], schema["recorders"])
                self.assertTrue(set(fields) <= {r["name"] for r in schema["recordFields"]})
                key = dict(name=name, recorder=doc)
                before = self.apply_changes(key, {"add": [fields]})
                after = self.apply_changes(key, {"update": [{"line": 1, "fields": {field: 9}}]})
                self.assertEqual(after["items"][0]["fields"], {**before["items"][0]["fields"], field: 9})
                for k, v in fields.items():
                    if k != field:
                        self.assertEqual(after["items"][0]["fields"][k], v)
                dims = {"Номенклатура" if field == "Цена" else "Организация": product}
                history, = self.tool("read_register", name=name, mode="history", dimensions=dims)["items"]
                self.assertEqual(history["recorder"], doc)
                if schema["kind"] == "accounting":
                    for mode, dates in [("balance", {}), ("turnover", {"from": dt})]:
                        rows = self.tool("read_register", name=name, mode=mode, at=end, dimensions=dims, **dates)["items"]
                        self.assertEqual({r["account"]: r["values"]["Сумма"] for r in rows}[debit["id"]], 9)
                second = self.create("Документ.Поставка", {"Дата": dt})
                # Period and dimensions form a unique key in the information register.
                extra = dict(fields, Период="2026-02-02T00:00:00") if field == "Цена" else fields
                self.apply_changes(dict(name=name, recorder=second), {"add": [extra]})
                query = dict(name=name, dimensions=dims, mode="history", limit=1)
                page = self.tool("read_register", **query)
                tail = self.tool("read_register", **query, cursor=page["nextCursor"])
                self.assertFalse(tail["hasMore"])
                self.assertCountEqual([p["items"][0]["recorder"] for p in (page, tail)], [doc, second])
                self.assertEqual(self.apply_changes(key, {"delete": [1]})["items"], [])



if __name__ == "__main__":
    unittest.main()
