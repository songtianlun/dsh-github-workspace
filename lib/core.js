import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export const ERROR_PREFIX = 'github-workspace/'
export const DEFAULT_CLONE_ROOT = '~/Documents/deepseek-harness/github'
export const DEFAULT_SETTINGS = Object.freeze({
  cloneRoot: DEFAULT_CLONE_ROOT,
  defaultShallow: false,
  protocol: 'auto',
})

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9])?$/
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/
const HOST_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/
const VALID_PROTOCOLS = new Set(['auto', 'https', 'ssh'])

export class GitHubWorkspaceError extends Error {
  constructor(code, message, details = undefined) {
    super(message)
    this.name = 'GitHubWorkspaceError'
    this.code = code
    this.details = details
  }
}

export function isValidSegment(value, pattern) {
  if (typeof value !== 'string' || !value) return false
  if (value === '.' || value === '..' || value.startsWith('-')) return false
  if (value.includes('..') || value.includes('/') || value.includes('\\') || value.includes('\0')) return false
  return pattern.test(value)
}

export function validateBranchName(branch) {
  if (branch === undefined || branch === null || branch === '') return null
  if (typeof branch !== 'string') {
    throw new GitHubWorkspaceError('invalid-branch', 'Branch name must be a string.')
  }
  const trimmed = branch.trim()
  if (!trimmed) return null
  if (
    trimmed.length > 255
    || trimmed.startsWith('-')
    || trimmed.startsWith('/')
    || trimmed.endsWith('/')
    || trimmed.endsWith('.')
    || trimmed.endsWith('.lock')
    || trimmed.includes('..')
    || trimmed.includes('//')
    || trimmed.includes('@{')
    || /[\s~^:?*[\]\\]/.test(trimmed)
    || /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    throw new GitHubWorkspaceError('invalid-branch', `Invalid branch name: "${trimmed}".`)
  }
  return trimmed
}

export function expandHome(inputPath, homeDir = os.homedir()) {
  if (typeof inputPath !== 'string') return ''
  const trimmed = inputPath.trim()
  if (!trimmed) return ''
  if (trimmed === '~') return homeDir
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(homeDir, trimmed.slice(2))
  }
  return trimmed
}

export function normalizeSettings(raw = {}, homeDir = os.homedir()) {
  const cloneRootRaw = typeof raw?.cloneRoot === 'string' && raw.cloneRoot.trim()
    ? raw.cloneRoot.trim()
    : DEFAULT_CLONE_ROOT
  const expanded = expandHome(cloneRootRaw, homeDir)
  if (!path.isAbsolute(expanded)) {
    throw new GitHubWorkspaceError(
      'invalid-clone-root',
      'Clone root directory must be an absolute path or start with ~/.',
    )
  }
  const protocol = VALID_PROTOCOLS.has(raw?.protocol) ? raw.protocol : 'auto'
  const defaultShallow = Boolean(raw?.defaultShallow)
  return {
    cloneRoot: cloneRootRaw,
    resolvedCloneRoot: path.resolve(expanded),
    defaultShallow,
    protocol,
    openPrInSidebar: raw?.openPrInSidebar !== false,
  }
}

export function parseGitHubRepoInput(input) {
  if (typeof input !== 'string') {
    throw new GitHubWorkspaceError('invalid-repo', 'Repository input must be a string.')
  }
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > 500 || /[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new GitHubWorkspaceError('invalid-repo', 'Repository input is empty or invalid.')
  }

  let host = 'github.com'
  let owner = ''
  let repo = ''
  let branchFromUrl = null
  let explicitProtocol = null

  // 1. SCP-style SSH: git@github.com:owner/repo(.git)
  const scpMatch = /^git@([A-Za-z0-9.-]+):([^/\s]+)\/([^\s/]+?)(?:\.git)?\/?$/.exec(trimmed)
  if (scpMatch) {
    host = scpMatch[1].toLowerCase()
    owner = scpMatch[2]
    repo = scpMatch[3]
    explicitProtocol = 'ssh'
  } else if (/^(https?|ssh):\/\//i.test(trimmed)) {
    // 2. Full URL: https://github.com/owner/repo(/tree/branch)? or ssh://git@github.com/owner/repo.git
    let url
    try {
      url = new URL(trimmed)
    } catch {
      throw new GitHubWorkspaceError('invalid-repo', 'Invalid repository URL.')
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:' && url.protocol !== 'ssh:') {
      throw new GitHubWorkspaceError('invalid-repo', `Unsupported URL protocol: ${url.protocol}`)
    }
    host = url.hostname.toLowerCase()
    explicitProtocol = url.protocol === 'ssh:' ? 'ssh' : 'https'
    const segments = url.pathname.split('/').filter(Boolean)
    if (segments.length < 2) {
      throw new GitHubWorkspaceError('invalid-repo', 'URL must include both owner and repository name.')
    }
    owner = decodeURIComponent(segments[0])
    repo = decodeURIComponent(segments[1]).replace(/\.git$/i, '')
    if (segments[2] === 'tree' && segments.length >= 4) {
      const rawBranch = segments.slice(3).map(s => decodeURIComponent(s)).join('/')
      branchFromUrl = validateBranchName(rawBranch)
    }
  } else if (/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}\/[^/\s]+\/[^\s/]+/.test(trimmed)) {
    // 3. Scheme-less URL: github.com/owner/repo
    return parseGitHubRepoInput(`https://${trimmed}`)
  } else {
    // 4. Shorthand: owner/repo (optionally owner/repo#branch or owner/repo@branch? Keep clean owner/repo)
    const parts = trimmed.replace(/^\/+|\/+$/g, '').split('/')
    if (parts.length !== 2) {
      throw new GitHubWorkspaceError(
        'invalid-repo',
        'Enter owner/repo or a GitHub HTTPS/SSH URL.',
      )
    }
    owner = parts[0]
    repo = parts[1].replace(/\.git$/i, '')
  }

  if (!isValidSegment(host, HOST_RE)) {
    throw new GitHubWorkspaceError('invalid-repo', `Invalid host name: "${host}".`)
  }
  if (!isValidSegment(owner, OWNER_RE)) {
    throw new GitHubWorkspaceError('invalid-repo', `Invalid repository owner: "${owner}".`)
  }
  if (!isValidSegment(repo, REPO_RE)) {
    throw new GitHubWorkspaceError('invalid-repo', `Invalid repository name: "${repo}".`)
  }

  return {
    host,
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    branchFromUrl,
    explicitProtocol,
    htmlUrl: `https://${host}/${owner}/${repo}`,
    httpsUrl: `https://${host}/${owner}/${repo}.git`,
    sshUrl: `git@${host}:${owner}/${repo}.git`,
  }
}

export function selectCloneUrl(parsed, { protocol = 'auto', ghProtocol = 'https' } = {}) {
  if (protocol === 'ssh') return parsed.sshUrl
  if (protocol === 'https') return parsed.httpsUrl
  if (parsed.explicitProtocol === 'ssh') return parsed.sshUrl
  if (parsed.explicitProtocol === 'https') return parsed.httpsUrl
  return ghProtocol === 'ssh' ? parsed.sshUrl : parsed.httpsUrl
}

export function resolveCloneTarget(cloneRoot, owner, repo, homeDir = os.homedir()) {
  if (!isValidSegment(owner, OWNER_RE) || !isValidSegment(repo, REPO_RE)) {
    throw new GitHubWorkspaceError('invalid-repo', 'Invalid owner or repository name.')
  }
  const expandedRoot = path.resolve(expandHome(cloneRoot, homeDir))
  const target = path.resolve(expandedRoot, owner, repo)
  const rel = path.relative(expandedRoot, target)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new GitHubWorkspaceError('unsafe-path', 'Resolved clone target escapes clone root directory.')
  }
  return target
}

export function parseGitProgressLine(rawLine) {
  const line = String(rawLine ?? '').trim()
  if (!line) return null

  const pctMatch = /(Enumerating objects|Counting objects|Compressing objects|Receiving objects|Resolving deltas|Updating files|Checking out files):\s+(\d{1,3})%/i.exec(line)
  if (pctMatch) {
    const label = pctMatch[1]
    const rawPct = Math.max(0, Math.min(100, Number(pctMatch[2])))
    const phaseKey = label.toLowerCase()
    // Map git phases to a smooth overall 0-100 scale
    let overall = rawPct
    if (phaseKey.startsWith('enumerating') || phaseKey.startsWith('counting')) {
      overall = Math.round(rawPct * 0.1)
    } else if (phaseKey.startsWith('compressing')) {
      overall = 10 + Math.round(rawPct * 0.1)
    } else if (phaseKey.startsWith('receiving')) {
      overall = 20 + Math.round(rawPct * 0.6)
    } else if (phaseKey.startsWith('resolving')) {
      overall = 80 + Math.round(rawPct * 0.12)
    } else if (phaseKey.startsWith('updating') || phaseKey.startsWith('checking out')) {
      overall = 92 + Math.round(rawPct * 0.08)
    }
    return { phase: label, phasePercent: rawPct, percent: Math.min(99, overall), message: line }
  }

  if (/^Cloning into\s+/i.test(line)) {
    return { phase: 'Cloning', phasePercent: null, percent: 5, message: line }
  }
  if (/^remote:\s+Enumerating objects/i.test(line)) {
    return { phase: 'Enumerating objects', phasePercent: null, percent: 8, message: line.replace(/^remote:\s+/i, '') }
  }
  return { phase: null, phasePercent: null, percent: null, message: line }
}

export function parseGhAuthStatus(output) {
  const text = String(output ?? '')
  const loggedIn = /Logged in to\s+/i.test(text)
  const accountMatch = /Logged in to\s+([^\s]+)\s+account\s+([^\s(]+)/i.exec(text)
  const protocolMatch = /Git operations protocol:\s*(ssh|https)/i.exec(text)
  return {
    loggedIn,
    host: accountMatch?.[1] || 'github.com',
    account: accountMatch?.[2] || null,
    protocol: protocolMatch?.[1]?.toLowerCase() || 'https',
  }
}

export function runExecFile(bin, args, { cwd, env, timeoutMs = 20_000, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(bin, args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      signal,
    }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout
        error.stderr = stderr
        reject(error)
        return
      }
      resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
    })
    child.stdin?.end()
  })
}

export function createSettingsStore({
  filePath = path.join(os.homedir(), '.dsh', 'github-workspace', 'settings.json'),
  homeDir = os.homedir(),
} = {}) {
  let cached = null

  async function read() {
    if (cached) return { ...cached }
    try {
      const content = await readFile(filePath, 'utf8')
      const parsed = JSON.parse(content)
      cached = normalizeSettings(parsed, homeDir)
      return { ...cached }
    } catch {
      cached = normalizeSettings(DEFAULT_SETTINGS, homeDir)
      return { ...cached }
    }
  }

  async function write(patch) {
    const current = await read()
    const next = normalizeSettings({ ...current, ...patch }, homeDir)
    await mkdir(path.dirname(filePath), { recursive: true })
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
    const toStore = {
      cloneRoot: next.cloneRoot,
      defaultShallow: next.defaultShallow,
      protocol: next.protocol,
      openPrInSidebar: next.openPrInSidebar,
    }
    await writeFile(tmpPath, `${JSON.stringify(toStore, null, 2)}\n`, 'utf8')
    await rename(tmpPath, filePath)
    cached = next
    return { ...next }
  }

  return { filePath, read, write }
}

export async function inspectLocalRepo(localPath) {
  try {
    const info = await stat(localPath)
    if (!info.isDirectory()) {
      return { exists: true, isDirectory: false, isEmpty: false, isGitRepo: false, currentBranch: null, remoteUrl: null }
    }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return { exists: false, isDirectory: false, isEmpty: true, isGitRepo: false, currentBranch: null, remoteUrl: null }
    }
    throw error
  }

  const entries = await readdir(localPath)
  if (entries.length === 0) {
    return { exists: true, isDirectory: true, isEmpty: true, isGitRepo: false, currentBranch: null, remoteUrl: null }
  }

  let isGitRepo = false
  try {
    const res = await runExecFile('git', ['-C', localPath, 'rev-parse', '--is-inside-work-tree'], { timeoutMs: 5_000 })
    isGitRepo = res.stdout.trim() === 'true'
  } catch {
    isGitRepo = false
  }

  if (!isGitRepo) {
    return { exists: true, isDirectory: true, isEmpty: false, isGitRepo: false, currentBranch: null, remoteUrl: null }
  }

  let currentBranch = null
  let remoteUrl = null
  try {
    const res = await runExecFile('git', ['-C', localPath, 'rev-parse', '--abbrev-ref', 'HEAD'], { timeoutMs: 5_000 })
    currentBranch = res.stdout.trim() || null
  } catch {}
  try {
    const res = await runExecFile('git', ['-C', localPath, 'remote', 'get-url', 'origin'], { timeoutMs: 5_000 })
    remoteUrl = res.stdout.trim() || null
  } catch {}

  return { exists: true, isDirectory: true, isEmpty: false, isGitRepo: true, currentBranch, remoteUrl }
}

export async function getEnvironmentStatus({ settingsStore, signal } = {}) {
  const settings = settingsStore ? await settingsStore.read() : normalizeSettings(DEFAULT_SETTINGS)

  const [gitInfo, ghVersion, ghAuth] = await Promise.all([
    runExecFile('git', ['--version'], { timeoutMs: 5_000, signal })
      .then(r => ({ available: true, version: r.stdout.trim() }))
      .catch(() => ({ available: false, version: null })),
    runExecFile('gh', ['--version'], { timeoutMs: 5_000, signal })
      .then(r => ({ available: true, version: r.stdout.split('\n')[0]?.trim() || null }))
      .catch(() => ({ available: false, version: null })),
    runExecFile('gh', ['auth', 'status'], { timeoutMs: 8_000, signal })
      .then(r => parseGhAuthStatus(`${r.stdout}\n${r.stderr}`))
      .catch(err => parseGhAuthStatus(`${err?.stdout || ''}\n${err?.stderr || ''}`)),
  ])

  return {
    git: gitInfo,
    gh: {
      available: ghVersion.available,
      version: ghVersion.version,
      loggedIn: ghVersion.available && ghAuth.loggedIn,
      account: ghVersion.available && ghAuth.loggedIn ? ghAuth.account : null,
      host: ghAuth.host,
      protocol: ghAuth.protocol,
    },
    settings,
  }
}

function normalizeGitHubRepoItem(item, cloneRoot, workspaceLookup) {
  const fullName = String(item?.full_name || '').trim()
  const owner = item?.owner?.login || fullName.split('/')[0] || ''
  const name = item?.name || fullName.split('/')[1] || ''
  let localPath = null
  try {
    localPath = resolveCloneTarget(cloneRoot, owner, name)
  } catch {
    localPath = null
  }
  return {
    id: item?.id ?? fullName,
    owner,
    repo: name,
    fullName: fullName || `${owner}/${name}`,
    description: typeof item?.description === 'string' ? item.description : '',
    private: Boolean(item?.private),
    fork: Boolean(item?.fork),
    archived: Boolean(item?.archived),
    defaultBranch: typeof item?.default_branch === 'string' ? item.default_branch : 'main',
    language: typeof item?.language === 'string' ? item.language : null,
    stars: Number(item?.stargazers_count) || 0,
    pushedAt: item?.pushed_at || item?.updated_at || null,
    htmlUrl: item?.html_url || `https://github.com/${owner}/${name}`,
    httpsUrl: item?.clone_url || `https://github.com/${owner}/${name}.git`,
    sshUrl: item?.ssh_url || `git@github.com:${owner}/${name}.git`,
    localPath,
    existsLocally: false,
    isGitRepo: false,
    currentBranch: null,
    workspaceId: localPath && workspaceLookup ? workspaceLookup(localPath) : null,
  }
}

async function annotateLocalStatus(repos) {
  await Promise.all(repos.map(async (item) => {
    if (!item.localPath) return
    try {
      const local = await inspectLocalRepo(item.localPath)
      item.existsLocally = local.exists && !local.isEmpty
      item.isGitRepo = local.isGitRepo
      item.currentBranch = local.currentBranch
    } catch {}
  }))
  return repos
}

export async function listUserRepos({ settingsStore, workspaceLookup, limit = 80, signal } = {}) {
  const settings = await settingsStore.read()
  const perPage = Math.max(1, Math.min(100, Number(limit) || 80))
  try {
    const endpoint = `/user/repos?sort=pushed&direction=desc&per_page=${perPage}&affiliation=owner,collaborator,organization_member`
    const { stdout } = await runExecFile('gh', ['api', '--method', 'GET', endpoint], {
      timeoutMs: 20_000,
      signal,
    })
    const parsed = JSON.parse(stdout)
    if (!Array.isArray(parsed)) return []
    const repos = parsed.map(item => normalizeGitHubRepoItem(item, settings.resolvedCloneRoot, workspaceLookup))
    return await annotateLocalStatus(repos)
  } catch (error) {
    const msg = `${error?.stderr || error?.message || ''}`
    if (/not logged|authentication|401|ENOENT/i.test(msg)) {
      throw new GitHubWorkspaceError('gh-not-authenticated', 'GitHub CLI is not signed in. Run `gh auth login` or paste a repository URL.')
    }
    throw new GitHubWorkspaceError('gh-api-failed', `Failed to list GitHub repositories: ${msg.trim().slice(0, 200)}`)
  }
}

export async function searchGitHubRepos({ query, settingsStore, workspaceLookup, limit = 25, signal } = {}) {
  const q = typeof query === 'string' ? query.trim() : ''
  if (!q) return []
  const settings = await settingsStore.read()
  const perPage = Math.max(1, Math.min(50, Number(limit) || 25))
  const encodedQ = encodeURIComponent(q)
  const endpoint = `/search/repositories?q=${encodedQ}&sort=stars&order=desc&per_page=${perPage}`

  let items = null
  try {
    const { stdout } = await runExecFile('gh', ['api', '--method', 'GET', endpoint], {
      timeoutMs: 20_000,
      signal,
    })
    const parsed = JSON.parse(stdout)
    items = Array.isArray(parsed?.items) ? parsed.items : []
  } catch (ghErr) {
    // Fallback to public GitHub API when gh CLI is unavailable or not signed in
    const res = await fetch(`https://api.github.com${endpoint}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'dsh-github-workspace/0.1.0',
      },
      signal,
    })
    if (!res.ok) {
      if (res.status === 403 || res.status === 429) {
        throw new GitHubWorkspaceError('rate-limited', 'GitHub search API rate limit reached. Sign in with `gh auth login` for higher limits.')
      }
      throw new GitHubWorkspaceError('search-failed', `GitHub search failed (HTTP ${res.status}).`, { ghError: ghErr?.message })
    }
    const parsed = await res.json()
    items = Array.isArray(parsed?.items) ? parsed.items : []
  }

  const repos = items.map(item => normalizeGitHubRepoItem(item, settings.resolvedCloneRoot, workspaceLookup))
  return await annotateLocalStatus(repos)
}

export async function listRepoBranches({ repoInput, settingsStore, signal } = {}) {
  const parsed = parseGitHubRepoInput(repoInput)
  const settings = settingsStore ? await settingsStore.read() : normalizeSettings(DEFAULT_SETTINGS)

  let defaultBranch = parsed.branchFromUrl || null
  let branches = []

  // 1. Try gh api if github.com (or configured host)
  try {
    const hostArgs = parsed.host !== 'github.com' ? ['--hostname', parsed.host] : []
    const [repoRes, branchesRes] = await Promise.all([
      runExecFile('gh', ['api', ...hostArgs, `/repos/${parsed.owner}/${parsed.repo}`], { timeoutMs: 12_000, signal })
        .then(r => JSON.parse(r.stdout))
        .catch(() => null),
      runExecFile('gh', ['api', ...hostArgs, `/repos/${parsed.owner}/${parsed.repo}/branches?per_page=100`], { timeoutMs: 12_000, signal })
        .then(r => JSON.parse(r.stdout)),
    ])
    if (repoRes?.default_branch) defaultBranch = repoRes.default_branch
    if (Array.isArray(branchesRes)) {
      branches = branchesRes.map(b => b?.name).filter(Boolean)
    }
  } catch {
    // 2. Fallback to public GitHub REST API for github.com, then git ls-remote
    if (parsed.host === 'github.com') {
      try {
        const [repoRes, branchesRes] = await Promise.all([
          fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, {
            headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'dsh-github-workspace/0.1.0' },
            signal,
          }).then(r => r.ok ? r.json() : null).catch(() => null),
          fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/branches?per_page=100`, {
            headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'dsh-github-workspace/0.1.0' },
            signal,
          }).then(r => r.ok ? r.json() : null).catch(() => null),
        ])
        if (repoRes?.default_branch) defaultBranch = repoRes.default_branch
        if (Array.isArray(branchesRes)) {
          branches = branchesRes.map(b => b?.name).filter(Boolean)
        }
      } catch {}
    }

    if (branches.length === 0) {
      try {
        const cloneUrl = selectCloneUrl(parsed, { protocol: settings.protocol, ghProtocol: 'https' })
        const { stdout } = await runExecFile('git', ['ls-remote', '--heads', '--', cloneUrl], {
          timeoutMs: 15_000,
          signal,
        })
        branches = stdout
          .split('\n')
          .map(line => line.split('\t')[1]?.replace(/^refs\/heads\//, '').trim())
          .filter(Boolean)
      } catch {}
    }
  }

  // Ensure defaultBranch and branchFromUrl appear first if present
  const ordered = []
  const seen = new Set()
  for (const b of [parsed.branchFromUrl, defaultBranch, ...branches]) {
    if (b && !seen.has(b)) {
      seen.add(b)
      ordered.push(b)
    }
  }

  return {
    fullName: parsed.fullName,
    defaultBranch: defaultBranch || ordered[0] || null,
    branchFromUrl: parsed.branchFromUrl,
    branches: ordered,
  }
}

export async function resolveTargetInfo({ repoInput, settingsStore, workspaceLookup, ghProtocol = 'https' } = {}) {
  const parsed = parseGitHubRepoInput(repoInput)
  const settings = await settingsStore.read()
  const localPath = resolveCloneTarget(settings.resolvedCloneRoot, parsed.owner, parsed.repo)
  const local = await inspectLocalRepo(localPath)
  const cloneUrl = selectCloneUrl(parsed, { protocol: settings.protocol, ghProtocol })
  return {
    ...parsed,
    cloneUrl,
    localPath,
    existsLocally: local.exists && !local.isEmpty,
    isGitRepo: local.isGitRepo,
    currentBranch: local.currentBranch,
    existingRemote: local.remoteUrl,
    workspaceId: workspaceLookup ? workspaceLookup(localPath) : null,
  }
}

async function switchBranchIfNeeded(localPath, requestedBranch, signal) {
  if (!requestedBranch) return { switched: false, branch: null }
  const currentRes = await runExecFile('git', ['-C', localPath, 'rev-parse', '--abbrev-ref', 'HEAD'], {
    timeoutMs: 5_000,
    signal,
  })
  const currentBranch = currentRes.stdout.trim()
  if (currentBranch === requestedBranch) {
    return { switched: false, branch: currentBranch }
  }

  const statusRes = await runExecFile('git', ['-C', localPath, 'status', '--porcelain'], {
    timeoutMs: 8_000,
    signal,
  })
  if (statusRes.stdout.trim() !== '') {
    throw new GitHubWorkspaceError(
      'dirty-worktree',
      `Repository at "${localPath}" is currently on branch "${currentBranch}" with uncommitted changes; cannot safely switch to "${requestedBranch}".`,
    )
  }

  // Check if local branch already exists
  try {
    await runExecFile('git', ['-C', localPath, 'show-ref', '--verify', '--quiet', `refs/heads/${requestedBranch}`], {
      timeoutMs: 5_000,
      signal,
    })
    await runExecFile('git', ['-C', localPath, 'checkout', '--', requestedBranch], {
      timeoutMs: 15_000,
      signal,
    })
    return { switched: true, branch: requestedBranch }
  } catch {}

  // Fetch remote branch and check it out
  await runExecFile('git', ['-C', localPath, 'fetch', 'origin', requestedBranch], {
    timeoutMs: 60_000,
    signal,
  })
  await runExecFile('git', ['-C', localPath, 'checkout', '-B', requestedBranch, 'FETCH_HEAD'], {
    timeoutMs: 15_000,
    signal,
  })
  return { switched: true, branch: requestedBranch }
}

export function createCloneManager({ settingsStore, getGhProtocol, homeDir = os.homedir() } = {}) {
  const jobs = new Map()
  const activeByPath = new Map()
  const JOB_TTL_MS = 10 * 60 * 1000

  function pruneOldJobs() {
    const now = Date.now()
    for (const [id, entry] of jobs) {
      if (entry.state.status !== 'running' && now - entry.updatedAt > JOB_TTL_MS) {
        jobs.delete(id)
      }
    }
  }

  function snapshot(entry) {
    return { ...entry.state }
  }

  async function startClone({ repoInput, branch, shallow, cloneUrlOverride } = {}) {
    pruneOldJobs()
    const parsed = parseGitHubRepoInput(repoInput)
    const validatedBranch = validateBranchName(branch ?? parsed.branchFromUrl)
    const settings = await settingsStore.read()
    const useShallow = shallow === undefined ? settings.defaultShallow : Boolean(shallow)
    const localPath = resolveCloneTarget(settings.resolvedCloneRoot, parsed.owner, parsed.repo, homeDir)

    const existingJobId = activeByPath.get(localPath)
    if (existingJobId && jobs.has(existingJobId)) {
      const existing = jobs.get(existingJobId)
      if (existing.state.status === 'running') {
        return snapshot(existing)
      }
    }

    const local = await inspectLocalRepo(localPath)
    if (local.exists && !local.isEmpty && !local.isGitRepo) {
      throw new GitHubWorkspaceError(
        'path-occupied',
        `Target directory "${localPath}" already exists and is not a Git repository.`,
      )
    }

    const jobId = randomUUID()
    const entry = {
      child: null,
      abortController: new AbortController(),
      createdTargetDir: false,
      updatedAt: Date.now(),
      donePromise: null,
      state: {
        jobId,
        fullName: parsed.fullName,
        localPath,
        branch: validatedBranch || local.currentBranch || null,
        shallow: useShallow,
        status: 'running',
        phase: local.isGitRepo ? 'Checking existing repository' : 'Preparing clone',
        percent: local.isGitRepo ? 50 : 2,
        message: local.isGitRepo ? localPath : `Cloning ${parsed.fullName}…`,
        alreadyExisted: local.isGitRepo,
        cloned: false,
        error: null,
      },
    }
    jobs.set(jobId, entry)
    activeByPath.set(localPath, jobId)

    const finish = (patch) => {
      Object.assign(entry.state, patch)
      entry.updatedAt = Date.now()
      if (activeByPath.get(localPath) === jobId) {
        activeByPath.delete(localPath)
      }
    }

    entry.donePromise = (async () => {
      try {
        if (local.isGitRepo) {
          if (validatedBranch) {
            entry.state.phase = 'Switching branch'
            entry.state.message = `Switching to ${validatedBranch}…`
            entry.updatedAt = Date.now()
            await switchBranchIfNeeded(localPath, validatedBranch, entry.abortController.signal)
          }
          const updatedLocal = await inspectLocalRepo(localPath)
          finish({
            status: 'done',
            phase: 'Ready',
            percent: 100,
            message: 'Repository is ready.',
            branch: updatedLocal.currentBranch || validatedBranch,
            alreadyExisted: true,
            cloned: false,
          })
          return snapshot(entry)
        }

        // Remove empty placeholder dir if present so git clone can create it cleanly
        if (local.exists && local.isEmpty) {
          await rm(localPath, { recursive: true, force: true })
        }

        const ghProtocol = typeof getGhProtocol === 'function' ? await getGhProtocol() : 'https'
        const cloneUrl = cloneUrlOverride || selectCloneUrl(parsed, {
          protocol: settings.protocol,
          ghProtocol,
        })

        await mkdir(path.dirname(localPath), { recursive: true })
        entry.createdTargetDir = true

        const args = ['clone', '--progress']
        if (useShallow) args.push('--depth', '1')
        if (validatedBranch) args.push('--branch', validatedBranch, '--single-branch')
        args.push('--', cloneUrl, localPath)

        await new Promise((resolve, reject) => {
          const child = spawn('git', args, {
            env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
            stdio: ['ignore', 'pipe', 'pipe'],
          })
          entry.child = child

          let stderrTail = ''
          let lineBuf = ''

          const handleChunk = (chunk) => {
            const text = chunk.toString('utf8')
            stderrTail = (stderrTail + text).slice(-2000)
            lineBuf += text
            const parts = lineBuf.split(/[\r\n]+/)
            lineBuf = parts.pop() || ''
            for (const part of parts) {
              const prog = parseGitProgressLine(part)
              if (prog) {
                if (prog.phase) entry.state.phase = prog.phase
                if (typeof prog.percent === 'number') entry.state.percent = prog.percent
                if (prog.message) entry.state.message = prog.message
                entry.updatedAt = Date.now()
              }
            }
          }

          child.stderr.on('data', handleChunk)
          child.stdout.on('data', () => {})

          child.on('error', (err) => {
            reject(new GitHubWorkspaceError('git-spawn-failed', `Failed to run git: ${err.message}`))
          })

          child.on('close', (code, signalName) => {
            entry.child = null
            if (entry.abortController.signal.aborted) {
              reject(new GitHubWorkspaceError('cancelled', 'Clone cancelled.'))
              return
            }
            if (code === 0) {
              resolve()
              return
            }
            const cleanErr = stderrTail
              .split(/[\r\n]+/)
              .map(s => s.trim())
              .filter(Boolean)
              .slice(-4)
              .join(' | ')
            reject(new GitHubWorkspaceError(
              'clone-failed',
              cleanErr || `git clone exited with code ${code ?? signalName}.`,
            ))
          })
        })

        const clonedLocal = await inspectLocalRepo(localPath)
        finish({
          status: 'done',
          phase: 'Done',
          percent: 100,
          message: 'Clone complete.',
          branch: clonedLocal.currentBranch || validatedBranch,
          alreadyExisted: false,
          cloned: true,
        })
        return snapshot(entry)
      } catch (error) {
        if (entry.createdTargetDir && entry.state.status === 'running') {
          await rm(localPath, { recursive: true, force: true }).catch(() => {})
        }
        const isCancelled = entry.abortController.signal.aborted || error?.code === 'cancelled'
        const errorObj = {
          code: isCancelled
            ? `${ERROR_PREFIX}cancelled`
            : (error instanceof GitHubWorkspaceError ? `${ERROR_PREFIX}${error.code}` : `${ERROR_PREFIX}clone-failed`),
          message: error instanceof Error ? error.message : String(error),
        }
        finish({
          status: isCancelled ? 'cancelled' : 'error',
          phase: isCancelled ? 'Cancelled' : 'Failed',
          error: errorObj,
          message: errorObj.message,
        })
        return snapshot(entry)
      }
    })()

    return snapshot(entry)
  }

  function getJob(jobId) {
    const entry = jobs.get(jobId)
    if (!entry) return null
    return snapshot(entry)
  }

  async function waitJob(jobId, signal) {
    const entry = jobs.get(jobId)
    if (!entry) {
      throw new GitHubWorkspaceError('job-not-found', 'Clone job not found.')
    }
    if (!signal) return await entry.donePromise
    if (signal.aborted) {
      await cancelJob(jobId)
      return snapshot(entry)
    }
    const onAbort = () => { void cancelJob(jobId) }
    signal.addEventListener('abort', onAbort, { once: true })
    try {
      return await entry.donePromise
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
  }

  async function cancelJob(jobId) {
    const entry = jobs.get(jobId)
    if (!entry) return { cancelled: false }
    if (entry.state.status !== 'running') return { cancelled: false, job: snapshot(entry) }
    entry.abortController.abort()
    const child = entry.child
    if (child && !child.killed) {
      try {
        if (process.platform === 'win32') child.kill()
        else child.kill('SIGTERM')
      } catch {}
      setTimeout(() => {
        try {
          if (child.exitCode === null) child.kill('SIGKILL')
        } catch {}
      }, 2_000).unref?.()
    }
    await entry.donePromise.catch(() => {})
    return { cancelled: true, job: snapshot(entry) }
  }

  async function dispose() {
    const running = [...jobs.keys()]
    await Promise.all(running.map(id => cancelJob(id).catch(() => {})))
  }

  return { startClone, getJob, waitJob, cancelJob, dispose }
}
