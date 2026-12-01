# 1C environment for Vanessa

Keep machine-specific settings in the project. The skill is updated with `git pull`, and local edits to the skill can conflict with updates. Copy the section below into the project's `AGENTS.md` and fill it in with the user. If `AGENTS.md` already has a “1C environment” section from the `testing-with-yaxunit` skill, add the missing rows to that section.

```markdown
## Окружение 1С

| Что | Значение |
| --- | --- |
| Платформа и путь к `1cv8` / `1cv8c` | `C:\Program Files\1cv8\8.3.xx.xxxx\bin` |
| Рабочая база (строка подключения) | файловая `File="C:\bases\project";` или серверная `Srvr="srv";Ref="base";` |
| Пользователь 1С | `Администратор`; пароль в команды и файлы не вписывать |
| База-менеджер Vanessa | отдельная пустая файловая база, например `C:\vanessa\va-manager` |
| Обработка и расширение | `vanessa-automation-single.epf`, `client_mcp.cfe` — пути |
| Профиль клиента тестирования | имя из `VAParams-mcp.json`, на него ссылаются сценарии |
| Адрес MCP | `http://localhost:48100/mcp` |
| Каталог сценариев | `features/` |
| Каталог логов и отчётов (в git не входит) | `logs/vanessa/` |
```

Get Vanessa and `client_mcp` from their respective GitHub releases (`Pr-Mex/vanessa-automation` and `onec-client-mcp-devkit`). Record their versions next to the table.

The examples below assume Windows and a file-based infobase. Verify each command against your infobase. If a command needs adjustment, record the working command in the project's `AGENTS.md`.

Close all 1C clients connected to the working infobase before loading extensions and starting the test manager.

## Test manager infobase (one-time setup)

The test manager uses a separate, empty infobase because the startup dialogs in the working infobase prevent the external data processor from opening. Create the manager infobase, load the `client_mcp` extension into it, and disable both safe mode and unsafe action protection for the extension. These settings allow `client_mcp` to open a feature file and take a screenshot.

```bat
"<путь>\1cv8.exe" CREATEINFOBASE File="<база-менеджер>"
"<путь>\1cv8.exe" DESIGNER /F"<база-менеджер>" /DisableStartupDialogs ^
  /LoadCfg "<путь>\client_mcp.cfe" -Extension client_mcp /UpdateDBCfg ^
  /Out "<логи>\client_mcp.log"
ibcmd config extension update --db-path="<база-менеджер>" ^
  --name=client_mcp --safe-mode=no --unsafe-action-protection=no
```

If `ibcmd` is unavailable, open the manager infobase in 1C:Enterprise mode and change the settings under “All functions → Standard → Manage configuration extensions.”

To disable unsafe action protection for the manager infobase, add the following line to the platform's `conf.cfg` (`C:\Program Files\1cv8\conf\conf.cfg`). Otherwise, every startup displays a security warning that requires someone to acknowledge it.

```text
DisableUnsafeActionProtection=.*va-manager.*
```

## Test client profile

Place `VAParams-mcp.json` in the log directory.

```json
{
  "ИспользоватьКомпонентуVanessaExt": true,
  "ИскатьЭлементыФормыПоИмени": true,
  "ТаймаутЗапуска1С": 120,
  "ДиапазонПортовTestclient": "48000-48049",
  "ДанныеКлиентовТестирования": [
    {
      "Имя": "<профиль>",
      "Синоним": "<профиль>",
      "ТипКлиента": "Тонкий",
      "ПутьКИнфобазе": "File=\"<рабочая база>\";",
      "ПортЗапускаТестКлиента": 48000,
      "ИмяКомпьютера": "localhost",
      "ДопПараметры": "/N<пользователь> /Lru /VLru"
    }
  ]
}
```

## Starting a session for the agent

Start the test client first, then the test manager with MCP enabled. Start the agent **after** the manager. Keep both windows open while the agent is running.

```bat
start "" "<путь>\1cv8c.exe" ENTERPRISE /F"<рабочая база>" /N"<пользователь>" ^
  /TESTCLIENT -TPort 48000 /Lru /VLru
start "" "<путь>\1cv8c.exe" ENTERPRISE /F"<база-менеджер>" /TESTMANAGER /Lru /VLru ^
  /DisableStartupDialogs /DisableStartupMessages /Out "<логи>\manager.log" ^
  /Execute "<путь>\vanessa-automation-single.epf" ^
  /C"QuietInstallVanessaExt;runMcp;mcpPort=48100;VAParams=<логи>\VAParams-mcp.json"
```

If the client closes or an extension has been loaded into the infobase, close the client window if it is still open and restart the client with the first command. Leave the manager running.

In the agent harness's MCP configuration, add an HTTP server named `vanessa` using the address from the “1C environment” section. Depending on the harness, the configuration file may be the project's `.mcp.json` for Claude Code, `.cursor/mcp.json`, or `.codex/config.toml`. The `vanessa` tools should be available in a new agent session.

## Batch run

Start the same manager with the batch run parameters in place of the MCP parameters. Use a new report directory for each run.

```bat
"<путь>\1cv8c.exe" ENTERPRISE /F"<база-менеджер>" /TESTMANAGER /Lru /VLru ^
  /DisableStartupDialogs /DisableStartupMessages /Out "<отчёт>\manager.log" ^
  /Execute "<путь>\vanessa-automation-single.epf" ^
  /C"StartFeaturePlayer;QuietInstallVanessaExt;VAParams=<отчёт>\VAParams.json"
```

For the batch run's `VAParams.json`, use the client profile from `VAParams-mcp.json`. Set the port range to `48050-48099` to avoid interfering with the MCP client, and add the following keys.

| Key | Value |
| --- | --- |
| `КаталогФич` | Feature directory or feature file |
| `ВыполнитьСценарии`, `ЗавершитьРаботуСистемы`, `ЗакрытьTestClientПослеЗапускаСценариев` | `true` |
| `ДелатьОтчетВФорматеjUnit`, `КаталогВыгрузкиJUnit` | `true`, `<отчёт>\junit` |
| `ВыгружатьСтатусВыполненияСценариевВФайл`, `ПутьКФайлуДляВыгрузкиСтатусаВыполненияСценариев` | `true`, `<отчёт>\status.txt` |
| `ДелатьОтчетВФорматеАллюр`, `КаталогВыгрузкиAllure` | `true`, `<отчёт>\allure-results` |
| `ДелатьСкриншотПриВозникновенииОшибки`, `КаталогВыгрузкиСкриншотов` | `true`, `<отчёт>\screenshots` |
| `ИспользоватьВнешнююКомпонентуДляСкриншотов`, `СпособСнятияСкриншотовВнешнейКомпонентой` | `true`, `2` for all test client windows (0 for the entire screen, 1 for the current window) |
| `СписокТеговОтбор`, `СписокТеговИсключение` | Tags for the test suite when filtering by tag instead of by directory |

A screenshot taken on error is also attached to the corresponding Allure step. Generate the HTML report with the Allure CLI.

```bat
allure generate "<отчёт>\allure-results" -o "<отчёт>\allure-report" --clean
```

A successful run requires `status.txt` to contain 0 and the JUnit report to contain test results with no failures or errors. The 1C process can exit with code 0 even when a scenario fails. An empty report does not count as a successful run.
