window.__ModuleLoader__.load({
  id: 'dsh-github-workspace',
  factory(require) {
    const React = require('react')
    const primitives = require('@deepseek-ai/dsh-client-ui-primitives/client')
    const h = React.createElement
    const { Fragment, useCallback, useEffect, useMemo, useRef, useState } = React
    const { Button, Modal, Tooltip } = primitives

    const NS = 'github-workspace'
    const CHANNEL = '/github-workspace'
    const PANEL_ID = 'github-workspace'

    // Right-sidebar tab type registered by DSH's Forge bundle (see its review-address.ts).
    const FORGE_REVIEW_KIND = 'forge-review'
    const FORGE_REVIEW_PREFIX = 'dsh-resource://forge-review/'

    /** Reduce a github.com pull request link (or its Files/Commits/Checks page) to the PR's own URL, else null. */
    function pullRequestUrl(href) {
      const match = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/([1-9]\d*)(?:\/(?:files|changes|commits|checks))?\/?(?:[?#].*)?$/i.exec(href || '')
      return match ? `https://github.com/${match[1]}/${match[2]}/pull/${match[3]}` : null
    }

    /**
     * Open plain clicks on chat PR links in Forge's review tab. The event is only consumed once the
     * tab has opened, so every other case keeps DSH's own link behavior.
     */
    function createPullRequestClickHandler({ isEnabled, sidebarRight, sidebarRightTabs }) {
      return (event) => {
        if (event.defaultPrevented || event.button !== 0) return
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        const anchor = event.target?.closest?.('a[href]')
        if (!anchor?.closest('[data-chat-flow]')) return
        const url = pullRequestUrl(anchor.href)
        if (!url || !isEnabled() || sidebarRightTabs.get(FORGE_REVIEW_KIND) === undefined) return
        try {
          sidebarRight.openResource(`${FORGE_REVIEW_PREFIX}${encodeURIComponent(url)}`)
        } catch (error) {
          console.warn('[dsh-github-workspace] could not open the pull request in the sidebar', error)
          return
        }
        event.preventDefault()
        event.stopPropagation()
      }
    }

    const zh = {
      locale: 'zh-CN',
      panel: 'GitHub 工作区',
      openPicker: '从 GitHub 添加工作区',
      modalTitle: '从 GitHub 添加工作区',
      modalDesc: '选择你的仓库、搜索 GitHub 或直接粘贴仓库地址，克隆到本地统一目录并打开。',
      close: '关闭',
      cancel: '取消',
      cancelClone: '取消克隆',
      refresh: '刷新',
      refreshing: '刷新中…',
      tabMine: '我的仓库',
      tabSearch: '搜索 GitHub',
      searchPlaceholderMine: '筛选我的仓库，或直接粘贴 GitHub URL / owner/repo…',
      searchPlaceholderGlobal: '输入关键词搜索 GitHub 仓库，或粘贴 URL / owner/repo…',
      ghConnected: 'gh 已登录',
      ghNotSignedIn: 'gh 未登录（可使用 URL 或公开搜索）',
      ghMissing: '未检测到 gh CLI（可使用 URL 或公开搜索）',
      gitMissing: '未检测到本机 git，无法执行克隆',
      cloneRootLabel: '存放目录',
      directTargetBadge: '直达仓库',
      badgePrivate: '私有',
      badgeCloned: '已克隆',
      badgeWorkspace: '已是工作区',
      emptyMine: '没有匹配的个人或组织仓库',
      emptyMineHint: '可以切换到「搜索 GitHub」或直接粘贴任意仓库地址。',
      emptySearchPrompt: '输入关键词搜索 GitHub 公开仓库，或直接粘贴仓库链接',
      emptySearchResult: '没有找到匹配的 GitHub 仓库',
      loadingRepos: '正在加载仓库列表…',
      searchingRepos: '正在搜索 GitHub…',
      notSignedInMineTitle: '尚未登录 GitHub CLI',
      notSignedInMineBody: '在终端运行 gh auth login 即可直接列出个人与私有仓库；现在也可以切换到「搜索 GitHub」或直接粘贴仓库地址。',
      targetPath: '本地目录',
      targetExistsHint: '目录已存在，将直接打开为工作区',
      targetWillCloneHint: '将克隆至此目录并打开为工作区',
      branchLabel: '分支',
      branchDefault: '默认分支',
      branchLoading: '加载分支中…',
      currentBranchPrefix: '当前分支：',
      shallowLabel: '浅克隆（--depth 1，仅拉取最新提交，速度更快）',
      actionOpenWorkspace: '打开工作区',
      actionRegisterOpen: '注册并打开工作区',
      actionCloneOpen: '克隆并打开工作区',
      actionWorking: '处理中…',
      cloningTitle: '正在准备仓库…',
      cancelling: '正在取消…',
      openingWorkspace: '正在打开工作区…',
      kbdHint: '↑↓ 选择 · Enter 打开 · Esc 关闭',
      settingsTitle: 'GitHub 工作区',
      settingsSubtitle: '配置 GitHub 仓库克隆的统一本地根目录与默认克隆行为',
      envCardTitle: '本机环境与 GitHub 登录态',
      envGit: 'Git',
      envGh: 'GitHub CLI (gh)',
      envAccount: '当前账号',
      envProtocol: 'gh 默认协议',
      envInstalled: '已就绪',
      envMissing: '未安装',
      envLoggedOut: '未登录（终端运行 gh auth login 登录）',
      prefsCardTitle: '克隆偏好设置',
      cloneRootField: '统一克隆根目录',
      cloneRootHelp: '仓库将自动归类到 <根目录>/<owner>/<repo>，默认与 DSH 默认工作区同级。支持以 ~ 开头或任意绝对路径（若 macOS/Windows 对 Documents 开启了 iCloud/OneDrive 同步，建议改为 ~/github 等非同步目录）。',
      resolvedPathLabel: '当前实际路径：',
      protocolField: '克隆协议',
      protocolAuto: '自动（跟随 gh 配置，未登录时使用 HTTPS）',
      protocolHttps: 'HTTPS',
      protocolSsh: 'SSH',
      defaultShallowField: '默认启用浅克隆（--depth 1）',
      defaultShallowHelp: '开启后在仓库选择弹窗中默认勾选浅克隆，可显著加快大仓库首次拉取速度。',
      saveSettings: '保存设置',
      savingSettings: '保存中…',
      openPrInSidebarField: '在右侧栏打开聊天中的 PR 链接',
      openPrInSidebarHelp: '需启用 DSH 的 Forge 套件。按住 Ctrl / Cmd 点击或用中键点击仍会打开 GitHub 网页。',
      settingsSaved: '设置已保存',
      toolsCardTitle: '模型工具（Agent Tools）',
      toolsCardDesc: '启用本插件后，对话中的模型可直接调用以下工具来检索并打开 GitHub 工作区：',
      toolListDesc: '列出当前 gh 账号的仓库或搜索 GitHub 公开仓库，并返回本地克隆与工作区状态。',
      toolOpenDesc: '按 owner/repo 或 URL 克隆仓库到统一目录（支持指定分支与浅克隆），并自动注册为 DSH 工作区。',
      errFallback: '操作失败，请稍后重试。',
    }

    const en = {
      locale: 'en-US',
      panel: 'GitHub Workspace',
      openPicker: 'Add workspace from GitHub',
      modalTitle: 'Open GitHub repository as workspace',
      modalDesc: 'Browse your repositories, search GitHub, or paste a URL to clone into your unified root and open.',
      close: 'Close',
      cancel: 'Cancel',
      cancelClone: 'Cancel clone',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      tabMine: 'My repos',
      tabSearch: 'Search GitHub',
      searchPlaceholderMine: 'Filter your repos, or paste a GitHub URL / owner/repo…',
      searchPlaceholderGlobal: 'Search GitHub repositories, or paste a URL / owner/repo…',
      ghConnected: 'gh signed in',
      ghNotSignedIn: 'gh not signed in (URL & public search available)',
      ghMissing: 'gh CLI not found (URL & public search available)',
      gitMissing: 'Local git was not found; cloning is unavailable',
      cloneRootLabel: 'Clone root',
      directTargetBadge: 'Direct repo',
      badgePrivate: 'Private',
      badgeCloned: 'Cloned',
      badgeWorkspace: 'Workspace',
      emptyMine: 'No matching repositories',
      emptyMineHint: 'Switch to "Search GitHub" or paste any GitHub repository URL.',
      emptySearchPrompt: 'Type keywords to search GitHub, or paste a repository URL',
      emptySearchResult: 'No matching GitHub repositories found',
      loadingRepos: 'Loading repositories…',
      searchingRepos: 'Searching GitHub…',
      notSignedInMineTitle: 'GitHub CLI is not signed in',
      notSignedInMineBody: 'Run `gh auth login` in your terminal to browse personal and private repositories, or switch to Search / paste a repository URL.',
      targetPath: 'Local path',
      targetExistsHint: 'Already cloned locally — will open directly as a workspace',
      targetWillCloneHint: 'Will clone here and open as a workspace',
      branchLabel: 'Branch',
      branchDefault: 'Default branch',
      branchLoading: 'Loading branches…',
      currentBranchPrefix: 'Current: ',
      shallowLabel: 'Shallow clone (--depth 1, faster initial fetch)',
      actionOpenWorkspace: 'Open workspace',
      actionRegisterOpen: 'Register & open workspace',
      actionCloneOpen: 'Clone & open workspace',
      actionWorking: 'Working…',
      cloningTitle: 'Preparing repository…',
      cancelling: 'Cancelling…',
      openingWorkspace: 'Opening workspace…',
      kbdHint: '↑↓ navigate · Enter open · Esc close',
      settingsTitle: 'GitHub Workspace',
      settingsSubtitle: 'Configure the unified local clone directory and default clone options',
      envCardTitle: 'Local environment & GitHub authentication',
      envGit: 'Git',
      envGh: 'GitHub CLI (gh)',
      envAccount: 'Account',
      envProtocol: 'gh protocol',
      envInstalled: 'Ready',
      envMissing: 'Not found',
      envLoggedOut: 'Not signed in (run `gh auth login`)',
      prefsCardTitle: 'Clone preferences',
      cloneRootField: 'Unified clone root directory',
      cloneRootHelp: 'Repositories are stored at <root>/<owner>/<repo>, alongside the DSH default workspace. Supports ~ or any absolute path (if Documents is synced via iCloud/OneDrive, consider a non-synced path like ~/github).',
      resolvedPathLabel: 'Resolved path: ',
      protocolField: 'Clone protocol',
      protocolAuto: 'Auto (follow gh protocol; HTTPS if signed out)',
      protocolHttps: 'HTTPS',
      protocolSsh: 'SSH',
      defaultShallowField: 'Shallow clone (--depth 1) by default',
      defaultShallowHelp: 'Pre-checks shallow clone in the repository picker for faster first-time clones.',
      saveSettings: 'Save settings',
      savingSettings: 'Saving…',
      openPrInSidebarField: 'Open pull request links from chat in the right sidebar',
      openPrInSidebarHelp: 'Requires the DSH Forge bundle. Ctrl / Cmd-click or middle-click still opens the GitHub page.',
      settingsSaved: 'Settings saved',
      toolsCardTitle: 'Agent tools',
      toolsCardDesc: 'Models in conversations can call these tools to discover and register GitHub workspaces:',
      toolListDesc: 'List signed-in or public GitHub repositories with local clone and workspace status.',
      toolOpenDesc: 'Clone a GitHub repository (with optional branch & shallow clone) and register it as a DSH workspace.',
      errFallback: 'Operation failed. Please try again.',
    }

    const styles = `
.dgw-modal { width: min(640px, calc(100vw - 32px)); max-width: 640px; }
.dgw-modalBody { display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.dgw-statusBar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dgw-statusLeft { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.dgw-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--dsw-alias-state-success-primary); }
.dgw-dotWarn { background: var(--dsw-alias-state-warn-primary); }
.dgw-dotErr { background: var(--dsw-alias-state-error-primary); }
.dgw-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; }
.dgw-controls { display: flex; align-items: center; gap: 8px; }
.dgw-inputWrap { position: relative; flex: 1 1 auto; min-width: 0; }
.dgw-input { width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; box-sizing: border-box; outline: none; transition: border-color .15s; }
.dgw-input:focus { border-color: var(--dsw-alias-brand-primary); }
.dgw-input:disabled { opacity: .6; }
.dgw-seg { display: inline-flex; flex: none; padding: 2px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-2); gap: 2px; }
.dgw-segBtn { height: 30px; padding: 0 10px; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.dgw-segBtn[aria-pressed='true'] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
.dgw-segBtn:disabled { opacity: .5; cursor: default; }
.dgw-iconBtn { height: 34px; min-width: 34px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex: none; }
.dgw-iconBtn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dgw-iconBtn:disabled { opacity: .5; cursor: default; }
.dgw-list { display: flex; flex-direction: column; gap: 4px; max-height: 264px; min-height: 160px; overflow-y: auto; padding: 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }
.dgw-item { display: flex; flex-direction: column; gap: 3px; width: 100%; padding: 9px 11px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); text-align: left; font: inherit; cursor: pointer; box-sizing: border-box; transition: background .12s, border-color .12s; }
.dgw-item:hover { background: var(--dsw-alias-bg-layer-1); }
.dgw-item[aria-selected='true'] { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-brand-primary); }
.dgw-itemTop { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.dgw-itemNameWrap { display: inline-flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; }
.dgw-itemOwner { color: var(--dsw-alias-label-secondary); font-size: 13px; white-space: nowrap; }
.dgw-itemRepo { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dgw-tags { display: inline-flex; align-items: center; gap: 4px; flex: none; }
.dgw-tag { display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: 999px; font-size: 11px; line-height: 16px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); white-space: nowrap; }
.dgw-tagCloned { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
.dgw-tagWorkspace { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.dgw-tagDirect { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); color: #fff; }
.dgw-itemDesc { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dgw-itemMeta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.dgw-empty { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 28px 16px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.dgw-emptySub { font-size: 12px; max-width: 420px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.dgw-options { display: flex; flex-direction: column; gap: 10px; padding: 11px 13px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.dgw-optRow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.dgw-optPath { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 240px; }
.dgw-optPathLabel { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dgw-optPathVal { font-size: 12px; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dgw-optHintOk { font-size: 11px; color: var(--dsw-alias-state-success-primary); }
.dgw-branchWrap { display: inline-flex; align-items: center; gap: 6px; flex: none; }
.dgw-branchLabel { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dgw-select { height: 30px; max-width: 190px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; }
.dgw-select:focus { border-color: var(--dsw-alias-brand-primary); }
.dgw-checkRow { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dsw-alias-label-secondary); cursor: pointer; user-select: none; }
.dgw-checkRow input { margin: 0; accent-color: var(--dsw-alias-brand-primary); }
.dgw-progressBox { display: flex; flex-direction: column; gap: 6px; padding: 11px 13px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.dgw-progressHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dgw-progressTrack { height: 6px; width: 100%; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.dgw-progressFill { height: 100%; border-radius: 999px; background: var(--dsw-alias-brand-primary); transition: width .2s ease; }
.dgw-progressMsg { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dgw-alert { padding: 9px 12px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; word-break: break-word; }
.dgw-footerBar { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; }
.dgw-kbdHint { font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.dgw-footerBtns { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; }
.dgw-spinner { display: inline-block; width: 14px; height: 14px; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: dgw-spin .8s linear infinite; flex: none; }
@keyframes dgw-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .dgw-spinner { animation: none; } }

/* Settings section */
.dgw-settings { display: flex; flex-direction: column; gap: 18px; padding-bottom: 16px; color: var(--dsw-alias-label-primary); }
.dgw-sHead { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.dgw-sTitle { margin: 0; font-size: 18px; line-height: 26px; font-weight: 500; }
.dgw-sSub { margin: 3px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.dgw-sCard { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.dgw-sCardTitle { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
.dgw-sGrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
.dgw-sStat { padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base); }
.dgw-sStatLabel { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dgw-sStatVal { margin-top: 3px; font-size: 13px; font-weight: 500; display: flex; align-items: center; gap: 6px; overflow-wrap: anywhere; }
.dgw-sField { display: flex; flex-direction: column; gap: 5px; }
.dgw-sLabel { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dgw-sHelp { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dgw-sRow { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dgw-sSaved { font-size: 12px; color: var(--dsw-alias-state-success-primary); }
.dgw-sToolItem { padding: 9px 11px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base); }
.dgw-sToolName { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dgw-sToolDesc { margin-top: 2px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
`

    function GitHubIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
        focusable: false,
      },
        h('path', {
          fillRule: 'evenodd',
          clipRule: 'evenodd',
          d: 'M12 2C6.475 2 2 6.588 2 12.253c0 4.53 2.862 8.374 6.837 9.73.5.095.688-.222.688-.494 0-.244-.013-1.053-.013-1.91-2.512.473-3.162-.627-3.362-1.204-.113-.295-.6-1.204-1.025-1.446-.35-.193-.85-.667-.013-.68.788-.013 1.35.744 1.538 1.051.9 1.55 2.337 1.115 2.912.846.088-.666.35-1.115.638-1.371-2.225-.256-4.55-1.14-4.55-5.062 0-1.115.387-2.038 1.025-2.756-.1-.256-.45-1.307.1-2.717 0 0 .837-.269 2.75 1.051A9.35 9.35 0 0 1 12 6.953c.85 0 1.7.115 2.5.346 1.912-1.333 2.75-1.051 2.75-1.051.55 1.41.2 2.46.1 2.717.637.718 1.025 1.628 1.025 2.756 0 3.934-2.338 4.806-4.563 5.062.363.32.675.936.675 1.897 0 1.371-.012 2.473-.012 2.819 0 .27.187.59.687.487C19.138 20.627 22 16.77 22 12.253 22 6.588 17.525 2 12 2Z',
          fill: 'currentColor',
        }),
      )
    }

    function looksLikeDirectRepo(text) {
      const s = String(text || '').trim()
      if (!s || /\s/.test(s)) return false
      if (/^(https?|ssh):\/\/.+/i.test(s)) return true
      if (/^git@[A-Za-z0-9.-]+:[^/\s]+\/[^/\s]+/.test(s)) return true
      if (/^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?\/[A-Za-z0-9._-]+$/.test(s)) return true
      return false
    }

    function formatRelativeTime(iso, locale) {
      if (!iso) return ''
      const ts = Date.parse(iso)
      if (!Number.isFinite(ts)) return ''
      const diffSec = Math.round((ts - Date.now()) / 1000)
      const abs = Math.abs(diffSec)
      try {
        const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
        if (abs < 60) return rtf.format(diffSec, 'second')
        if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute')
        if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour')
        if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), 'day')
        if (abs < 86400 * 365) return rtf.format(Math.round(diffSec / (86400 * 30)), 'month')
        return rtf.format(Math.round(diffSec / (86400 * 365)), 'year')
      } catch {
        return iso.slice(0, 10)
      }
    }

    function formatStars(count) {
      const n = Number(count) || 0
      if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
      return String(n)
    }

    function GitHubWorkspaceModal({ open, onClose, addWorkspace, rpcCall, t }) {
      const [status, setStatus] = useState(null)
      const [tab, setTab] = useState('mine')
      const [query, setQuery] = useState('')
      const [myRepos, setMyRepos] = useState([])
      const [searchRepos, setSearchRepos] = useState([])
      const [directTarget, setDirectTarget] = useState(null)
      const [loadingMine, setLoadingMine] = useState(false)
      const [loadingSearch, setLoadingSearch] = useState(false)
      const [mineError, setMineError] = useState(null)
      const [searchError, setSearchError] = useState(null)

      const [selectedKey, setSelectedKey] = useState(null)
      const [branches, setBranches] = useState([])
      const [loadingBranches, setLoadingBranches] = useState(false)
      const [selectedBranch, setSelectedBranch] = useState('')
      const [shallow, setShallow] = useState(false)

      const [cloneJob, setCloneJob] = useState(null)
      const [cancelling, setCancelling] = useState(false)
      const [openingWs, setOpeningWs] = useState(false)
      const [actionError, setActionError] = useState(null)

      const pollTimerRef = useRef(null)
      const myReposLoadedRef = useRef(false)
      const listRef = useRef(null)

      const clearPoll = useCallback(() => {
        if (pollTimerRef.current) {
          clearTimeout(pollTimerRef.current)
          pollTimerRef.current = null
        }
      }, [])

      const isCloning = cloneJob?.status === 'running' || openingWs

      const loadMine = useCallback(async (force = false) => {
        if (myReposLoadedRef.current && !force) return
        setLoadingMine(true)
        setMineError(null)
        const res = await rpcCall('listRepos', { limit: 100 })
        setLoadingMine(false)
        if (res.ok) {
          myReposLoadedRef.current = true
          setMyRepos(res.value.repos || [])
        } else {
          setMineError(res.error?.code || 'error')
        }
      }, [rpcCall])

      // Load environment status & initial repos on modal open
      useEffect(() => {
        if (!open) {
          clearPoll()
          return
        }
        let alive = true
        setActionError(null)
        setCloneJob(null)
        setCancelling(false)
        setOpeningWs(false)

        ;(async () => {
          const stRes = await rpcCall('getStatus', {})
          if (!alive) return
          if (stRes.ok) {
            setStatus(stRes.value)
            setShallow(Boolean(stRes.value.settings?.defaultShallow))
            if (stRes.value.gh?.loggedIn) {
              setTab('mine')
              void loadMine(true)
            } else {
              setTab('search')
            }
          } else {
            void loadMine(false)
          }
        })()

        return () => {
          alive = false
          clearPoll()
        }
      }, [open, rpcCall, loadMine, clearPoll])

      // Detect direct URL / owner/repo shorthand
      useEffect(() => {
        if (!open) return
        const trimmed = query.trim()
        if (!looksLikeDirectRepo(trimmed)) {
          setDirectTarget(null)
          return
        }
        let alive = true
        const timer = setTimeout(async () => {
          const res = await rpcCall('resolveTarget', { repo: trimmed })
          if (!alive) return
          if (res.ok) {
            setDirectTarget({
              ...res.value,
              isDirect: true,
              key: `direct:${res.value.fullName}`,
              description: res.value.htmlUrl,
              defaultBranch: res.value.branchFromUrl || '',
            })
          } else {
            setDirectTarget(null)
          }
        }, 220)
        return () => {
          alive = false
          clearTimeout(timer)
        }
      }, [open, query, rpcCall])

      // Global GitHub search when in search tab
      useEffect(() => {
        if (!open || tab !== 'search') return
        const trimmed = query.trim()
        if (!trimmed) {
          setSearchRepos([])
          setSearchError(null)
          return
        }
        // If user pasted a full URL, directTarget already handles it; also search by owner/repo if desired
        let alive = true
        const timer = setTimeout(async () => {
          setLoadingSearch(true)
          setSearchError(null)
          const searchQ = /^https?:\/\/[^/]+\/([^/]+\/[^/]+)/i.exec(trimmed)?.[1]?.replace(/\.git$/i, '') || trimmed
          const res = await rpcCall('searchRepos', { query: searchQ, limit: 25 })
          if (!alive) return
          setLoadingSearch(false)
          if (res.ok) {
            setSearchRepos(res.value.repos || [])
          } else {
            setSearchError(res.error?.message || t('errFallback'))
          }
        }, 350)
        return () => {
          alive = false
          clearTimeout(timer)
        }
      }, [open, tab, query, rpcCall, t])

      const visibleItems = useMemo(() => {
        const items = []
        if (directTarget) {
          items.push(directTarget)
        }
        const source = tab === 'mine' ? myRepos : searchRepos
        const q = query.trim().toLowerCase()
        const filtered = tab === 'mine' && q
          ? source.filter(r =>
            r.fullName.toLowerCase().includes(q)
            || (r.description || '').toLowerCase().includes(q)
            || (r.language || '').toLowerCase().includes(q),
          )
          : source

        const seenFull = new Set(directTarget ? [directTarget.fullName.toLowerCase()] : [])
        for (const r of filtered) {
          if (seenFull.has(r.fullName.toLowerCase())) continue
          seenFull.add(r.fullName.toLowerCase())
          items.push({ ...r, key: r.fullName })
        }
        return items
      }, [directTarget, tab, myRepos, searchRepos, query])

      // Keep a valid selection whenever visible list changes
      useEffect(() => {
        if (visibleItems.length === 0) {
          setSelectedKey(null)
          return
        }
        if (!selectedKey || !visibleItems.some(item => item.key === selectedKey)) {
          setSelectedKey(visibleItems[0].key)
        }
      }, [visibleItems, selectedKey])

      const selectedItem = useMemo(
        () => visibleItems.find(item => item.key === selectedKey) || null,
        [visibleItems, selectedKey],
      )

      // Fetch branches for selected item
      useEffect(() => {
        if (!open || !selectedItem) {
          setBranches([])
          setSelectedBranch('')
          return
        }
        let alive = true
        const initialBranch = selectedItem.branchFromUrl || selectedItem.currentBranch || selectedItem.defaultBranch || ''
        setSelectedBranch(initialBranch)
        setBranches(initialBranch ? [initialBranch] : [])
        setLoadingBranches(true)

        const timer = setTimeout(async () => {
          const repoArg = selectedItem.isDirect ? query.trim() : selectedItem.fullName
          const res = await rpcCall('listBranches', { repo: repoArg })
          if (!alive) return
          setLoadingBranches(false)
          if (res.ok && res.value) {
            const list = Array.isArray(res.value.branches) ? res.value.branches : []
            setBranches(list)
            setSelectedBranch(prev => {
              if (prev && list.includes(prev)) return prev
              return res.value.branchFromUrl || selectedItem.currentBranch || res.value.defaultBranch || list[0] || ''
            })
          }
        }, 180)

        return () => {
          alive = false
          clearTimeout(timer)
        }
      }, [open, selectedItem?.fullName, selectedItem?.isDirect, rpcCall])

      const handleSafeClose = useCallback(() => {
        if (isCloning) return
        clearPoll()
        onClose()
      }, [isCloning, clearPoll, onClose])

      const handleCancelClone = useCallback(async () => {
        if (!cloneJob?.jobId || cancelling) return
        setCancelling(true)
        clearPoll()
        await rpcCall('cancelCloneJob', { jobId: cloneJob.jobId })
        setCancelling(false)
        setCloneJob(null)
      }, [cloneJob, cancelling, clearPoll, rpcCall])

      const finalizeOpenWorkspace = useCallback(async (localPath) => {
        setOpeningWs(true)
        try {
          const ok = await addWorkspace(localPath)
          setOpeningWs(false)
          if (ok) {
            setCloneJob(null)
            onClose()
          } else {
            setActionError(t('errFallback'))
          }
        } catch (err) {
          setOpeningWs(false)
          setActionError(err instanceof Error ? err.message : t('errFallback'))
        }
      }, [addWorkspace, onClose, t])

      const handleSubmit = useCallback(async () => {
        if (!selectedItem || isCloning) return
        setActionError(null)

        const repoInput = selectedItem.isDirect ? query.trim() : selectedItem.fullName
        const branchArg = selectedBranch && selectedBranch !== selectedItem.currentBranch
          ? selectedBranch
          : (selectedItem.isGitRepo ? undefined : (selectedBranch || undefined))

        // Fast path: already cloned locally and no branch switch needed
        if (selectedItem.isGitRepo && !branchArg && selectedItem.localPath) {
          await finalizeOpenWorkspace(selectedItem.localPath)
          return
        }

        const startRes = await rpcCall('startClone', {
          repo: repoInput,
          branch: branchArg,
          shallow: selectedItem.isGitRepo ? undefined : shallow,
        })
        if (!startRes.ok) {
          setActionError(startRes.error?.message || t('errFallback'))
          return
        }

        const job = startRes.value
        setCloneJob(job)

        if (job.status === 'done') {
          await finalizeOpenWorkspace(job.localPath)
          return
        }
        if (job.status === 'error') {
          setActionError(job.error?.message || t('errFallback'))
          return
        }

        const poll = async () => {
          const pollRes = await rpcCall('getCloneJob', { jobId: job.jobId })
          if (!pollRes.ok) {
            setCloneJob(null)
            setActionError(pollRes.error?.message || t('errFallback'))
            return
          }
          const latest = pollRes.value
          setCloneJob(latest)
          if (latest.status === 'running') {
            pollTimerRef.current = setTimeout(poll, 300)
          } else if (latest.status === 'done') {
            await finalizeOpenWorkspace(latest.localPath)
          } else if (latest.status === 'cancelled') {
            setCloneJob(null)
          } else {
            setActionError(latest.error?.message || t('errFallback'))
          }
        }

        pollTimerRef.current = setTimeout(poll, 250)
      }, [selectedItem, isCloning, query, selectedBranch, shallow, rpcCall, finalizeOpenWorkspace, t])

      const handleKeyDown = useCallback((e) => {
        if (isCloning) return
        if (e.key === 'ArrowDown' && visibleItems.length > 0) {
          e.preventDefault()
          const idx = visibleItems.findIndex(item => item.key === selectedKey)
          const next = visibleItems[(idx + 1) % visibleItems.length]
          setSelectedKey(next.key)
        } else if (e.key === 'ArrowUp' && visibleItems.length > 0) {
          e.preventDefault()
          const idx = visibleItems.findIndex(item => item.key === selectedKey)
          const prev = visibleItems[(idx - 1 + visibleItems.length) % visibleItems.length]
          setSelectedKey(prev.key)
        } else if (e.key === 'Enter' && selectedItem && e.target?.tagName !== 'SELECT' && e.target?.tagName !== 'BUTTON') {
          e.preventDefault()
          void handleSubmit()
        }
      }, [isCloning, visibleItems, selectedKey, selectedItem, handleSubmit])

      if (!open) return null

      const gitAvailable = status ? status.git?.available !== false : true
      const ghLoggedIn = Boolean(status?.gh?.loggedIn)
      const ghAvailable = Boolean(status?.gh?.available)
      const locale = t('locale')

      let ctaLabel = t('actionCloneOpen')
      if (openingWs) ctaLabel = t('openingWorkspace')
      else if (isCloning) ctaLabel = t('actionWorking')
      else if (selectedItem?.workspaceId) ctaLabel = t('actionOpenWorkspace')
      else if (selectedItem?.isGitRepo) ctaLabel = t('actionRegisterOpen')

      const renderListBody = () => {
        if (tab === 'mine' && loadingMine && visibleItems.length === 0) {
          return h('div', { className: 'dgw-empty' },
            h('span', { className: 'dgw-spinner' }),
            h('span', null, t('loadingRepos')),
          )
        }
        if (tab === 'search' && loadingSearch && visibleItems.length === 0) {
          return h('div', { className: 'dgw-empty' },
            h('span', { className: 'dgw-spinner' }),
            h('span', null, t('searchingRepos')),
          )
        }
        if (tab === 'mine' && mineError === 'github-workspace/gh-not-authenticated' && visibleItems.length === 0) {
          return h('div', { className: 'dgw-empty' },
            h('strong', null, t('notSignedInMineTitle')),
            h('span', { className: 'dgw-emptySub' }, t('notSignedInMineBody')),
          )
        }
        if (tab === 'search' && searchError && visibleItems.length === 0) {
          return h('div', { className: 'dgw-empty' },
            h('span', { style: { color: 'var(--dsw-alias-state-error-primary)' } }, searchError),
          )
        }
        if (visibleItems.length === 0) {
          if (tab === 'search' && !query.trim()) {
            return h('div', { className: 'dgw-empty' },
              h('span', null, t('emptySearchPrompt')),
            )
          }
          return h('div', { className: 'dgw-empty' },
            h('span', null, tab === 'mine' ? t('emptyMine') : t('emptySearchResult')),
            tab === 'mine' ? h('span', { className: 'dgw-emptySub' }, t('emptyMineHint')) : null,
          )
        }

        return visibleItems.map(item => {
          const isSelected = item.key === selectedKey
          return h('button', {
            key: item.key,
            type: 'button',
            className: 'dgw-item',
            role: 'option',
            'aria-selected': isSelected ? 'true' : 'false',
            disabled: isCloning,
            onClick: () => setSelectedKey(item.key),
            onDoubleClick: () => {
              setSelectedKey(item.key)
              if (!isCloning) void handleSubmit()
            },
          },
            h('div', { className: 'dgw-itemTop' },
              h('div', { className: 'dgw-itemNameWrap' },
                h('span', { className: 'dgw-itemOwner' }, `${item.owner} /`),
                h('span', { className: 'dgw-itemRepo' }, item.repo),
              ),
              h('div', { className: 'dgw-tags' },
                item.isDirect ? h('span', { className: 'dgw-tag dgw-tagDirect' }, t('directTargetBadge')) : null,
                item.private ? h('span', { className: 'dgw-tag' }, t('badgePrivate')) : null,
                item.workspaceId
                  ? h('span', { className: 'dgw-tag dgw-tagWorkspace' }, t('badgeWorkspace'))
                  : (item.isGitRepo ? h('span', { className: 'dgw-tag dgw-tagCloned' }, t('badgeCloned')) : null),
              ),
            ),
            item.description ? h('div', { className: 'dgw-itemDesc' }, item.description) : null,
            !item.isDirect ? h('div', { className: 'dgw-itemMeta' },
              item.language ? h('span', null, item.language) : null,
              item.stars > 0 ? h('span', null, `★ ${formatStars(item.stars)}`) : null,
              item.pushedAt ? h('span', null, formatRelativeTime(item.pushedAt, locale)) : null,
              item.currentBranch ? h('span', { className: 'dgw-mono' }, `${t('currentBranchPrefix')}${item.currentBranch}`) : null,
            ) : null,
          )
        })
      }

      const footer = h('div', { className: 'dgw-footerBar' },
        h('span', { className: 'dgw-kbdHint' }, isCloning ? '' : t('kbdHint')),
        h('div', { className: 'dgw-footerBtns' },
          cloneJob?.status === 'running'
            ? h(Button, { variant: 'outline', disabled: cancelling, onClick: handleCancelClone },
              cancelling ? t('cancelling') : t('cancelClone'),
            )
            : h(Button, { variant: 'outline', disabled: isCloning, onClick: handleSafeClose }, t('cancel')),
          h(Button, {
            variant: 'primary',
            disabled: !selectedItem || isCloning || !gitAvailable,
            onClick: () => { void handleSubmit() },
          }, ctaLabel),
        ),
      )

      return h(Modal, {
        open,
        onClose: handleSafeClose,
        closeLabel: t('close'),
        title: t('modalTitle'),
        description: t('modalDesc'),
        className: 'dgw-modal',
        footer,
      },
        h('div', { className: 'dgw-modalBody', onKeyDown: handleKeyDown },
          // Status bar
          h('div', { className: 'dgw-statusBar' },
            h('div', { className: 'dgw-statusLeft' },
              h('span', {
                className: !gitAvailable ? 'dgw-dot dgw-dotErr' : (ghLoggedIn ? 'dgw-dot' : 'dgw-dot dgw-dotWarn'),
              }),
              h('span', null,
                !gitAvailable
                  ? t('gitMissing')
                  : (ghLoggedIn
                    ? `${t('ghConnected')}: @${status.gh.account} (${status.gh.protocol})`
                    : (ghAvailable ? t('ghNotSignedIn') : t('ghMissing'))),
              ),
            ),
            status?.settings?.cloneRoot
              ? h('span', { className: 'dgw-mono', title: status.settings.resolvedCloneRoot },
                `${t('cloneRootLabel')}: ${status.settings.cloneRoot}`,
              )
              : null,
          ),

          // Search + Mode toggle + Refresh
          h('div', { className: 'dgw-controls' },
            h('div', { className: 'dgw-inputWrap' },
              h('input', {
                type: 'text',
                className: 'dgw-input',
                'data-modal-autofocus': '',
                value: query,
                disabled: isCloning,
                placeholder: tab === 'mine' ? t('searchPlaceholderMine') : t('searchPlaceholderGlobal'),
                onChange: (e) => setQuery(e.target.value),
              }),
            ),
            h('div', { className: 'dgw-seg', role: 'group' },
              h('button', {
                type: 'button',
                className: 'dgw-segBtn',
                'aria-pressed': tab === 'mine' ? 'true' : 'false',
                disabled: isCloning,
                onClick: () => {
                  setTab('mine')
                  void loadMine(false)
                },
              }, t('tabMine')),
              h('button', {
                type: 'button',
                className: 'dgw-segBtn',
                'aria-pressed': tab === 'search' ? 'true' : 'false',
                disabled: isCloning,
                onClick: () => setTab('search'),
              }, t('tabSearch')),
            ),
            tab === 'mine' ? h('button', {
              type: 'button',
              className: 'dgw-iconBtn',
              disabled: isCloning || loadingMine,
              title: t('refresh'),
              'aria-label': t('refresh'),
              onClick: () => { void loadMine(true) },
            }, loadingMine ? h('span', { className: 'dgw-spinner' }) : '↻') : null,
          ),

          // Repository list
          h('div', {
            ref: listRef,
            className: 'dgw-list',
            role: 'listbox',
            'aria-label': t('modalTitle'),
          }, renderListBody()),

          // Selected repo target & options
          selectedItem ? h('div', { className: 'dgw-options' },
            h('div', { className: 'dgw-optRow' },
              h('div', { className: 'dgw-optPath' },
                h('span', { className: 'dgw-optPathLabel' }, t('targetPath')),
                h('span', { className: 'dgw-optPathVal dgw-mono', title: selectedItem.localPath || '' },
                  selectedItem.localPath || '—',
                ),
                h('span', { className: selectedItem.isGitRepo ? 'dgw-optHintOk' : 'dgw-optPathLabel' },
                  selectedItem.isGitRepo ? t('targetExistsHint') : t('targetWillCloneHint'),
                ),
              ),
              h('div', { className: 'dgw-branchWrap' },
                h('span', { className: 'dgw-branchLabel' }, t('branchLabel')),
                loadingBranches
                  ? h('span', { className: 'dgw-spinner', title: t('branchLoading') })
                  : null,
                h('select', {
                  className: 'dgw-select',
                  value: selectedBranch,
                  disabled: isCloning,
                  'aria-label': t('branchLabel'),
                  onChange: (e) => setSelectedBranch(e.target.value),
                },
                  branches.length === 0
                    ? h('option', { value: selectedBranch }, selectedBranch || t('branchDefault'))
                    : branches.map(b => h('option', { key: b, value: b }, b)),
                ),
              ),
            ),
            !selectedItem.isGitRepo ? h('label', { className: 'dgw-checkRow' },
              h('input', {
                type: 'checkbox',
                checked: shallow,
                disabled: isCloning,
                onChange: (e) => setShallow(e.target.checked),
              }),
              h('span', null, t('shallowLabel')),
            ) : null,
          ) : null,

          // Live clone progress
          cloneJob && (cloneJob.status === 'running' || openingWs) ? h('div', { className: 'dgw-progressBox', role: 'status' },
            h('div', { className: 'dgw-progressHead' },
              h('span', null, openingWs ? t('openingWorkspace') : (cloneJob.phase || t('cloningTitle'))),
              h('span', { className: 'dgw-mono' }, `${Math.round(cloneJob.percent || 0)}%`),
            ),
            h('div', { className: 'dgw-progressTrack' },
              h('div', {
                className: 'dgw-progressFill',
                style: { width: `${Math.max(4, Math.min(100, cloneJob.percent || 5))}%` },
              }),
            ),
            cloneJob.message ? h('div', { className: 'dgw-progressMsg dgw-mono' }, cloneJob.message) : null,
          ) : null,

          // Action error
          actionError ? h('div', { className: 'dgw-alert', role: 'alert' }, actionError) : null,
        ),
      )
    }

    function HeaderAction({ busy, addWorkspace, rpcCall, t }) {
      const [open, setOpen] = useState(false)
      const label = t('openPicker')
      return h(Fragment, null,
        h(Tooltip, { label, side: 'bottom', delayMs: 500, portal: true },
          h(Button, {
            'aria-label': label,
            disabled: busy,
            onClick: () => setOpen(true),
          }, h(GitHubIcon, { size: 16 })),
        ),
        open ? h(GitHubWorkspaceModal, {
          open,
          onClose: () => setOpen(false),
          addWorkspace,
          rpcCall,
          t,
        }) : null,
      )
    }

    function SettingsSection({ rpcCall, t }) {
      const [status, setStatus] = useState(null)
      const [loading, setLoading] = useState(true)
      const [cloneRoot, setCloneRoot] = useState('~/Documents/deepseek-harness/github')
      const [protocol, setProtocol] = useState('auto')
      const [defaultShallow, setDefaultShallow] = useState(false)
      const [openPrInSidebar, setOpenPrInSidebar] = useState(true)
      const [saving, setSaving] = useState(false)
      const [saved, setSaved] = useState(false)
      const [error, setError] = useState(null)

      const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        const res = await rpcCall('getStatus', {})
        setLoading(false)
        if (res.ok) {
          setStatus(res.value)
          setCloneRoot(res.value.settings?.cloneRoot || '~/Documents/deepseek-harness/github')
          setProtocol(res.value.settings?.protocol || 'auto')
          setDefaultShallow(Boolean(res.value.settings?.defaultShallow))
          setOpenPrInSidebar(res.value.settings?.openPrInSidebar !== false)
        } else {
          setError(res.error?.message || t('errFallback'))
        }
      }, [rpcCall, t])

      useEffect(() => {
        void load()
      }, [load])

      const handleSave = useCallback(async (e) => {
        e.preventDefault()
        setSaving(true)
        setSaved(false)
        setError(null)
        const res = await rpcCall('updateSettings', {
          cloneRoot: cloneRoot.trim(),
          protocol,
          defaultShallow,
          openPrInSidebar,
        })
        setSaving(false)
        if (res.ok) {
          setSaved(true)
          setStatus(prev => prev ? { ...prev, settings: res.value } : prev)
          setCloneRoot(res.value.cloneRoot)
        } else {
          setError(res.error?.message || t('errFallback'))
        }
      }, [rpcCall, cloneRoot, protocol, defaultShallow, openPrInSidebar, t])

      return h('section', { className: 'dgw-settings', 'aria-label': t('settingsTitle') },
        h('header', { className: 'dgw-sHead' },
          h('div', null,
            h('h2', { className: 'dgw-sTitle' }, t('settingsTitle')),
            h('p', { className: 'dgw-sSub' }, t('settingsSubtitle')),
          ),
          h(Button, { variant: 'outline', size: 'sm', disabled: loading, onClick: () => { void load() } },
            loading ? t('refreshing') : t('refresh'),
          ),
        ),

        // Environment status card
        h('div', { className: 'dgw-sCard' },
          h('h3', { className: 'dgw-sCardTitle' }, t('envCardTitle')),
          h('div', { className: 'dgw-sGrid' },
            h('div', { className: 'dgw-sStat' },
              h('div', { className: 'dgw-sStatLabel' }, t('envGit')),
              h('div', { className: 'dgw-sStatVal' },
                h('span', { className: status?.git?.available ? 'dgw-dot' : 'dgw-dot dgw-dotErr' }),
                h('span', null, status?.git?.available ? (status.git.version || t('envInstalled')) : t('envMissing')),
              ),
            ),
            h('div', { className: 'dgw-sStat' },
              h('div', { className: 'dgw-sStatLabel' }, t('envGh')),
              h('div', { className: 'dgw-sStatVal' },
                h('span', { className: status?.gh?.available ? 'dgw-dot' : 'dgw-dot dgw-dotWarn' }),
                h('span', null, status?.gh?.available ? (status.gh.version || t('envInstalled')) : t('envMissing')),
              ),
            ),
            h('div', { className: 'dgw-sStat' },
              h('div', { className: 'dgw-sStatLabel' }, t('envAccount')),
              h('div', { className: 'dgw-sStatVal' },
                h('span', { className: status?.gh?.loggedIn ? 'dgw-dot' : 'dgw-dot dgw-dotWarn' }),
                h('span', null, status?.gh?.loggedIn ? `@${status.gh.account}` : t('envLoggedOut')),
              ),
            ),
            h('div', { className: 'dgw-sStat' },
              h('div', { className: 'dgw-sStatLabel' }, t('envProtocol')),
              h('div', { className: 'dgw-sStatVal dgw-mono' }, status?.gh?.loggedIn ? status.gh.protocol : 'https'),
            ),
          ),
        ),

        // Preferences form
        h('form', { className: 'dgw-sCard', onSubmit: handleSave },
          h('h3', { className: 'dgw-sCardTitle' }, t('prefsCardTitle')),
          h('div', { className: 'dgw-sField' },
            h('label', { className: 'dgw-sLabel', htmlFor: 'dgw-clone-root' }, t('cloneRootField')),
            h('input', {
              id: 'dgw-clone-root',
              type: 'text',
              className: 'dgw-input dgw-mono',
              value: cloneRoot,
              onChange: (e) => {
                setCloneRoot(e.target.value)
                setSaved(false)
              },
            }),
            h('div', { className: 'dgw-sHelp' }, t('cloneRootHelp')),
            status?.settings?.resolvedCloneRoot
              ? h('div', { className: 'dgw-sHelp dgw-mono' }, `${t('resolvedPathLabel')}${status.settings.resolvedCloneRoot}`)
              : null,
          ),
          h('div', { className: 'dgw-sField' },
            h('label', { className: 'dgw-sLabel', htmlFor: 'dgw-protocol' }, t('protocolField')),
            h('select', {
              id: 'dgw-protocol',
              className: 'dgw-select',
              style: { maxWidth: '340px', height: '34px' },
              value: protocol,
              onChange: (e) => {
                setProtocol(e.target.value)
                setSaved(false)
              },
            },
              h('option', { value: 'auto' }, t('protocolAuto')),
              h('option', { value: 'https' }, t('protocolHttps')),
              h('option', { value: 'ssh' }, t('protocolSsh')),
            ),
          ),
          h('label', { className: 'dgw-checkRow' },
            h('input', {
              type: 'checkbox',
              checked: defaultShallow,
              onChange: (e) => {
                setDefaultShallow(e.target.checked)
                setSaved(false)
              },
            }),
            h('span', null, t('defaultShallowField')),
          ),
          h('div', { className: 'dgw-sHelp' }, t('defaultShallowHelp')),
          h('label', { className: 'dgw-checkRow' },
            h('input', {
              type: 'checkbox',
              checked: openPrInSidebar,
              onChange: (e) => {
                setOpenPrInSidebar(e.target.checked)
                setSaved(false)
              },
            }),
            h('span', null, t('openPrInSidebarField')),
          ),
          h('div', { className: 'dgw-sHelp' }, t('openPrInSidebarHelp')),
          error ? h('div', { className: 'dgw-alert', role: 'alert' }, error) : null,
          h('div', { className: 'dgw-sRow' },
            h('span', { className: 'dgw-sSaved' }, saved ? t('settingsSaved') : ''),
            h(Button, { type: 'submit', variant: 'primary', size: 'sm', disabled: saving },
              saving ? t('savingSettings') : t('saveSettings'),
            ),
          ),
        ),

        // Agent tools overview
        h('div', { className: 'dgw-sCard' },
          h('h3', { className: 'dgw-sCardTitle' }, t('toolsCardTitle')),
          h('div', { className: 'dgw-sHelp' }, t('toolsCardDesc')),
          h('div', { className: 'dgw-sToolItem' },
            h('div', { className: 'dgw-sToolName dgw-mono' }, 'github_workspace_list'),
            h('div', { className: 'dgw-sToolDesc' }, t('toolListDesc')),
          ),
          h('div', { className: 'dgw-sToolItem' },
            h('div', { className: 'dgw-sToolName dgw-mono' }, 'github_workspace_open'),
            h('div', { className: 'dgw-sToolDesc' }, t('toolOpenDesc')),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'github-workspace: locale')
        const t = ctx.locale.bind(NS)

        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-plugin', 'dsh-github-workspace')
          style.textContent = styles
          document.head.append(style)
          return () => style.remove()
        }, 'github-workspace: styles')

        let openPrInSidebar = true
        const rpcCall = async (method, payload, signal) => {
          try {
            const res = await ctx.connection.rpc.call(CHANNEL, method, payload, signal)
            if (res.ok && (method === 'getSettings' || method === 'updateSettings')) {
              openPrInSidebar = res.value?.openPrInSidebar !== false
            }
            return res
          } catch {
            return {
              ok: false,
              error: {
                code: 'github-workspace/transport',
                message: t('errFallback'),
              },
            }
          }
        }

        // Optional services: the rest of the plugin works without the right sidebar.
        ctx.inject(['sidebarRight', 'sidebarRightTabs'], (scope) => {
          void rpcCall('getSettings', {})
          scope.effect(() => {
            const onClick = createPullRequestClickHandler({
              isEnabled: () => openPrInSidebar,
              sidebarRight: scope.sidebarRight,
              sidebarRightTabs: scope.sidebarRightTabs,
            })
            // Capture phase: run before the chat link's own React handler opens a browser tab.
            document.addEventListener('click', onClick, true)
            return () => document.removeEventListener('click', onClick, true)
          }, 'github-workspace: pull request links')
        })

        ctx.slots.inject('sidebar.workspaces.header.action', () => ctx.slots.register({
          name: 'sidebar.workspaces.header.action',
          id: PANEL_ID,
          order: 100,
          locale: NS,
          inject: () => ({ rpcCall }),
        }, HeaderAction))

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: PANEL_ID,
          order: 16,
          label: () => t('panel'),
          locale: NS,
          inject: () => ({ rpcCall }),
        }, SettingsSection))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: PANEL_ID,
        }, GitHubIcon))
      },
    }
  },
})
