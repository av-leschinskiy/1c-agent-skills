---
name: testing-with-yaxunit
description: >-
  Sets up YAxUnit for a 1C project and writes and runs tests in a test extension.
  Covers run configurations, the jUnit report and exit code, and the Red → Green
  cycle. Use YAxUnit by default for test-driven changes to server-side 1C code.
  Use for requests such as “set up YAxUnit,” “write a test,” “run the tests,”
  “unit test,” “integration test,” “ИсполняемыеСценарии,” “RunUnitTests,” “a test
  failed,” “the run is red,” or “exit code 0 but no tests,” or when you need to
  verify server-side code or a database write without checking it manually in 1C.
  To check a form from the user's perspective, use `testing-with-vanessa`.
---

# YAxUnit tests

The “1C environment” section of the project's `AGENTS.md` lists the platform, infobase,
user, log directory, and extension names for the machine. If the section is missing,
fill it in with the user using [references/environment.md](references/environment.md)
before running any commands. The commands are in that reference as well.

## Setup (once)

1. Download an official release compatible with the platform from the GitHub repository
   `bia-technologies/yaxunit`. Place the `.cfe` in the repository outside the source
   directories (`vendor/yaxunit/`). Record the version and sha256 in `AGENTS.md`.
   Treat the file as a third-party artifact. Do not export it to XML or edit it.
   Update it only as a separate task.
2. Load the engine into the infobase and disable both safe mode and protection against
   unsafe actions for the engine. Otherwise, it cannot read the run configuration or
   write the report.
3. Create a separate test extension and keep its source alongside the product extension
   sources. Load it and disable protection so the tests can write and delete data.
4. Create one run configuration per test level and one for the full suite (see “Running tests”).
5. Verify the setup with one passing test and one that fails on its own assertion.
   Check that the run produces a report and exit code 1. Remove the verification tests,
   reload the extension, rerun, and verify the exit code and report as described in Results.
   Follow the project's rules for commits. Setup alone does not request a commit.

Check method signatures against the source at the same release tag (`exts/yaxunit/src` on
GitHub). Memory is unreliable, and the documentation site may be ahead of the release.
Look there first for helper methods (`ЮТест`, `ЮТТесты`, `ЮТТестовыеДанные`).

## Test module

Implement tests in common modules of the test extension. Enable `Сервер` and disable
`Глобальный` and `Вызов сервера`. If either `Глобальный` or `Вызов сервера` is enabled,
YAxUnit silently skips the module during test discovery. Register tests that read or
write the infobase as server-side tests (`ДобавитьСерверныйТест`).

Set the test level with a module tag before the first suite. Use `ЮТТесты.Тег("Юнит")`
for a rule that requires no database access and `ЮТТесты.Тег("Интеграция")` for database
writes and reads. Name the suite after what it tests and the test after the rule it
checks. Use `Метод_Уточнение` for the method name and `Метод(). Уточнение` for the
display name.

```bsl
Процедура ИсполняемыеСценарии() Экспорт

	ЮТТесты
		.Тег("Юнит")
		.ДобавитьТестовыйНабор("Общий модуль ИмяМодуля. Метод()")
			.ДобавитьСерверныйТест("Метод_Уточнение", "Метод(). Уточнение");

КонецПроцедуры
```

Because the test lives in another extension, it can access only the exported methods
of the module under test. It is fine to extract the rule under test into an exported
function. Use square brackets to access a manager from the base configuration
(`Справочники["Имя"]`) so the module check does not require you to adopt the object
into the extension.

When Designer checks the syntax of the test extension, it reports “Variable is not
defined” for `ЮТТесты` and `ЮТест` because the checker cannot see the engine extension.
The calls work in a 1C:Enterprise session, so leave those lines as they are. Actual
compilation errors appear in the same list and cause YAxUnit to skip the module
(see “Results”).

## Test data and assertions

When using the `ЮТест.Данные().КонструкторОбъекта(...)` builder, set the fields that
matter to the test with `Установить`. Use `ФикцияОбязательныхПолей` to populate the
remaining required fields and leave empty optional fields alone. If saving the object
requires an existing catalog item, find it in the infobase and pass its reference.
Leave the item unchanged. Set the reference before calling `ФикцияОбязательныхПолей`
or the builder will create a new object.

Call `ТабличнаяЧасть("Имя")` once per tabular section, then add its rows in sequence.
Calling it again for the same section clears the rows already prepared.

Apply `.УдалениеТестовыхДанных()` to a module or test that uses the infobase. This
deletes data created by the builder even after an assertion fails. The builder does
not track data created by the code under test. Keep the object reference or register
record key and pass it to `ЮТест.Данные().ДобавитьКУдалению(...)` before running any
assertions. `ДобавитьКУдалению` replaces the variable passed to it with an array.
Pass a copy if you need the original value later.

If the code under test starts its own transaction, use `.ВТранзакции(Ложь)`. The nested
YAxUnit transaction breaks rollback, so cleanup in this case relies entirely on
`УдалениеТестовыхДанных`.

To check records in a database table, use `ЮТест.ОжидаетЧтоТаблицаБазы("Вид.Имя")` with
the predicate `ЮТест.Предикат().Реквизит("Поле").Равно(...)`. To check fields in a
result, use `ЮТест.ОжидаетЧто(Значение).Свойство("Поле").Равно(...)`.

For an HTTP service, have the handler pass the request to a common module. Call that
module from the test with a request built using `ЮТест.Данные().HTTPСервисЗапрос()`
(`.Метод`, `.ДобавитьЗаголовок`, `.УстановитьТелоКакСтрокуJSON`). This test does not
require publishing the service.

## Red → Green

Red means the test fails **on its own assertion**. The stub for the code under test
returns an empty result (`Новый Структура`, an empty value, or, for HTTP, a response
with a success status code and an empty body as specified by the contract).
`ОжидаетЧто` then reports “expected X, got Y.”

An “unimplemented” exception, a compilation error, a failure during test data setup,
or an incorrectly written expectation means the test is broken. Fix the test before
implementing the code.

Green means the same test passes with the same expectation. Derive the expectation
from the requirement. If the code returns a different value, report the discrepancy
to the user and keep the expectation as written.

## Running tests

Run YAxUnit against the project infobase listed in the “1C environment” section
of the project's `AGENTS.md`.

A test run does not load extensions. After editing an extension, close your own
test clients and load the extension. If another session blocks the update, ask its
owner to close it. Apply the engine and test extension settings from Setup only to
those extensions. Then run the tests. For the commands, see [references/environment.md](references/environment.md).

Run configuration for one test level (JSON stored alongside the tests in the repository):

```json
{
  "filter": { "extensions": ["<test extension>"], "tags": ["Юнит"] },
  "reportFormat": "jUnit",
  "reportPath": "<logs>/yaxunit/юнит.xml",
  "exitCode": "<logs>/yaxunit/юнит-exit.txt",
  "closeAfterTests": true
}
```

For the full suite, use the same configuration with `tags` omitted. Without the
extension filter, the run includes test modules from other extensions. To run a
single test, create a separate configuration with `"tests": ["ИмяМодуля.ИмяМетода"]`
in `filter`. Leave the full-suite configuration as it is.

## Results

Use the report to determine the outcome. The 1C window and the exit code alone are
insufficient.

- In the `exitCode` file, 0 means the tests passed and 1 means there were failures.
  The `failure` element in the jUnit report contains the failure message.
- YAxUnit skips a module with a compilation error, and the exit code can still be 0.
  Compare the test count in the report with the number of registered tests.
- Verify that the report is from the current run by checking the file timestamp as
  well as its contents.

To show the user a test run in 1C, open the “YAxUnit” section and select “Run all tests.”
