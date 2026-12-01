# Setup guide for agents

The user has given you a link to this repository and asked you to set up the skills and MCP servers. Follow the steps below. To update an existing setup, see [update.md](update.md).

Set up the repository **as a Git clone** and update it **through Git**. Do not use harness plugins or marketplaces (`/plugin`, `codex plugin`, Cursor catalogs), `skill-installer`, npm packages, or file copies. Copied files do not receive updates, and each harness has its own plugin format. Use a single clone and point the harness to it through skill links and MCP configuration entries.

Set up the harness you are running in, then ask the user whether they need any other harnesses on this machine. If you need to look up the MCP configuration format or the skills directory for your harness, consult its documentation. The steps below specify what to put there.

## 0. Check the existing setup

- Check whether the repository is already set up. Look for a submodule with this repository's URL in the project's `.gitmodules`, a clone at `~/.agents/vendor/1c-agent-skills`, or links to `.../1c-agent-skills/skills/...` in the skills directories. If you find any of these, follow the update instructions in [update.md](update.md).
- Check the harness's plugin list for the Superpowers plugin. In Claude Code, use `/plugin`. In Codex, use `/plugins`. If it is installed, ask the user whether to remove the plugin and set up Superpowers as a clone in step 1 so that Git updates it alongside the toolkit, or keep the plugin and skip Superpowers in steps 1 and 2. Two sources for the same skills can drift apart.
- If Superpowers is already set up as a clone or submodule (the `obra/superpowers` URL in `.gitmodules`, or a clone at `~/.agents/vendor/superpowers`), reuse it. Do not create a second one.
- Read the project's `AGENTS.md` (or `CLAUDE.md`). If the project already has a way to work with 1C, such as a script or CLI for loading extensions, a file containing the infobase address, or directory conventions, **use those mechanisms** when running the commands below. The project's rules take precedence over the literal paths, names, and invocation methods in this guide.

## 1. Clone the repository

Ask the user where to set it up:

- **In the project** — use a submodule at `vendor/1c-agent-skills` (or a directory that follows the project's conventions). The project commit pins the version, so colleagues get the same version with the repository.
- **For all projects on the machine** — clone it to `~/.agents/vendor/1c-agent-skills`.

```bash
git submodule add https://github.com/av-leschinskiy/1c-agent-skills.git vendor/1c-agent-skills
git submodule add -b main https://github.com/obra/superpowers.git vendor/superpowers
# или для всех проектов:
git clone https://github.com/av-leschinskiy/1c-agent-skills.git ~/.agents/vendor/1c-agent-skills
git clone https://github.com/obra/superpowers.git ~/.agents/vendor/superpowers
```

[Superpowers](https://github.com/obra/superpowers) lives in a separate clone alongside this repository. Use the latest commit on the upstream `main` branch, which contains released versions. Development takes place on `dev`. Update Superpowers alongside the toolkit as described in [update.md](update.md).

In the steps below, `<клон>` is the path to this repository and `<superpowers>` is the path to the Superpowers clone.

## 2. Skills

The `checking-bsl-code` skill requires Node.js 22+. Java is optional. If Java is unavailable, the script downloads an analyzer build that bundles it.

For each directory matching `<клон>/skills/<имя>` or `<superpowers>/skills/<имя>`, create a link named `<имя>` in your harness's skills directory. Include the Superpowers directories only if the user chose in step 0 to use Superpowers as a clone. Use the project skills directory for a submodule and the user skills directory for a clone shared by all projects:

| Harness | In the project | For all projects |
| --- | --- | --- |
| Codex, Cursor, and other harnesses that read `.agents/skills` | `.agents/skills` | `~/.agents/skills` |
| Claude Code | `.claude/skills` | `~/.claude/skills` |

- **For a submodule, use relative links** from the skills directory (`ln -s ../../vendor/1c-agent-skills/skills/<имя> .agents/skills/<имя>`). An absolute path from your machine will not resolve on your colleagues' machines. For a clone shared by all projects, use absolute links.
- One skills directory may itself be a link to another (for example, `.claude/skills → .agents/skills`). In that case, create the links once, in the directory the link points to.
- On Windows, use `New-Item -ItemType Junction -Path <каталог скиллов>\<имя> -Target <клон>\skills\<имя>`. This does not require administrator privileges. A junction requires an absolute target path, so when using a submodule, tell the user that colleagues on Windows will need to create the links on their own machines.
- If a directory with the same name already exists, show it to the user and ask how to proceed before overwriting anything.
- If the project has tests or checks for the contents of `.agents/skills`, run them. If a check rejects links into the submodule, update it to accept those links.

## 3. The `onec-objects` MCP server

You need Node.js 22+, a 1C infobase published over HTTP through Apache or IIS, and permission to load an extension into it. Skip this step if the user does not want to give the agent write access to the infobase.

1. Build the server with `npm --prefix <клон>/mcp/objects ci && npm --prefix <клон>/mcp/objects run build`. Git does not track the `node_modules/` or `dist/` directories in the clone.
2. Load the extension from `<клон>/extensions/СервисОбъектов` into the infobase using the project's procedure, if it has one (step 0). Otherwise, in Designer, choose “Configuration → Configuration extensions → Load from files” or run
   `1cv8 DESIGNER /F"<база>" /N"<пользователь>" /LoadConfigFromFiles "<клон>/extensions/СервисОбъектов" -Extension СервисОбъектов /UpdateDBCfg -Extension СервисОбъектов`.
   Before loading the extension, ask the user to close active 1C sessions for this infobase. Do not force sessions to terminate.
   The XML was exported in 8.3.24 format. A format version warning is expected when loading it on a newer platform version. If the web publication does not already expose the extension's HTTP services, publish them by selecting the HTTP services checkbox under “Administration → Publish to web server”.
3. Verify the service. With HTTP Basic authentication using a 1C account, `GET <адрес публикации>/hs/objects/types?q=.&limit=5` should return JSON containing `items`. A 401 indicates an incorrect user. A 404 indicates that the HTTP services have not been published or the extension has not been loaded.
4. Add a stdio server to the harness's MCP configuration:

   | Field | Value |
   | --- | --- |
   | name | `onec-objects` |
   | command | `node` |
   | arguments | `<клон>/mcp/objects/dist/index.js` |
   | environment | `ONEC_HTTP_URL` — publication URL without a trailing `/`; `ONEC_USER` — 1C user; `ONEC_PASSWORD` — password, if any |

   - Store the **password** only in the harness's user configuration or in a system environment variable. Keep it out of project files tracked by Git.
   - A **project configuration tracked by Git** (when using a submodule) must not contain absolute paths specific to your machine. If the harness cannot resolve a relative path to `dist/index.js`, put the entry in the user configuration.
   - If the project already provides the infobase address through a script, `stand.json`, or a similar mechanism, use a short wrapper script in the project instead of hardcoding values in the configuration. Have the wrapper determine `ONEC_HTTP_URL` and `ONEC_USER`, set them in `process.env`, and use `import` to load `<клон>/mcp/objects/dist/index.js`.
5. Verify the setup in a new session. The `find_types` tool should return infobase types for the query `.`. To check in the current session, start the server manually and send it `tools/list` over stdio.

The test manager starts the Vanessa server. Its configuration entry is described in the `testing-with-vanessa` skill. The `testing-with-yaxunit` skill sets up the YAxUnit engine when you run the first test.

## 4. The `bsl-platform` MCP server

The server gives the agent access to the platform's Syntax Assistant, including method signatures, type properties, and the contexts in which they are available. The server is [alkoleft/mcp-bsl-platform-context](https://github.com/alkoleft/mcp-bsl-platform-context). The script `<клон>/mcp/bsl-platform/start.mjs` downloads and starts the pinned version. It requires Node.js 22+, Java 17+, and a local 1C platform installation. The help files come from the installation directory, so they match the installed platform version. If the platform is unavailable on the agent's machine (for example, it is installed only on the server), skip this step and tell the user.

1. Find the platform version directory containing `shcntx_*.hbk`. It is usually `/opt/1cv8/x86_64/<версия>` or `C:\Program Files\1cv8\<версия>`. If the project has its own way to locate the platform (step 0), use it. If several versions are installed, ask which one the infobase runs on.
2. Run `ONEC_PLATFORM_PATH=<каталог> node <клон>/mcp/bsl-platform/start.mjs --check` (on Windows, set `$env:ONEC_PLATFORM_PATH=...`). The script downloads the JAR to the user's cache and reports whether Java or the help files are missing.
3. Add a stdio server to the harness's MCP configuration:

   | Field | Value |
   | --- | --- |
   | name | `bsl-platform` |
   | command | `node` |
   | arguments | `<клон>/mcp/bsl-platform/start.mjs` |
   | environment | `ONEC_PLATFORM_PATH` — directory from step 1; `JAVA_HOME` — set this if the required Java version is not the first one in `PATH` |

   The guidance on absolute paths in project configuration from step 3.4 also applies here.
4. Verify the setup in a new session. The `search` tool should return the method for the query `СтрНайти`.

## 5. Project AGENTS.md

Use [AGENTSDEFAULT.md](../templates/AGENTSDEFAULT.md) as the template for the target 1C project's rules. Read it before taking any step that modifies the infobase or its extensions. Follow the project's existing rules during setup. If they prohibit you from performing an action, ask the user to perform it.

If `AGENTS.md` is missing, create it from the template. If it exists, preserve the current rules and adapt the relevant parts of the template without rewriting the whole file. Resolve any conflicts with the user. The template is a reference. Its restrictions and exceptions should reflect how the project works. The template is not installed as a skill and does not replace the toolkit's own instructions.

Add a short entry to the project's `AGENTS.md` with **a reference to the commands in this file rather than a copy**. A copy will go stale with the first update.

```markdown
Внешние инструменты 1С (скиллы, MCP `onec-objects` и `bsl-platform`, расширение
`СервисОбъектов`) — подмодуль `vendor/1c-agent-skills`, скиллы Superpowers — подмодуль
`vendor/superpowers`; файлы в них не править. Подключение и обновление —
`vendor/1c-agent-skills/docs/`. После клонирования проекта: `git submodule update --init`.

Перед задачей на доработку прочитать порядок работы —
`vendor/1c-agent-skills/docs/workflow.md`.
```

For a clone shared by all projects, use paths under `~/.agents/vendor/1c-agent-skills` in the entry.

On first use, the skills will ask you to fill in the “1C environment” section with the platform, infobase, publication URL, user, and log locations. If you already have these values, fill them in now. Omit passwords.

## 6. Report back to the user

- Report what you set up. Include the revisions of the toolkit and Superpowers clones (`git -C <путь> log -1 --oneline` and, for Superpowers, also `git -C <superpowers> describe --tags`), the links, the MCP entries, and whether you loaded the extension. Mention anything you skipped and why.
- **Start a new agent session.** The harness reads skills and MCP configuration at startup.
- Show the project changes with `git status` and commit them according to the project's rules if the user asks.

## What to avoid

- Do not edit files in the clone. Put machine-specific settings in the project's `AGENTS.md` and the MCP entries.
- Do not put passwords or tokens in `AGENTS.md`, project configuration files, or commits.
- Do not install these skills through a plugin or marketplace alongside the clone. Two sources for the same skill can drift apart.
