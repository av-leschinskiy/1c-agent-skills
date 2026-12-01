# Updating: Instructions for the Agent

The user linked to this repository (or named it) and asked for an update. Follow the steps below. For first-time setup, see [install.md](install.md).

Use Git for updates. Do not use plugins or `npx`, download archives, or copy files over the existing installation.

## 1. Locate the installation

Check in the following order. If you find multiple installations, update each one and tell the user.

1. **Project submodule:**
   `git config -f .gitmodules --get-regexp '^submodule\..*\.url$' | grep 1c-agent-skills` —
   the key name contains the submodule path (`submodule.<путь>.url`).
2. **Clone shared by all projects:** `~/.agents/vendor/1c-agent-skills`.
3. **Skill symlinks:** Run `readlink` on `testing-with-yaxunit`,
   `testing-with-vanessa`, and `checking-bsl-code` in the agent harness’s skill directories
   (see the table in [install.md](install.md#2-скиллы)). The symlinks point into the clone.

If you find no installation, see [install.md](install.md).

In the steps below, `<клон>` stands for the clone path you found. Locate Superpowers the same way: look for a submodule with `obra/superpowers` in its URL, check for a clone at `~/.agents/vendor/superpowers`, or run `readlink` on `brainstorming`. Its path is shown below as `<superpowers>`. If you find no separate installation and the Superpowers symlinks point into a harness plugin, skip the Superpowers steps. The plugin handles its updates.

## 2. Check that the clone is clean

```bash
git -C <клон> status --porcelain
git -C <superpowers> status --porcelain
```

If a command produces output, the corresponding clone has local changes. Before discarding anything, show the user the output of `git -C <клон> diff`. Move machine-specific values into the project’s `AGENTS.md` or the MCP configuration entry. Propose any fix in this repository through an issue or pull request. Once the user agrees, run `git -C <клон> checkout -- .` and continue.

## 3. Update

Save the current revisions: `OLD=$(git -C <клон> rev-parse HEAD)`,
`SP_OLD=$(git -C <superpowers> rev-parse HEAD)`.

- **Clone shared by all projects:**

  ```bash
  git -C <клон> pull --ff-only
  git -C <superpowers> pull --ff-only
  ```

- **Submodule** (it has a detached HEAD, so `pull` is unsuitable):

  ```bash
  git submodule update --init --remote <путь подмодуля> <путь подмодуля superpowers>
  ```

  The project will show a change to the submodule revision. Commit it in step 5.

- **A colleague has already updated the submodule**, and the user has pulled the project changes and asked to “update”:
  run `git submodule update --init <пути подмодулей>` to check out the revisions recorded in the project, without `--remote`.
  In this case, use the previous submodule revision shown in the project’s `git diff` or `git pull` output as `OLD`.

If neither the clone’s `HEAD` nor the Superpowers `HEAD` has changed, tell the user there is nothing to update and stop.

## 4. Apply the changes

```bash
git -C <клон> diff --stat $OLD HEAD
git -C <клон> log --oneline $OLD..HEAD
```

Use the changed paths to determine what to do:

| What changed | What to do |
| --- | --- |
| `docs/install.md` | Read it again. If it adds a setup step, apply that step to the existing installation. |
| `skills/<имя>/…` | No action needed. The symlinks point into the clone. |
| New `skills/<имя>` directory | Create a symlink to it as described in [install.md](install.md#2-скиллы). |
| Removed `skills/<имя>` directory | Remove its symlink, which is now broken (`find <каталог скиллов> -xtype l`). Leave unrelated broken symlinks alone. |
| `mcp/objects/` | Rebuild it with `npm --prefix <клон>/mcp/objects ci && npm --prefix <клон>/mcp/objects run build`. |
| `extensions/СервисОбъектов/` | Reload the extension into the database ([install.md, step 3.2](install.md#3-mcp-сервер-onec-objects)) and verify `GET …/hs/objects/types?q=.&limit=5`. Reloading writes to the database, so first ask the user for approval and ask them to close their 1C sessions. |
| BSL LS version in `skills/checking-bsl-code/scripts/bsl-check.mjs` | No action needed. The new version downloads on the first run. |
| `mcp/bsl-platform/` | No action needed for an existing installation. The new server version downloads at startup. If the server is missing from the MCP configuration, follow [install.md, step 4](install.md#4-mcp-сервер-bsl-platform). |
| `docs/workflow.md` | No action needed if the project’s `AGENTS.md` already links to the file. If the link is missing, add it as described in [install.md, step 5](install.md#5-agentsmd-проекта). |

For Superpowers, run `git -C <superpowers> diff --stat $SP_OLD HEAD -- skills`. As in the table above, create a symlink for each new `skills/<имя>` directory and remove the symlink for each deleted directory. See `RELEASE-NOTES.md` in Superpowers for an explanation of the changes.

If the build fails or the extension fails to load, show the user the error before attempting a rollback. To roll back a clone, run `git -C <клон> checkout $OLD`. For a submodule, restore its previous revision in the project.

## 5. Finish up

- For submodules, commit the new submodule revisions in the project according to its rules. If the rules require approval before committing, ask the user.
- Use `git log --oneline $OLD..HEAD` to explain in your own words what changed and what it means for the user. Summarize the changes instead of listing commits, and report which actions you took from the table in step 4.
- If the skills or MCP changed, **start a new agent session**. The harness loads them at startup.
