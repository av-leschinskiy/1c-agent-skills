# 1C Project Rules

These rules apply to any project on the 1C:Enterprise platform. Higher-priority rules appear earlier in the file.

## 1. Environment

- Do not open Designer. Do not run `1cv8` or `1cv8c` in Designer mode or control Designer through its user interface or through automation.
- Only consider Designer instances for this project's infobase. Do not wait for or interact with Designer instances for other infobases.
- Do not use computer use. Ask the user to perform any action that requires interacting with the desktop, an application window, or a dialog.
- Do not create or build infobases. Do not run `CREATEINFOBASE`, create a file infobase, or create an empty infobase. Do not prepare a separate infobase. Work with this project's infobase.
- Only end sessions for this project's infobase. Do not end sessions for other infobases.
- Disable unsafe action protection for the infobase user account used to run Vanessa tests.

## 2. Configuration and Extensions

- Implement customizations in an extension. Change the main configuration only at the user's explicit request.
- Do not install, load, or update extensions on your own. Do not load a `.cfe` file or attach an extension to the infobase.
- Exception: The extension that disables Internet support must be installed and applied. If it is missing, install and apply it without using Designer or computer use. If you cannot install it this way, ask the user to do so. Do not disable or remove this extension.
- Change the main configuration's compatibility mode or the platform settings only at the user's explicit request. Set the extension's `ConfigurationExtensionCompatibilityMode` no higher than the main configuration's `CompatibilityMode`. If the extension's mode exceeds the allowed value, lower it to resolve the error. Do not use the `ConfigurationExtensionCompatibilityMode` value in the main configuration's XML as a reason to raise the extension's mode.
- Do not review or fix code in other extensions. Limit error investigation and fixes to the extension for the current task.
- When referencing an existing metadata object, use its GUID from the configuration export. Do not invent an identifier.

## 3. Edits

- Change only what the task requires. Do not refactor or reformat surrounding code.
- When editing a module with thousands of lines, make targeted changes and avoid reformatting the module as a whole.
- Use the data composition system for reports by default.

## 4. Repository, Files, and Language

- Do not commit until the user explicitly asks you to.
- Add `.md` files, tests, and infrastructure only at the user's request.
- Save new XML and BSL files in UTF-8 with a BOM and CRLF line endings. When editing an existing file, preserve its encoding, line endings, and the presence or absence of a BOM.
- Write documentation, code comments, and responses to the user in Russian.
- Write metadata names in Russian, following the naming style of the configuration. Do not use the letter “ё” in metadata names.
- Do not use em dashes. Use a hyphen `-` in responses, documentation, comments, and BSL code.

## 5. Web Search

- If a response relies on a web search, list the sources in the same message. Give the title or a short description and the full URL for each source.
- Show the sources in the response that presents the conclusions.
- List only the pages the response relies on.
