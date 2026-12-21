---
name: testing-with-vanessa
description: >-
  Writes and runs Vanessa Automation scenarios against live 1C forms. Inspects forms
  through the vanessa MCP server, writes feature files using step library definitions,
  distinguishes Red from a broken test, and verifies batch runs using JUnit results,
  the status file, and the Allure report. Use for “scenario test”, “Vanessa”, “feature”,
  “Gherkin”, “check the form”, “click through”, “scenario failed”, “test client”,
  “TestClient”, “manage_test_client”, “run_scenario”, or “Allure” when you need to
  verify what the user sees on a form. For server-side code and database writes,
  use the `testing-with-yaxunit` skill.
---

# Vanessa Automation scenarios

The “1C environment” section of the project’s `AGENTS.md` lists the machine-specific
settings for the platform, working infobase, test manager infobase, client profile, MCP
port, and reports directory. If the section is missing, fill it in with the user using
[references/environment.md](references/environment.md). That reference also covers starting
the manager, configuring the MCP server entry, and running scenarios in batch mode. For
scenario layout and naming, see [references/scenarios.md](references/scenarios.md).

## How it works

Run scenarios against the project infobase and open it as the test client with
`/TESTCLIENT`. Use a separate empty infobase for the test manager, which hosts the
Vanessa data processor and the MCP server. Using the platform’s test mode protocol,
the manager clicks buttons and reads fields in the client just as a user would.

Install `VAExtension` in the project infobase for steps marked `(Расширение)`
(“Extension”). The manager's infobase also needs it for `restart_vanessa`.
Follow the [VAExtension installation instructions](references/environment.md#расширение-vaextension-один-раз).

The two modes serve different purposes:

- **MCP** lets the agent inspect a live form while writing a scenario. Use it to find
  element names, see how the form responds to input, and investigate a failed step.
- **Batch mode** runs a finished scenario without an agent or MCP. Vanessa starts the
  manager and client, runs the steps, and writes the reports. Use this mode for MR and
  nightly runs and to verify the final result.

The agent connects to MCP servers at session startup. If the manager starts later, start
a new agent session so it can see the manager. Before concluding that tools are missing,
check separately whether the server is listed as connected, whether a tool can actually
be invoked, and whether the check has run.

## Workflow

For a ready feature file, go directly to step 7 using the project's batch command.
Steps 1–6 apply when exploring a live form or writing a scenario. Use the manager
infobase listed in the project. If none is configured, get its address before running.

1. If the session has no `vanessa` tools, tell the user and stop. Do not contact the
   server directly over HTTP.
2. Call `manage_test_client` with the `connect` action and the profile from “1C environment”.
3. Start with an example from the project’s scenario directory before exploring the form.
   If there is no example, first record the sequence “open the section, create a record,
   fill it in, save it”.
4. Write the steps in the feature file first. Then call `open_feature_file`, `check_syntax`,
   and `run_scenario` with `reloadAndRun`. Both the syntax check and the scenario run use
   the file open in the Vanessa editor. Investigate a failed step by inspecting the form
   with `get_form_analysis` using `only_visible` and `compact`, and with
   `get_form_element_data`. Use manual form interactions only to identify an element.
   Exercise the workflow through the scenario.
5. Pass absolute file paths to `vanessa` tools as 1C sees them.
6. Put a single-step trial scenario in the log directory. Keep it out of the scenario directory.
7. Require a fresh batch run before marking the scenario complete. `status.txt` must
   contain 0, JUnit must report no failures or errors, and the report must be nonempty.
   Success through MCP alone is insufficient.

## Red or a broken test

Red means the scenario failed while checking a requirement. For example, “the Discount
field contains 0,00 but the expected value was 50,00”, or a column required by the task
is missing. At that point, write the implementation code.

A test is broken if it cannot find the window, targets the wrong element, lacks the
required test data, fails to load the scenario, or has no connected client. An incorrectly
specified expectation also breaks the test, for example an ordinary space where a
nonbreaking space is required as the thousands separator. Fix the scenario in these cases.

Take the expected value from the requirement. If the form shows a different value, report
the discrepancy to the user and keep the expectation. Green means the same scenario
passes with the same expectation.

## Steps that work

Skip `search_for_steps_by_keywords` if the step name appears here or in an example.

| Task | Step |
|---|---|
| Connect to the client | In `Контекст`, use `Дано я подключаю профиль TestClient "<profile>"`. Without this step, a batch run uses the manager’s client. |
| Start with a clean state | In `Контекст`, use `И я закрываю все окна клиентского приложения`. |
| Open a section | `И В командном интерфейсе я выбираю '<Section>' '<Command>'`, then `Тогда открылось окно '<Title>'` |
| Open a list by link | `Когда я перехожу по навигационной ссылке 'e1cib/list/Документ.<Name>'` |
| Generate a unique value | `И Я запоминаю значение выражения 'Формат(ТекущаяУниверсальнаяДатаВМиллисекундах(), "ЧГ=0")' в переменную "Метка"`, then use `'$Метка$'` |
| Enter text in a field | `И в поле с именем '<Name>' я ввожу текст '<text>'` |
| Select a reference in a header field | `И из выпадающего списка с именем '<Name>' я выбираю по строке '<text>'` |
| Select a reference in a table column | `И в таблице "<Table>" из выпадающего списка с именем '<Column>' я выбираю по строке '<text>'` |
| Enter a value in a cell | `И в таблице "<Table>" в поле с именем '<Column>' я ввожу текст '<text>'`. After each entry, use `И в таблице "<Table>" я завершаю редактирование строки` so the change handlers fire. |
| Check a value | `Тогда элемент формы с именем '<Name>' стал равен '<value>'`. For a table, use `И в таблице "<Table>" поле с именем '<Column>' имеет значение '<value>'`. |
| Store a value | `И я запоминаю значение поля с именем '<Name>' как "<Variable>"` |
| Save and reopen | `И я нажимаю на кнопку с именем 'ФормаЗаписать'`, `И я сохраняю навигационную ссылку текущего окна в переменную "Ссылка"`, `И я закрываю текущее окно`, `И я перехожу по навигационной ссылке '$Ссылка$'` |
| Save and close | Click `ФормаЗаписатьИЗакрыть`, then use `И я жду закрытия окна '<Title>*' в течение 20 секунд`. |
| Wait for posting to complete | `И я жду доступности элемента с именем 'ФормаОтменаПроведения' в течение 20 секунд` |

The title of a new or modified form ends with an asterisk, as in `'... (создание)*'`.

## Pitfalls

- For a reference field, use the step in the table directly. Avoid scanning rows or
  inspecting screenshots. Select the value from the scenario variable instead of taking
  the first row in the list.
- The section’s function panel blocks the client until a command is selected. Open the
  section with the command interface step. If the panel opens, call
  `manage_command_interface` with `close_function_panel` once.
- An open test client prevents an extension from loading into the working infobase.
  Close the client using `close_test_client` or by closing its window, load the extension,
  restart the client, and call `connect`. Keep the manager running so the agent retains
  access to the `vanessa` tools.
- Steps marked `(Расширение)` (“Extension”) require an active `VAExtension` in the working infobase. If such a step fails before reaching the form, check that the extension is installed and safe mode is off. Follow [references/environment.md](references/environment.md) to configure it rather than replacing the step.

- If a “License limit” error appears at startup, first find and close the client left
  behind by an interrupted batch run. Leave the manager running.
- A failed example leaves a window open that interferes with the next example. Close all
  windows in `Контекст` and again at the end of the scenario.
- Have the scenario clean up the records it creates by marking them for deletion and
  confirming the dialog, or use a variable to generate unique data.
- Vanessa takes a screenshot of the window when a step fails. The settings are in
  [references/environment.md](references/environment.md). A passing run produces no
  screenshots. Keep screenshots and reports in the log directory and out of Git.
