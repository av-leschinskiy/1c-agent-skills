# Workflow for Making Changes in 1C with an Agent

Agents should read this before starting a task that changes a configuration or an extension. The Superpowers skills define the workflow from specification through planning to TDD. This document explains how each step applies to 1C and which tool to use. For instructions on each skill, see its `SKILL.md`. Project rules (`AGENTS.md`) take precedence over this document, including rules for loading changes into the infobase, choosing directories, and naming items.

## 1. Requirements — brainstorming

Start every change with the `brainstorming` skill, even if the task seems small. In 1C, a “small” change often affects a form, how data is written, and access rights all at once.

- The human decides what the user sees (a form, printed output, or a service response). The agent proposes the internal design (modules, attributes, and how to store the data).
- Express acceptance criteria in terms of observable values, such as a form field value, a line in a response, or a register record. Use examples to define boundaries (“9 items get no discount, 10 items get a discount”). For a form, the human can provide a Gherkin draft to use as the basis for a Vanessa scenario.
- Verify facts about the infobase using the appropriate source:
  - For metadata, types, attributes, and sample data, consult the `onec-objects` MCP server or the project's configuration export.
  - For a platform method or property, use the `bsl-platform` MCP server to check its signature, availability in the relevant context (client, server, or external connection), and platform version.

## 2. Planning — writing-plans

In the plan, specify the test level for each part of the change:

| What to verify | Test level | Skill |
| --- | --- | --- |
| A rule, calculation, or function that runs without an infobase | YAxUnit unit test | `testing-with-yaxunit` |
| Writing data, posting documents, generating register records, or enforcing access rights | YAxUnit integration test with data in a transaction | `testing-with-yaxunit` |
| What the user sees and enters on a form | Vanessa scenario covering the critical path | `testing-with-vanessa` |

The scenario tests the form. Leave rule and write-operation checks to YAxUnit to avoid duplicating server-side tests. A change with no form of its own does not need a scenario.

If the change includes a Vanessa scenario, start the test manager **before** the agent session in which the scenario will be written. The harness connects to the MCP servers when the session starts.

## 3. Implementation — TDD

Use `test-driven-development` together with the testing skills in the table. For a large plan, use `subagent-driven-development` or `executing-plans`.

- Red means the test fails **because the requirement is unmet**: it expected 90 and got 100. A failure involving a window, test data, or loading the extension or scenario means the test is broken. Fix it before counting the result as Red.
- Implement the change in an extension. Changing the base configuration requires an explicit decision from the human.
- Loading changes into the infobase, updating the database configuration, and writing data all change state. For each action, show the human the command and get their “OK” before running it.
- Before calling an unfamiliar platform method, check it with `bsl-platform`.

## 4. Before Calling the Work “Done”

Apply the `verification-before-completion` skill as follows in 1C:

1. Run `checking-bsl-code` on the changed files. It must report no errors. Show the human any review notes.
2. Run YAxUnit and Vanessa in batch mode from the command line **without the agent**. Verify that the exit code is 0 and that the report is from the current run and lists tests that actually ran. An empty report fails this check even if the 1C process exits with code 0.
3. Verify the result from the user's perspective by inspecting the form, the service response, or the document in the infobase.

## 5. Completion

Follow the `finishing-a-development-branch` skill and the project's rules for committing, merging, or opening an MR. Tell the human what changed, which commands you ran to verify it, what the results were, and what fell outside the scope of verification.
