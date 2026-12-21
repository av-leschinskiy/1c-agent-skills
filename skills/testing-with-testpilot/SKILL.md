---
name: testing-with-testpilot
description: >-
  Exercises live 1C managed forms through Testpilot MCP. Use for interactive 1C
  checks with Testpilot, tc_session, tc_field, tc_table, edit_state_unavailable,
  row_coverage_unverified, or running a .feature through tc_run_compatible_scenario.
  Use testing-with-vanessa for native Vanessa Automation batch runs and Allure,
  and testing-with-yaxunit for server-side tests without the UI.
---

# Testing 1C forms with Testpilot

Use the project's test infobase and configured MCP server. The examples use the
server name `testpilot`. Substitute the actual prefix from the client's tool list.
For an unfamiliar action ask `mcp__testpilot__tc_app(action="describe_action", name="set_cell_text")`.

## Choose the client

- Call `mcp__testpilot__tc_session(action="list_connections")`. Match the base,
  user and port to the task. Pass that `connection_id` on subsequent calls,
  including scenario runs. Leave a borrowed client open.
- To attach to a running test client use `action="connect"` with its port. To
  start your own use `action="launch_client"` with the configured `profile`.
  For a local Linux launch without a profile, specify `base`, `user`, the thin
  client path as `exe` and `desktop="isolated"` if Xvfb is available.
- `application_ready=true` can precede startup dialogs. On BSP, when startup
  information is enabled, wait with `mcp__testpilot__tc_window(action="check_window",
  form_name="Обработка.ИнформацияПриЗапуске.Форма.Форма", timeout=5)`.
  If closing all windows gives `edit_state_unavailable`, inspect
  `mcp__testpilot__tc_app(action="get_active_window")`. Close only the identified
  startup window (`url=e1cib/app/Обработка.ИнформацияПриЗапуске`) with
  `mcp__testpilot__tc_window(action="close_window", ref=window.ref)`.

## Check the effect of a command

Example for an authorized BSP copy. The following calls use one connection.
Each find returns the address in `object.ref`. Resolve controls again after
opening another form. Prefer a named lookup over a full form dump.

```text
mcp__testpilot__tc_window(action="execute_command", command="e1cib/data/Справочник._ДемоВидыНоменклатуры")
name = mcp__testpilot__tc_find(action="find_object", name="Наименование", require_unique=true)
save = mcp__testpilot__tc_find(action="find_object", name="ФормаЗаписать", require_unique=true)
mcp__testpilot__tc_field(action="click", ref=save.object.ref)
mcp__testpilot__tc_window(action="get_user_message_texts")
```

The link already opens a new card. On an empty card expect a message about
the required name and no saved link. A click can return `ok=true` in this case.
An unreadable message panel is inconclusive.

```text
mcp__testpilot__tc_field(action="input_text", ref=name.object.ref, text="TP-kind-041248")
mcp__testpilot__tc_field(action="click", ref=save.object.ref)
saved = mcp__testpilot__tc_app(action="get_active_window")
```

Use a fresh name each run. Check that `saved.url` identifies the new object
(`?ref=` in this example) before closing. Reopen with `execute_command` using
that URL, find the name again and verify `mcp__testpilot__tc_field(action="get_text",
ref=name.object.ref)`. If saving failed, read the messages before retrying.
For a form reaction compare the affected field before and after the change.

## Edit and verify a table

1. Locate `mcp__testpilot__tc_find(action="find_object", cls="Table", name="Товары")`.
   Use its `object.ref` as T. Check the existing rows before adding one with
   `mcp__testpilot__tc_table(action="table_add_row", ref=T)`.
2. For a reference try `mcp__testpilot__tc_field(action="select_value", ref=field, value=item)`.
   A nested item may be outside the current group. Inspect the active window after
   a miss. If needed open the picker with `start_choosing`. Find its own table.
   For each group use `tc_table` actions `goto_row` with `column` and `value`,
   then `choose_row` when `found=true`. Locate the exact item, verify it with
   `get_cell_text` and click the picker's select button. Recheck the document row.
3. On the intended row use `mcp__testpilot__tc_table(action="set_cell_text", ref=T,
   column="ТоварыКоличество", text="5")`. If editing is still pending, resolve
   the input and finish with `end_edit_row`. A numeric display such as `5,000`
   can be equivalent to 5 in the client's locale.
4. On 8.3.27 use `get_cell_text` for the current cell. If `check_rows` reports
   `row_coverage_unverified`, read back with `mcp__testpilot__tc_table(action="read_rows",
   ref=T, max_rows=2)` for a one-row expectation. Require `ok=true`, `row_count=1`,
   one returned row, `truncated=false` and matching product and quantity. Report
   incomplete coverage if the view is filtered or the result is partial.

## Run a compatible feature

Use a path visible to the MCP server, translating host paths for containers.
With `TC1C_COMPATIBLE_SCENARIOS=true` the server exposes
`mcp__testpilot__tc_run_compatible_scenario(framework="vanessa", path=path,
connection_id=id, check_only=true)`. Supply `settings_path` for a VAParams profile
and verify its target. A complete check only validates step resolution.

Repeat with `check_only=false` and `result_mode="full"` for diagnostics. Check the
expected scenarios actually ran, their statuses and failures. Inspect
`navigation_failed` against the link and metadata in this base. Report
`execution_disabled` as a blocked step with file and line. Keep execution
permissions unchanged. A UI-only probe cannot establish that a blocked BSL step passed.

## Finish

Close only forms you opened. Check for pending changes before stopping a client
you launched. `mcp__testpilot__tc_session(action="stop_client", connection_id=id)`
can force an exit on an unexpected question. Resolve known dialogs explicitly
with `tc_window` action `answer_dialog`, matching `expected_question` and
`button_title`. Leave uncertain changes intact. Verify exit and report any
forced shutdown.
