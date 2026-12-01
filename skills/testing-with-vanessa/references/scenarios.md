# How to organize and write scenarios

## Define acceptance criteria before writing code

Base the scenario on the requirement, not on what the form currently displays. First, work with the requester to turn a rough request into concrete examples: what to enter, what the form should show, and where the boundary lies. Give examples on both sides of each boundary (9 and 10 units, 10,000.00 and 10,000.01).

```gherkin
# language: ru

Функционал: Скидка за количество в счёте покупателю

Контекст:
	Дано я подключаю профиль TestClient "<профиль>"
	И я закрываю все окна клиентского приложения

Структура сценария: Скидка с 10 единиц
	...
	Тогда в таблице "Товары" поле с именем 'ТоварыСкидка' имеет значение '<Скидка>'
	И в таблице "Товары" поле с именем 'ТоварыВсего' имеет значение '<Всего>'

Примеры:
	| 'Количество' | 'Скидка' | 'Всего'  |
	| '9'          | '0,00'   | '900,00' |
	| '10'         | '50,00'  | '950,00' |
```

Each row in the `Examples` table runs the scenario once with that row’s values and appears as a separate case in the report. Add a row for each new boundary instead of writing a new scenario.

Exhaustive coverage is impractical. Always cover the boundaries and a typical case. Choose additional cases based on risk.

## Directories and names

```text
features/
  Продажи/
    СчетПокупателю/
      СкидкаЗаКоличество.feature
  НСИ/
    НовыйТовар.feature
  Общее/
    СоздатьСчетПокупателю.feature
```

- Mirror the configuration sections in the directory structure so that an invoice scenario is easy to find in the same section as the invoice document.
- Use one feature per file. Name the file after the feature it tests, rather than the task number.
- Put shared setup steps in an exported scenario in `Общее/` and call it as a step.
- Keep scenarios in Git alongside the code. Store screenshots and reports in the log directory.

## Test suites

Define a suite by directory or by tags. A batch run accepts a directory or a single scenario file. Place tags such as `@Продажи` above `Функционал`. Use the Vanessa parameters `СписокТеговОтбор` and `СписокТеговИсключение` to include or exclude tags.

- For an MR, run the scenarios for the affected section on a fresh database. Require two consecutive passing runs before merging.
- Run the entire directory overnight and review the report in the morning.

## What makes a good scenario

- **Waits for an event.** Use a step such as `я жду закрытия окна … в течение 20 секунд` to wait up to 20 seconds for the window to close instead of pausing for a fixed interval.
- **Creates its own test data.** Use a variable to supply a unique value. Avoid relying on the first row in a list or on data left by another test.
- **Checks the resulting value.** Follow the action with an assertion step such as `имеет значение` (“has the value”) or `стал равен` (“became equal to”). Clicking a button alone proves nothing.
- **Tests the entire user workflow.** Enter data, recalculate, save, and reopen the document.
