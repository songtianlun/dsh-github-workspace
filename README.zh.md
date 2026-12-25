# dsh-github-workspace

[English](README.md) | 中文

零运行时依赖的 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness) 插件（适配 `0.4.0-alpha.1+`）：在侧边栏「工作区」区头新增 GitHub 按钮，直接浏览本人/组织仓库、全站搜索 GitHub 或粘贴仓库链接，一键克隆到本地统一根目录并打开为 DSH 工作区。

## 功能特性

- **原生工作区区头入口**：挂载官方 `sidebar.workspaces.header.action` 插槽，紧挨「添加工作区」按钮显示；使用原生 `Modal` 与 `--dsw-*` 主题变量（自适应深浅色），通过官方 `addWorkspace(path)` 流程注册工作区并打开新会话。
- **零明文密钥与仅限 owner 的 RPC**：直接复用本机 `gh` CLI 登录态（`gh auth login`），不读取、不存储任何 GitHub Token；未登录 `gh` 时仍支持公开仓库搜索与 HTTPS/SSH URL 直接克隆。前后端全程使用仅限 `owner` 的 DSH Typert RPC（`/github-workspace`），不暴露任何未鉴权 HTTP 路由。
- **统一克隆目录管理**：仓库自动归类到 `<根目录>/<owner>/<repo>`（默认 `~/Documents/deepseek-harness/github`，与 DSH 默认工作区 `default-workspace` 同级，可在「设置 → GitHub 工作区」中修改）。本地已存在的仓库会自动标出「已克隆」/「已是工作区」，点击即可直接打开。
- **分支选择、浅克隆与实时进度**：选中仓库后自动加载分支列表（也支持解析 `/tree/<branch>` 链接中的分支），可选 `--depth 1` 浅克隆；克隆时展示实时进度并支持随时取消（取消后自动清理未完成目录），切分支前自动检查未提交改动防止覆盖工作区。
- **在右侧栏打开 PR**：点击聊天中的 `github.com/<owner>/<repo>/pull/<n>` 链接，直接在右侧栏打开 DSH Forge 的 PR 详情（概要、检查、diff、评审）。需启用 `@deepseek-ai/dsh-experimental-forge-bundle` 并登录 `gh`；未启用 Forge、按住修饰键或用中键点击时保持 DSH 原有行为。
- **内置 Agent 工具**：
  - `github_workspace_list`：列出当前 `gh` 账号下的仓库或搜索公开 GitHub 仓库，并返回本地克隆与工作区状态。
  - `github_workspace_open`：按 `owner/repo` 或 URL 克隆仓库（支持指定分支与浅克隆），并通过 `ctx.workspaceRegistry.create()` 自动注册为 DSH 工作区。

## 安装

从 npm 安装：

```bash
dsh plugin --profile web add dsh-github-workspace
```

或直接从 GitHub 安装：

```bash
dsh plugin --profile web add github:songtianlun/dsh-github-workspace
```

安装完成后重启 DSH Web（或重载插件）即可生效。

## 环境要求

- 本机已安装 `git` 且在 `PATH` 中可用
- 可选（推荐）：已安装 [GitHub CLI (`gh`)](https://cli.github.com/) 并执行 `gh auth login`，用于列出个人、协作及组织仓库

## 设置项

在 **设置 → GitHub 工作区** 中可查看本机 `git` / `gh` 登录状态，并配置：

- **统一克隆根目录**（默认 `~/Documents/deepseek-harness/github`；如果 macOS/Windows 对 `Documents` 开启了 iCloud/OneDrive 云同步，建议改为 `~/github` 等非同步目录）
- **克隆协议偏好**（自动跟随 `gh` 配置 / `HTTPS` / `SSH`）
- **默认启用浅克隆（`--depth 1`）**
- **在右侧栏打开聊天中的 PR 链接**（默认开启）

配置以原子写入方式保存在 `~/.dsh/github-workspace/settings.json`。

## 开发与测试

```bash
npm test
```

## 开源协议

[MIT](LICENSE)
