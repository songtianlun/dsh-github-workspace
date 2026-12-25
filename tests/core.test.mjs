import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import {
  createCloneManager,
  createSettingsStore,
  GitHubWorkspaceError,
  inspectLocalRepo,
  parseGhAuthStatus,
  parseGitHubRepoInput,
  parseGitProgressLine,
  resolveCloneTarget,
  runExecFile,
  selectCloneUrl,
  validateBranchName,
} from '../lib/core.js'
import { createHostController } from '../index.js'

test('parseGitHubRepoInput handles shorthand, HTTPS, tree URLs, and SSH URLs', () => {
  const short = parseGitHubRepoInput('songtianlun/dsh-github-workspace')
  assert.equal(short.host, 'github.com')
  assert.equal(short.owner, 'songtianlun')
  assert.equal(short.repo, 'dsh-github-workspace')
  assert.equal(short.branchFromUrl, null)
  assert.equal(short.explicitProtocol, null)

  const httpsTree = parseGitHubRepoInput('https://github.com/deepseek-ai/deepseek-harness/tree/feat/worktree-v2')
  assert.equal(httpsTree.fullName, 'deepseek-ai/deepseek-harness')
  assert.equal(httpsTree.branchFromUrl, 'feat/worktree-v2')
  assert.equal(httpsTree.explicitProtocol, 'https')

  const scp = parseGitHubRepoInput('git@github.com:deepseek-ai/deepseek-harness.git')
  assert.equal(scp.fullName, 'deepseek-ai/deepseek-harness')
  assert.equal(scp.explicitProtocol, 'ssh')

  const sshUrl = parseGitHubRepoInput('ssh://git@github.com/deepseek-ai/deepseek-harness.git')
  assert.equal(sshUrl.fullName, 'deepseek-ai/deepseek-harness')
  assert.equal(sshUrl.explicitProtocol, 'ssh')

  const bareHost = parseGitHubRepoInput('github.com/deepseek-ai/deepseek-harness')
  assert.equal(bareHost.fullName, 'deepseek-ai/deepseek-harness')
})

test('parseGitHubRepoInput & validateBranchName reject unsafe inputs', () => {
  for (const bad of [
    '',
    '../etc/passwd',
    'owner/..',
    '-owner/repo',
    'owner/-repo',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'onlyoneword',
    'a/b/c',
  ]) {
    assert.throws(() => parseGitHubRepoInput(bad), GitHubWorkspaceError, `expected reject: ${bad}`)
  }

  assert.equal(validateBranchName('main'), 'main')
  assert.equal(validateBranchName('feat/github-picker-1.0'), 'feat/github-picker-1.0')
  assert.equal(validateBranchName(''), null)
  for (const badBranch of ['--upload-pack=sh', 'foo..bar', 'has space', 'bad.lock', '/leading']) {
    assert.throws(() => validateBranchName(badBranch), GitHubWorkspaceError, `expected reject branch: ${badBranch}`)
  }
})

test('selectCloneUrl respects protocol preference and gh protocol', () => {
  const short = parseGitHubRepoInput('alice/demo')
  assert.equal(selectCloneUrl(short, { protocol: 'auto', ghProtocol: 'ssh' }), 'git@github.com:alice/demo.git')
  assert.equal(selectCloneUrl(short, { protocol: 'auto', ghProtocol: 'https' }), 'https://github.com/alice/demo.git')
  assert.equal(selectCloneUrl(short, { protocol: 'https', ghProtocol: 'ssh' }), 'https://github.com/alice/demo.git')
  assert.equal(selectCloneUrl(short, { protocol: 'ssh', ghProtocol: 'https' }), 'git@github.com:alice/demo.git')

  const explicitHttps = parseGitHubRepoInput('https://github.com/alice/demo')
  assert.equal(selectCloneUrl(explicitHttps, { protocol: 'auto', ghProtocol: 'ssh' }), 'https://github.com/alice/demo.git')
})

test('resolveCloneTarget expands ~ and prevents path traversal', () => {
  const target = resolveCloneTarget('~/github', 'alice', 'demo', '/home/tester')
  assert.equal(target, path.resolve('/home/tester/github/alice/demo'))
  assert.throws(() => resolveCloneTarget('~/github', '..', 'etc', '/home/tester'), GitHubWorkspaceError)
})

test('parseGitProgressLine parses git progress output smoothly', () => {
  const p1 = parseGitProgressLine('Cloning into \'/tmp/x\'...')
  assert.equal(p1.phase, 'Cloning')
  assert.equal(p1.percent, 5)

  const p2 = parseGitProgressLine('Receiving objects:  50% (10/20), 1.20 MiB | 2.40 MiB/s')
  assert.equal(p2.phase, 'Receiving objects')
  assert.equal(p2.phasePercent, 50)
  assert.equal(p2.percent, 50)

  const p3 = parseGitProgressLine('Resolving deltas: 100% (4/4), done.')
  assert.equal(p3.phase, 'Resolving deltas')
  assert.equal(p3.percent, 92)
})

test('parseGhAuthStatus extracts login state, account, and protocol', () => {
  const loggedIn = parseGhAuthStatus(`github.com
  ✓ Logged in to github.com account songtianlun (/home/u/.config/gh/hosts.yml)
  - Active account: true
  - Git operations protocol: ssh`)
  assert.equal(loggedIn.loggedIn, true)
  assert.equal(loggedIn.account, 'songtianlun')
  assert.equal(loggedIn.protocol, 'ssh')

  const loggedOut = parseGhAuthStatus('You are not logged into any GitHub hosts.')
  assert.equal(loggedOut.loggedIn, false)
  assert.equal(loggedOut.account, null)
})

test('settingsStore persists atomically and rejects relative paths', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'dgw-settings-'))
  try {
    const filePath = path.join(tmp, 'settings.json')
    const store = createSettingsStore({ filePath, homeDir: tmp })
    const initial = await store.read()
    assert.equal(initial.cloneRoot, '~/Documents/deepseek-harness/github')
    assert.equal(initial.openPrInSidebar, true)
    assert.equal(initial.resolvedCloneRoot, path.resolve(tmp, 'Documents', 'deepseek-harness', 'github'))

    const updated = await store.write({ cloneRoot: '~/repos', defaultShallow: true, protocol: 'ssh', openPrInSidebar: false })
    assert.equal(updated.cloneRoot, '~/repos')
    assert.equal(updated.defaultShallow, true)
    assert.equal(updated.protocol, 'ssh')

    const reloadedStore = createSettingsStore({ filePath, homeDir: tmp })
    const reloaded = await reloadedStore.read()
    assert.equal(reloaded.cloneRoot, '~/repos')
    assert.equal(reloaded.defaultShallow, true)
    assert.equal(reloaded.protocol, 'ssh')
    assert.equal(reloaded.openPrInSidebar, false)

    await assert.rejects(() => store.write({ cloneRoot: 'relative/path' }), GitHubWorkspaceError)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

async function createLocalOriginRepo(baseDir) {
  const originDir = path.join(baseDir, 'origin.git')
  const seedDir = path.join(baseDir, 'seed')
  await mkdir(originDir, { recursive: true })
  await mkdir(seedDir, { recursive: true })
  await runExecFile('git', ['init', '--bare', originDir])
  await runExecFile('git', ['init', '-b', 'main', seedDir])
  await runExecFile('git', ['-C', seedDir, 'config', 'user.email', 'test@example.com'])
  await runExecFile('git', ['-C', seedDir, 'config', 'user.name', 'Test User'])
  await writeFile(path.join(seedDir, 'README.md'), '# Demo Repo\n', 'utf8')
  await runExecFile('git', ['-C', seedDir, 'add', '.'])
  await runExecFile('git', ['-C', seedDir, 'commit', '-m', 'init'])
  await runExecFile('git', ['-C', seedDir, 'remote', 'add', 'origin', originDir])
  await runExecFile('git', ['-C', seedDir, 'push', '-u', 'origin', 'main'])

  // Create second branch "dev"
  await runExecFile('git', ['-C', seedDir, 'checkout', '-b', 'dev'])
  await writeFile(path.join(seedDir, 'DEV.txt'), 'dev branch\n', 'utf8')
  await runExecFile('git', ['-C', seedDir, 'add', '.'])
  await runExecFile('git', ['-C', seedDir, 'commit', '-m', 'dev commit'])
  await runExecFile('git', ['-C', seedDir, 'push', '-u', 'origin', 'dev'])
  return originDir
}

test('CloneManager clones, reuses existing, switches clean branches, and protects dirty/occupied paths', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'dgw-clone-'))
  try {
    const originDir = await createLocalOriginRepo(tmp)
    const cloneRoot = path.join(tmp, 'github-root')
    const settingsStore = createSettingsStore({
      filePath: path.join(tmp, 'settings.json'),
      homeDir: tmp,
    })
    await settingsStore.write({ cloneRoot })
    const manager = createCloneManager({ settingsStore, homeDir: tmp })

    // 1. Fresh shallow clone on main
    const job1 = await manager.startClone({
      repoInput: 'alice/demo',
      branch: 'main',
      shallow: true,
      cloneUrlOverride: originDir,
    })
    const done1 = await manager.waitJob(job1.jobId)
    assert.equal(done1.status, 'done')
    assert.equal(done1.cloned, true)
    assert.equal(done1.alreadyExisted, false)
    assert.equal(done1.branch, 'main')
    assert.equal(done1.localPath, path.join(cloneRoot, 'alice', 'demo'))

    const localInfo = await inspectLocalRepo(done1.localPath)
    assert.equal(localInfo.isGitRepo, true)
    assert.equal(localInfo.currentBranch, 'main')

    // 2. Re-open existing repo without branch change -> fast reuse
    const job2 = await manager.startClone({
      repoInput: 'alice/demo',
      cloneUrlOverride: originDir,
    })
    const done2 = await manager.waitJob(job2.jobId)
    assert.equal(done2.status, 'done')
    assert.equal(done2.alreadyExisted, true)
    assert.equal(done2.cloned, false)

    // 3. Switch clean existing repo to dev branch
    const job3 = await manager.startClone({
      repoInput: 'alice/demo',
      branch: 'dev',
      cloneUrlOverride: originDir,
    })
    const done3 = await manager.waitJob(job3.jobId)
    assert.equal(done3.status, 'done')
    assert.equal(done3.branch, 'dev')
    const devContent = await readFile(path.join(done3.localPath, 'DEV.txt'), 'utf8')
    assert.equal(devContent.trim(), 'dev branch')

    // 4. Dirty worktree blocks switching back to main safely
    await writeFile(path.join(done3.localPath, 'DEV.txt'), 'uncommitted change\n', 'utf8')
    const job4 = await manager.startClone({
      repoInput: 'alice/demo',
      branch: 'main',
      cloneUrlOverride: originDir,
    })
    const done4 = await manager.waitJob(job4.jobId)
    assert.equal(done4.status, 'error')
    assert.equal(done4.error.code, 'github-workspace/dirty-worktree')

    // 5. Occupied non-git directory refuses to overwrite
    const occupiedDir = path.join(cloneRoot, 'bob', 'occupied')
    await mkdir(occupiedDir, { recursive: true })
    await writeFile(path.join(occupiedDir, 'keep.txt'), 'important', 'utf8')
    await assert.rejects(
      () => manager.startClone({ repoInput: 'bob/occupied', cloneUrlOverride: originDir }),
      (err) => err instanceof GitHubWorkspaceError && err.code === 'path-occupied',
    )

    await manager.dispose()
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Host controller enforces owner-only RPC and agent open tool registers workspace', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'dgw-host-'))
  try {
    const originDir = await createLocalOriginRepo(tmp)
    const cloneRoot = path.join(tmp, 'ws-root')
    const settingsStore = createSettingsStore({
      filePath: path.join(tmp, 'settings.json'),
      homeDir: tmp,
    })
    await settingsStore.write({ cloneRoot })

    const registeredPaths = new Map()
    const fakeCtx = {
      workspaceRegistry: {
        resolveByPath(p) {
          return registeredPaths.get(p) || null
        },
        async create(p) {
          const rec = { id: `ws-${registeredPaths.size + 1}`, path: p }
          registeredPaths.set(p, rec)
          return rec
        },
      },
    }

    const controller = createHostController(fakeCtx, { settingsStore })

    // Non-owner peer is rejected
    const denied = await controller.handleRpc('getSettings', {}, undefined, { principal: { kind: 'guest' } })
    assert.equal(denied.ok, false)
    assert.equal(denied.error.code, 'github-workspace/forbidden')

    // Owner peer succeeds
    const allowed = await controller.handleRpc('getSettings', {}, undefined, { principal: { kind: 'owner' } })
    assert.equal(allowed.ok, true)
    assert.equal(allowed.value.resolvedCloneRoot, cloneRoot)

    // Pre-clone locally then invoke Agent tool github_workspace_open to verify workspace registration
    const targetPath = path.join(cloneRoot, 'alice', 'demo')
    await mkdir(path.dirname(targetPath), { recursive: true })
    await runExecFile('git', ['clone', '--', originDir, targetPath])

    const openTool = controller.createOpenTool()
    const toolResult = await openTool.execute({ repo: 'alice/demo' }, { signal: new AbortController().signal })
    assert.equal(toolResult.localPath, targetPath)
    assert.equal(toolResult.alreadyExisted, true)
    assert.equal(toolResult.registered, true)
    assert.equal(toolResult.workspaceId, 'ws-1')
    assert.equal(registeredPaths.has(targetPath), true)

    await controller.dispose()
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('client.js loads cleanly via __ModuleLoader__ and registers expected DSH slots', async () => {
  const clientSource = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  let loadedModule = null
  let clickHandler = null
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(entry) {
          loadedModule = entry
        },
      },
    },
    document: {
      createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
      head: { append() {} },
      addEventListener(type, fn, capture) { if (type === 'click' && capture) clickHandler = fn },
      removeEventListener() {},
    },
    console: { warn() {} },
  }
  vm.runInNewContext(clientSource, sandbox)
  assert.equal(loadedModule.id, 'dsh-github-workspace')

  const plugin = loadedModule.factory((mod) => {
    if (mod === 'react') {
      return {
        Fragment: Symbol('Fragment'),
        createElement: () => null,
        useCallback: fn => fn,
        useEffect: () => {},
        useMemo: fn => fn(),
        useRef: v => ({ current: v }),
        useState: v => [v, () => {}],
      }
    }
    if (mod === '@deepseek-ai/dsh-client-ui-primitives/client') {
      return { Button: () => null, Modal: () => null, Tooltip: () => null }
    }
    throw new Error(`unexpected require: ${mod}`)
  })

  assert.deepEqual(Array.from(plugin.inject), ['slots', 'locale', 'connection'])

  const registeredSlots = []
  const opened = []
  let forgeAvailable = true
  let openFails = false
  let settings = { openPrInSidebar: true }
  const fakeCtx = {
    effect(fn) { fn() },
    inject(_names, fn) { fn(fakeCtx) },
    sidebarRight: {
      openResource(address) {
        if (openFails) throw new Error('no session surface')
        opened.push(address)
      },
    },
    sidebarRightTabs: { get: kind => forgeAvailable && kind === 'forge-review' ? {} : undefined },
    locale: {
      register() { return () => {} },
      bind: () => (k) => k,
    },
    connection: {
      rpc: { call: async () => ({ ok: true, value: settings }) },
    },
    slots: {
      inject(_name, fn) { fn() },
      register(meta) {
        registeredSlots.push(`${meta.name}:${meta.id}`)
        return () => {}
      },
    },
  }
  plugin.apply(fakeCtx)
  assert.deepEqual(registeredSlots, [
    'sidebar.workspaces.header.action:github-workspace',
    'settings.section:github-workspace',
    'settings.section.icon:github-workspace',
  ])

  const click = (href, { inChat = true, ...init } = {}) => {
    const state = { prevented: false, stopped: false }
    const anchor = { href, closest: sel => sel === 'a[href]' ? anchor : inChat ? {} : null }
    clickHandler({
      button: 0, target: anchor, ...init,
      preventDefault() { state.prevented = true },
      stopPropagation() { state.stopped = true },
    })
    return state.prevented && state.stopped
  }
  const pr = 'https://github.com/o/r.js/pull/12'
  const address = `dsh-resource://forge-review/${encodeURIComponent(pr)}`

  for (const href of [pr, `${pr}/`, `${pr}/files`, `${pr}/files?w=1#diff-1`, `${pr}#issuecomment-1`, 'https://www.github.com/o/r.js/pull/12']) {
    assert.equal(click(href), true, href)
    assert.equal(opened.pop(), address, href)
  }
  for (const href of [
    'https://github.com/o/r/issues/12', 'https://github.com/o/r/pulls', 'https://github.com/o/r/pull/new/dev',
    `${pr}/commits/abc123`, 'https://github.com.evil.test/o/r/pull/12', 'https://evil.test/?u=https://github.com/o/r/pull/12',
  ]) assert.equal(click(href), false, href)
  for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { inChat: false }, { defaultPrevented: true }]) {
    assert.equal(click(pr, init), false, JSON.stringify(init))
  }
  forgeAvailable = false
  assert.equal(click(pr), false)
  forgeAvailable = true
  openFails = true
  assert.equal(click(pr), false)
  openFails = false
  settings = { openPrInSidebar: false }
  plugin.apply(fakeCtx)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(click(pr), false)
  assert.deepEqual(opened, [])
})
