---
name: checking-bsl-code
description: >-
  Checks 1C code with the BSL Language Server static analyzer for errors, code smells,
  vulnerabilities, and violations of 1C standards. Checks changed files or all modules
  in an extension or configuration. Use after editing BSL modules, before committing,
  and before marking work as “Done.” Also use for requests such as “check the code,”
  “run BSL LS,” “bsl-language-server,” “1C linter,” “1C standards,” “code smell,”
  “static analysis,” or “sonar.” Static analysis complements platform module checks
  and tests. Designer verifies compilation, and YAxUnit and Vanessa verify behavior.
---

# Checking code with BSL Language Server

## Running the analyzer

```bash
node <path to this skill>/scripts/bsl-check.mjs --src <extension directory> --changed <base branch>
```

- `--src` specifies the root of an extension or configuration exported to XML (the directory
  containing `Configuration.xml`). You can specify multiple roots.
- `--changed main` reports findings only in new files and files that have changed since the
  specified revision. Always use this option when checking your own changes. Pre-existing
  issues elsewhere in the project are outside the scope of the change.
- `--fail-on` sets the minimum severity that triggers exit code 1. The default is `error`.
- The analyzer uses `.bsl-language-server.json` in the project root if the file exists.
  Otherwise, it uses the skill’s [bsl-language-server.json](bsl-language-server.json),
  which applies the default rules and skips vendor-maintained code that cannot be modified.
- Reports go to `logs/bsl/` under the current directory (`--out`). Keep this directory out of Git.

On the first run, the script downloads the pinned BSL LS version to the user’s cache and verifies
its SHA-256 checksum. It downloads the JAR if Java 17+ is available, or a build with bundled Java
(about 170 MB) otherwise. To run offline, specify the path to a local copy of BSL LS with
`--bsl-ls` or the `BSL_LANGUAGE_SERVER` environment variable. Use `--help` for help.

Analyzing a large configuration can take several minutes. When working on an extension,
point the analyzer at the extension directory.

## Reading the output

Each finding appears as `file:line:column: severity Code: message`. The final line gives totals
by severity. Exit code 0 means there are no findings at or above the `--fail-on` threshold,
1 means there is at least one, and 2 means the analysis failed to start (see stderr for the error).

For the rule description, see `https://1c-syntax.github.io/bsl-language-server/diagnostics/<Code>`.
The page shows examples of incorrect and correct code and links to the relevant 1C standard
if the rule is based on one.

## Handling findings

| Severity | In code you added or changed | In code you did not change |
| --- | --- | --- |
| `error` | Fix before marking the work as “Done” | Flag for human review and leave the code as is |
| `warning` | Fix if the change is small. Otherwise, flag for human review | Leave as is |
| `information`, `hint` | Follow the project’s style. There is no need to resolve every finding | Leave as is |

After a fix, rerun both the analyzer and the tests. A change made to address a finding still changes the code.

Get human approval before suppressing a rule with a `// BSLLS:<Code>-off` comment or disabling
it in the settings. Record an approved project-wide exception in the project’s
`.bsl-language-server.json` and explain the reason in the commit message.

## Common false positives and findings that need judgment

- `CommonModuleInvalidType` means the common module’s flags do not match a standard module
  type (for example, a server module with “External connection” disabled). For YAxUnit test
  modules and extension service modules, this is usually deliberate. Get approval to disable
  the rule for the project.
- `QueryParseError` means the analyzer could not parse a dynamically constructed query.
- Transaction findings (`BeginTransactionBeforeTryCatch`, `CommitTransactionOutsideTryCatch`,
  `WrongUseOfRollbackTransactionMethod`, `PairingBrokenTransaction`) usually indicate a genuine
  standards violation. Place `НачатьТранзакцию()` before `Попытка`, `ЗафиксироватьТранзакцию()`
  as the last statement in `Попытка`, and `ОтменитьТранзакцию()` as the first statement in `Исключение`.
- `DeprecatedMethodCall` means the replacement may require a newer compatibility mode.
  Check the extension’s compatibility mode before changing the call.
