import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeAppEnvironment } from '../../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { partialRuntimeStore } from '../construction/test-context/runtime-store-partial-fixture'
import { invalidateAuthorizedRootsCache } from '../../ipc/worktrees/removal/registered-worktree-roots-cache'
import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host/execution-host'
import { RuntimeFileAccess } from './file-access'
import type { ResolvedRuntimeFileWorktree } from './file-target'
import {
  EXTERNAL_OPEN_NON_LOCAL_WORKSPACE_MESSAGE,
  EXTERNAL_OPEN_PAIRED_CLIENT_MESSAGE
} from '../runtime-file-external-open'

let base = ''
let root = ''
let outside = ''

beforeEach(async () => {
  invalidateAuthorizedRootsCache()
  base = await realpath(await mkdtemp(join(tmpdir(), 'orca-runtime-open-outside-')))
  root = join(base, 'repo')
  outside = join(base, 'home')
  await mkdir(join(root, 'docs'), { recursive: true })
  await mkdir(join(root, 'assets'), { recursive: true })
  await mkdir(join(outside, 'notes'), { recursive: true })
  await writeFile(join(root, 'docs', 'readme.md'), '# readme')
  await writeFile(join(outside, '.zshrc'), 'export A=1')
  installFakeAppEnvironment({ getPath: (name) => join(base, name) })
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

function createFileAccess(options: { executionHostId?: string; path?: string } = {}) {
  const openFile = vi.fn()
  const store = partialRuntimeStore({
    getSettings: () => ({ floatingTerminalCwd: root, floatingTerminalTrustedCwds: [root] })
  })
  const commands = new RuntimeFileAccess({
    requireStore: () => store,
    resolveRuntimeFileTarget: async () => ({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: opens use only the worktree id and path.
      worktree: { id: 'wt-1', path: options.path ?? root } as ResolvedRuntimeFileWorktree,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a host id string parses to the typed id.
      executionHostId: (options.executionHostId ?? LOCAL_EXECUTION_HOST_ID) as never
    }),
    openFile,
    openDiff: vi.fn()
  })
  return { commands, openFile }
}

describe('RuntimeFileAccess outside-workspace opens', () => {
  it('opens a path outside every workspace for a local caller', async () => {
    const { commands, openFile } = createFileAccess()
    const target = join(outside, '.zshrc')

    const result = await commands.openMobileFile('id:wt-1', target, undefined, undefined, {
      allowOutsideWorkspace: true
    })

    // The absolute path as relativePath is what makes the renderer read it as a user-named file.
    expect(openFile).toHaveBeenCalledWith('wt-1', target, target, null, undefined)
    expect(result).toEqual({
      worktree: 'wt-1',
      relativePath: target,
      kind: 'text',
      opened: true,
      outsideWorkspace: true
    })
  })

  it('folds dot segments before deciding a path is outside the workspace', async () => {
    const { commands, openFile } = createFileAccess()

    const result = await commands.openMobileFile(
      'id:wt-1',
      join(root, 'assets', '..', 'docs', 'readme.md')
    )

    // Inside the root after folding, so it takes the workspace-relative flow.
    expect(openFile).toHaveBeenCalledWith(
      'wt-1',
      join(root, 'docs', 'readme.md'),
      'docs/readme.md',
      null,
      undefined
    )
    expect(result).toEqual({
      worktree: 'wt-1',
      relativePath: 'docs/readme.md',
      kind: 'markdown',
      opened: true
    })
  })

  it('refuses an outside path for a paired client, which is every caller that omits the option', async () => {
    const { commands, openFile } = createFileAccess()

    await expect(commands.openMobileFile('id:wt-1', join(outside, '.zshrc'))).rejects.toThrow(
      EXTERNAL_OPEN_PAIRED_CLIENT_MESSAGE
    )
    expect(openFile).not.toHaveBeenCalled()
  })

  it('refuses an outside path when the workspace runs on a remote host', async () => {
    const { commands, openFile } = createFileAccess({
      executionHostId: 'ssh:ssh-1',
      path: '/remote/repo'
    })

    await expect(
      commands.openMobileFile('id:wt-1', join(outside, '.zshrc'), undefined, undefined, {
        allowOutsideWorkspace: true
      })
    ).rejects.toThrow(EXTERNAL_OPEN_NON_LOCAL_WORKSPACE_MESSAGE)
    expect(openFile).not.toHaveBeenCalled()
  })

  it('refuses an outside directory instead of opening an empty tab', async () => {
    const { commands, openFile } = createFileAccess()
    const directory = join(outside, 'notes')

    await expect(
      commands.openMobileFile('id:wt-1', directory, undefined, undefined, {
        allowOutsideWorkspace: true
      })
    ).rejects.toThrow(`Cannot open a directory: ${directory}`)
    expect(openFile).not.toHaveBeenCalled()
  })
})
