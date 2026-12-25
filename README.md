# dsh-github-workspace

English | [中文](README.zh.md)

A zero-dependency [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) plugin (`0.4.0-alpha.1+`) that lets you browse, search, or paste any GitHub repository directly from the sidebar workspace header, clone it into a unified local directory, and open it as a DSH workspace.

## Features

- **Native Workspace Header Action**: Integrates into the official `sidebar.workspaces.header.action` slot right beside **Add workspace**, using the official `addWorkspace(path)` flow and native `Modal` / `--dsw-*` tokens (light & dark themes).
- **Zero Plaintext Tokens & Owner-Only RPC**: Reuses your local `gh` CLI authentication (`gh auth login`) for personal/organization/private repositories without storing or reading GitHub tokens. When `gh` is not signed in, public GitHub search and direct HTTPS/SSH URL cloning still work. All client–host calls go through DSH's owner-only Typert RPC (`/github-workspace`)—no unauthenticated HTTP routes are exposed.
- **Unified Local Clone Root**: Clones repositories into `<cloneRoot>/<owner>/<repo>` (defaults to `~/Documents/deepseek-harness/github`, alongside DSH's `default-workspace`, configurable under **Settings → GitHub Workspace**). Existing local clones are detected automatically, badged as **Cloned** / **Workspace**, and opened immediately without re-cloning.
- **Branch Selection, Shallow Clone & Live Progress**: Loads remote branches for the selected repository (including `/tree/<branch>` links), supports `--depth 1` shallow clones, streams real-time `git clone --progress` status with cancellation (cleaning up partial directories), and protects against dirty worktrees or non-git occupied paths.
- **Pull Requests in the Right Sidebar**: Clicking a `github.com/<owner>/<repo>/pull/<n>` link in chat opens DSH Forge's PR detail (overview, checks, diff, reviews) in the right sidebar. Requires `@deepseek-ai/dsh-experimental-forge-bundle` and a signed-in `gh`; without Forge, or with a modifier key or middle click, links keep DSH's own behavior.
- **Agent Tools**:
  - `github_workspace_list`: Lists your GitHub repositories or searches public GitHub repositories, annotated with local clone and DSH workspace status.
  - `github_workspace_open`: Clones a repository into the unified root (if not already present) and registers it as a DSH workspace via `ctx.workspaceRegistry.create()`.

## Installation

Install from npm:

```bash
dsh plugin --profile web add dsh-github-workspace
```

Or install directly from GitHub:

```bash
dsh plugin --profile web add github:songtianlun/dsh-github-workspace
```

Restart DSH Web (or reload plugins) after installing.

## Prerequisites

- `git` installed and available in `PATH`
- Optional (recommended): [GitHub CLI (`gh`)](https://cli.github.com/) signed in via `gh auth login` to list personal, collaborator, and organization repositories

## Settings

Open **Settings → GitHub Workspace** to view local `git` / `gh` status and configure:

- **Unified clone root directory** (default: `~/Documents/deepseek-harness/github`; if your `Documents` folder is synced via iCloud or OneDrive, consider changing it to a non-synced folder such as `~/github`)
- **Clone protocol** (`auto` following `gh` protocol, `https`, or `ssh`)
- **Shallow clone (`--depth 1`) by default**
- **Open pull request links from chat in the right sidebar** (on by default)

Settings are stored atomically in `~/.dsh/github-workspace/settings.json`.

## Development & Testing

```bash
npm test
```

## License

[MIT](LICENSE)
