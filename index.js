/** Host plugin entry for dsh-github-workspace: owner-only Typert RPC + Agent tools. */
import {
  createCloneManager,
  createSettingsStore,
  ERROR_PREFIX,
  getEnvironmentStatus,
  GitHubWorkspaceError,
  listRepoBranches,
  listUserRepos,
  resolveTargetInfo,
  searchGitHubRepos,
} from './lib/core.js'

export const CHANNEL = '/github-workspace'
export const TOOL_LIST = 'github_workspace_list'
export const TOOL_OPEN = 'github_workspace_open'

function rpcError(error) {
  if (error instanceof GitHubWorkspaceError) {
    return {
      code: `${ERROR_PREFIX}${error.code}`,
      message: error.message,
      details: error.details,
    }
  }
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
    return {
      code: `${ERROR_PREFIX}cancelled`,
      message: 'The request was cancelled.',
    }
  }
  return {
    code: `${ERROR_PREFIX}internal`,
    message: error instanceof Error ? error.message : 'Unexpected host error.',
  }
}

export function createHostController(ctx, { settingsStore = createSettingsStore() } = {}) {
  let cachedGhProtocol = null
  let cachedGhProtocolAt = 0

  const getGhProtocol = async () => {
    const now = Date.now()
    if (cachedGhProtocol && now - cachedGhProtocolAt < 30_000) {
      return cachedGhProtocol
    }
    try {
      const env = await getEnvironmentStatus({ settingsStore })
      cachedGhProtocol = env.gh.loggedIn ? env.gh.protocol : 'https'
      cachedGhProtocolAt = now
      return cachedGhProtocol
    } catch {
      return 'https'
    }
  }

  const workspaceLookup = (localPath) => {
    try {
      const registry = ctx?.workspaceRegistry
      if (!registry || typeof registry.resolveByPath !== 'function') return null
      const found = registry.resolveByPath(localPath)
      return found?.id ?? found?.workspaceId ?? null
    } catch {
      return null
    }
  }

  const cloneManager = createCloneManager({ settingsStore, getGhProtocol })

  async function handleRpc(method, payload, signal, peer) {
    if (peer?.principal?.kind !== 'owner') {
      return {
        ok: false,
        error: {
          code: `${ERROR_PREFIX}forbidden`,
          message: 'Only the workspace owner may access GitHub workspace operations.',
        },
      }
    }

    try {
      const input = payload && typeof payload === 'object' ? payload : {}
      switch (method) {
        case 'getStatus': {
          const status = await getEnvironmentStatus({ settingsStore, signal })
          cachedGhProtocol = status.gh.loggedIn ? status.gh.protocol : 'https'
          cachedGhProtocolAt = Date.now()
          return { ok: true, value: status }
        }
        case 'getSettings': {
          return { ok: true, value: await settingsStore.read() }
        }
        case 'updateSettings': {
          const next = await settingsStore.write({
            cloneRoot: input.cloneRoot,
            defaultShallow: input.defaultShallow,
            protocol: input.protocol,
            openPrInSidebar: input.openPrInSidebar,
          })
          return { ok: true, value: next }
        }
        case 'listRepos': {
          const repos = await listUserRepos({
            settingsStore,
            workspaceLookup,
            limit: input.limit,
            signal,
          })
          return { ok: true, value: { repos } }
        }
        case 'searchRepos': {
          const repos = await searchGitHubRepos({
            query: input.query,
            settingsStore,
            workspaceLookup,
            limit: input.limit,
            signal,
          })
          return { ok: true, value: { repos } }
        }
        case 'listBranches': {
          const result = await listRepoBranches({
            repoInput: input.repo,
            settingsStore,
            signal,
          })
          return { ok: true, value: result }
        }
        case 'resolveTarget': {
          const ghProtocol = await getGhProtocol()
          const target = await resolveTargetInfo({
            repoInput: input.repo,
            settingsStore,
            workspaceLookup,
            ghProtocol,
          })
          return { ok: true, value: target }
        }
        case 'startClone': {
          const job = await cloneManager.startClone({
            repoInput: input.repo,
            branch: input.branch,
            shallow: input.shallow,
          })
          return { ok: true, value: job }
        }
        case 'getCloneJob': {
          const job = cloneManager.getJob(input.jobId)
          if (!job) {
            throw new GitHubWorkspaceError('job-not-found', 'Clone job not found.')
          }
          return { ok: true, value: job }
        }
        case 'cancelCloneJob': {
          const result = await cloneManager.cancelJob(input.jobId)
          return { ok: true, value: result }
        }
        default:
          throw new GitHubWorkspaceError('bad-request', `Unknown operation: ${String(method)}`)
      }
    } catch (error) {
      return { ok: false, error: rpcError(error) }
    }
  }

  function renderListText(value) {
    const repos = Array.isArray(value?.repos) ? value.repos : []
    if (repos.length === 0) return 'No matching GitHub repositories found.'
    const lines = [`Found ${repos.length} GitHub repositories (clone root: ${value.cloneRoot || '~/Documents/deepseek-harness/github'}):`]
    for (const r of repos) {
      const flags = [
        r.private ? 'private' : 'public',
        r.isGitRepo ? 'cloned' : null,
        r.workspaceId ? 'workspace' : null,
        r.language || null,
        r.stars ? `★${r.stars}` : null,
      ].filter(Boolean).join(', ')
      lines.push(`- ${r.fullName} [${flags}] (default: ${r.defaultBranch}) -> ${r.localPath}${r.description ? ` — ${r.description}` : ''}`)
    }
    return lines.join('\n')
  }

  function renderOpenText(value) {
    if (!value) return 'Operation completed.'
    const status = value.alreadyExisted ? 'Opened existing local repository' : 'Cloned repository'
    const ws = value.workspaceId ? ` and registered DSH workspace (${value.workspaceId})` : ''
    return `${status} ${value.fullName}${ws}.\nPath: ${value.localPath}\nBranch: ${value.branch || 'default'}`
  }

  function createListTool() {
    return {
      name: TOOL_LIST,
      description: 'List the signed-in GitHub user\'s repositories or search public GitHub repositories, including whether each repository is already cloned in the configured clone root and registered as a DSH workspace.',
      parameters: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['mine', 'search'],
            description: '"mine" lists the signed-in gh user\'s repositories (default); "search" searches all of GitHub.',
          },
          query: {
            type: 'string',
            description: 'Filter text (for "mine") or search query (required for "search").',
          },
          limit: {
            type: 'number',
            minimum: 1,
            maximum: 50,
            description: 'Maximum number of repositories to return (default 20).',
          },
        },
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render(_args, value) {
          return [{ type: 'text', text: renderListText(value) }]
        },
      },
      host: 'independent',
      isConcurrencySafe: () => true,
      timeoutMs: 30_000,
      async execute(args, exec) {
        const input = args && typeof args === 'object' ? args : {}
        const mode = input.mode === 'search' ? 'search' : 'mine'
        const limit = Math.max(1, Math.min(50, Number(input.limit) || 20))
        const settings = await settingsStore.read()
        let repos
        if (mode === 'search') {
          const q = typeof input.query === 'string' ? input.query.trim() : ''
          if (!q) {
            throw new GitHubWorkspaceError('invalid-input', 'query is required when mode is "search".')
          }
          repos = await searchGitHubRepos({
            query: q,
            settingsStore,
            workspaceLookup,
            limit,
            signal: exec.signal,
          })
        } else {
          const all = await listUserRepos({
            settingsStore,
            workspaceLookup,
            limit: 100,
            signal: exec.signal,
          })
          const q = typeof input.query === 'string' ? input.query.trim().toLowerCase() : ''
          repos = (q
            ? all.filter(r => r.fullName.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q))
            : all
          ).slice(0, limit)
        }
        return {
          mode,
          cloneRoot: settings.resolvedCloneRoot,
          count: repos.length,
          repos: repos.map(r => ({
            fullName: r.fullName,
            description: r.description,
            private: r.private,
            defaultBranch: r.defaultBranch,
            language: r.language,
            stars: r.stars,
            localPath: r.localPath,
            isGitRepo: r.isGitRepo,
            workspaceId: r.workspaceId,
          })),
        }
      },
    }
  }

  function createOpenTool() {
    return {
      name: TOOL_OPEN,
      description: 'Clone a GitHub repository (if not already present) into the configured local clone root (<cloneRoot>/<owner>/<repo>) and register it as a DSH workspace. Supports owner/repo shorthand or full GitHub HTTPS/SSH URLs, optional branch checkout, and shallow clone.',
      parameters: {
        type: 'object',
        properties: {
          repo: {
            type: 'string',
            description: 'GitHub repository in "owner/repo" format or full GitHub HTTPS/SSH URL.',
          },
          branch: {
            type: 'string',
            description: 'Optional branch name to clone or check out.',
          },
          shallow: {
            type: 'boolean',
            description: 'Optional shallow clone (--depth 1). Defaults to the plugin setting.',
          },
        },
        required: ['repo'],
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render(_args, value) {
          return [{ type: 'text', text: renderOpenText(value) }]
        },
      },
      host: 'independent',
      isConcurrencySafe: () => false,
      timeoutMs: 300_000,
      async execute(args, exec) {
        const input = args && typeof args === 'object' ? args : {}
        const job = await cloneManager.startClone({
          repoInput: input.repo,
          branch: input.branch,
          shallow: input.shallow,
        })
        const finalJob = await cloneManager.waitJob(job.jobId, exec.signal)
        if (finalJob.status !== 'done') {
          throw new GitHubWorkspaceError(
            'clone-failed',
            finalJob.error?.message || `Failed to prepare repository (${finalJob.status}).`,
          )
        }

        let workspaceId = workspaceLookup(finalJob.localPath)
        let registered = Boolean(workspaceId)
        if (!workspaceId && ctx?.workspaceRegistry && typeof ctx.workspaceRegistry.create === 'function') {
          const created = await ctx.workspaceRegistry.create(finalJob.localPath)
          workspaceId = created?.id ?? created?.workspaceId ?? workspaceLookup(finalJob.localPath)
          registered = Boolean(workspaceId)
        }

        return {
          fullName: finalJob.fullName,
          localPath: finalJob.localPath,
          branch: finalJob.branch,
          alreadyExisted: finalJob.alreadyExisted,
          cloned: finalJob.cloned,
          registered,
          workspaceId,
        }
      },
    }
  }

  return {
    handleRpc,
    cloneManager,
    createListTool,
    createOpenTool,
    dispose: () => cloneManager.dispose(),
  }
}

export function apply(ctx) {
  const controller = createHostController(ctx)

  ctx.effect(() => () => {
    void controller.dispose()
  }, 'github-workspace: dispose clone jobs')

  ctx.inject(['connection', 'webServer'], (scope) => {
    scope.connection.rpc.handle(CHANNEL, (method, payload, signal, peer) =>
      controller.handleRpc(method, payload, signal, peer),
    )
  })

  ctx.inject(['tools'], (scope) => {
    scope.effect(
      () => scope.tools.register(controller.createListTool()),
      'github-workspace: agent list tool',
    )
    scope.effect(
      () => scope.tools.register(controller.createOpenTool()),
      'github-workspace: agent open tool',
    )
  })
}
