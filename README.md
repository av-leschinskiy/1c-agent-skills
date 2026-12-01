# Agent Tools for 1C Development

Skills, MCP servers, and a development workflow for AI agents (Codex, Claude Code, Cursor, and others):

| Resource | Purpose |
| --- | --- |
| [AGENTSDEFAULT.md](templates/AGENTSDEFAULT.md) | A reference `AGENTS.md` for a 1C project. The [installation instructions](docs/install.md#5-project-agentsmd) explain how to adapt it during setup. |
| [testing-with-yaxunit](skills/testing-with-yaxunit/SKILL.md) | A skill for setting up YAxUnit, writing unit and integration tests in the test extension, running the tests, and reading jUnit reports. |
| [testing-with-vanessa](skills/testing-with-vanessa/SKILL.md) | A skill for writing Vanessa Automation scenarios against live forms through MCP Vanessa, running them in batches, checking run status, and reading JUnit and Allure reports. |
| [checking-bsl-code](skills/checking-bsl-code/SKILL.md) | A skill for running BSL Language Server on changed files only to check for errors, code defects, vulnerabilities, and violations of 1C standards. The script automatically downloads the pinned analyzer version. |
| [mcp/objects](mcp/objects) and [extensions/СервисОбъектов](extensions/СервисОбъектов) | The `onec-objects` MCP server lets the agent search for types and objects, read schemas and individual objects, and create a catalog item or an unposted document in your infobase. It uses the HTTP service provided by the `СервисОбъектов` extension. |
| [mcp/bsl-platform](mcp/bsl-platform/start.mjs) | The `bsl-platform` MCP server provides access to the platform help (Syntax Assistant) for your installed version, including signatures, type properties, and execution contexts. It runs a pinned version of [mcp-bsl-platform-context](https://github.com/alkoleft/mcp-bsl-platform-context). |
| [Superpowers](https://github.com/obra/superpowers) | Skills for specification-driven development, covering brainstorming, planning, TDD, subagents, and verification before declaring work complete. The setup instructions install Superpowers alongside this repository as a separate clone of the latest upstream `main`. The update instructions update it together with the toolkit. |
| [docs/workflow.md](docs/workflow.md) | A workflow for making changes to a 1C project with an agent. It explains how each Superpowers step applies to 1C, when to use each test level, and what to check before declaring work complete. |

This material comes from the course “Разработка на 1С с AI-агентами” (Infostart, 2026), including lessons
on using an MCP server to access 1C, YAxUnit and TDD, and scenario testing with Vanessa Automation,
as well as homework runs and reviews.

The tools work independently of any particular machine or agent harness. Paths, infobases, ports, and the user account
are specified in the “1C Environment” section of your project's `AGENTS.md` and in your harness's MCP configuration entry.
The agent fills in these details with you.

## How to Install and Update

Tell your agent:

> Set up the skills and MCP servers from https://github.com/av-leschinskiy/1c-agent-skills by following the instructions in the repository.

To update:

> Update 1c-agent-skills by following the instructions in the repository.

## Instructions for the Agent

- **Install** the toolkit by following [docs/install.md](docs/install.md).
- **Update** an existing installation by following [docs/update.md](docs/update.md).

Clone the repository with git, either as a project submodule or as a shared clone for all projects.
Link the skills into the harness's skills directory and add an MCP entry to its configuration.
Use git for updates. Do not use plugins, marketplaces, or `skill-installer`, or copy files.

## Why git Instead of a Plugin

A plugin and its marketplace use the same git repository but add a manifest, a catalog, a version, and a cache,
each in a harness-specific format. For a set of skills and one MCP server, these are unnecessary moving parts.
All harnesses can read `SKILL.md` and accept an MCP configuration entry, and git already provides versioning,
history, review, and updates.

## Verification

- The YAxUnit and Vanessa skills were tested during the course on Linux with platform version 8.5, using Codex and Claude Code.
- `checking-bsl-code` was tested on Linux with Java 21 and with the build that bundles Java. Windows and macOS have not been tested.
- The MCP server was verified with automated tests (`npm test`) and during the course as part of the training project's extension.
- `bsl-platform` was tested over MCP on Linux with Java 17 and the help files for platform version 8.5. The same
  server version was used in the course runs.
- Superpowers v7.0.1 was tested with the 1C skills during the course. Setup installs the latest upstream version.
  Newer versions are not separately tested with the 1C skills.
- The `СервисОбъектов` extension was loaded and verified by sending requests on platform version 8.5 (Linux).
  For versions 8.3.24–8.3.27, verify it in your own infobase and report any problems.
- Codex followed [docs/install.md](docs/install.md) in a new project to set up the skills, MCP, and the extension,
  then made a change and verified it with `onec-objects` and BSL LS.

## License

[MIT](LICENSE).
