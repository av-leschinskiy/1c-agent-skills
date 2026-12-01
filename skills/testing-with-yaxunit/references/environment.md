# 1C Environment for YAxUnit

Keep machine-specific settings in the project. Updating the skill with `git pull` can conflict with local edits to the skill. Copy the section below into the project's `AGENTS.md` and fill it in with the user. If the file already has a “1C Environment” section from the `testing-with-vanessa` skill, add the missing rows to that section.

```markdown
## Окружение 1С

| Что | Значение |
| --- | --- |
| Платформа и путь к `1cv8` / `1cv8c` | `C:\Program Files\1cv8\8.3.xx.xxxx\bin` |
| База (строка подключения) | файловая `/F"C:\bases\project"` или серверная `/S"srv\base"` |
| Пользователь 1С | `Администратор`; пароль в команды и файлы не вписывать |
| Каталог логов и отчётов (в git не входит) | `logs/` |
| Движок YAxUnit | `vendor/yaxunit/YAxUnit-<версия>.cfe`, sha256 `<...>` |
| Расширение тестов | имя `Тесты`, исходники `src/extensions/Тесты` |
| Конфиги запуска | `tests/yaxunit/юнит.json`, `интеграция.json`, `все.json` |
```

If a password is required, supply it through an environment variable or have the user enter it. Keep it out of `AGENTS.md`, configuration files, and commits.

## Commands

These examples assume Windows and a file-based infobase. Verify each command against your infobase. If you need to adjust a command, record the working version alongside the table in the project's `AGENTS.md`.

Load the engine from a `.cfe` file:

```bat
"<путь>\1cv8.exe" DESIGNER /F"<база>" /N"<пользователь>" /DisableStartupDialogs ^
  /LoadCfg "vendor\yaxunit\YAxUnit-<версия>.cfe" -Extension YAXUNIT ^
  /UpdateDBCfg -Extension YAXUNIT /Out "<логи>\load-yaxunit.log"
```

Load the test extension from XML files:

```bat
"<путь>\1cv8.exe" DESIGNER /F"<база>" /N"<пользователь>" /DisableStartupDialogs ^
  /LoadConfigFromFiles "<каталог расширения>" -Extension <Имя> ^
  /UpdateDBCfg -Extension <Имя> /Out "<логи>\load-tests.log"
```

Export the extension to a `.cfe` file:

```bat
"<путь>\1cv8.exe" DESIGNER /F"<база>" /N"<пользователь>" /DisableStartupDialogs ^
  /DumpCfg "<каталог>\<Имя>.cfe" -Extension <Имя> /Out "<логи>\dump.log"
```

After each load, disable safe mode and unsafe action protection for both the engine and the test extension. Use the `ibcmd` utility supplied with the server platform:

```bat
ibcmd config extension update --db-path="<база>" --user="<пользователь>" ^
  --name=YAXUNIT --safe-mode=no --unsafe-action-protection=no
```

If `ibcmd` is unavailable, open “All functions → Standard → Manage configuration extensions” in 1C:Enterprise.

Run the tests:

```bat
"<путь>\1cv8c.exe" ENTERPRISE /F"<база>" /N"<пользователь>" /DisableStartupDialogs ^
  /C"RunUnitTests=<полный путь к конфигу>.json"
```

The client closes automatically when `"closeAfterTests": true`. The results are written to the files specified by `reportPath` and `exitCode` in the configuration file.

On Linux, use the same switches with a platform executable path such as `/opt/1cv8/x86_64/8.3.xx.xxxx/1cv8`. Use `\` for line continuations and single quotes around arguments that contain spaces.
