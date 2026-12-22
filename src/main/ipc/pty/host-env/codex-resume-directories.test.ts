import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, expect, it } from 'vitest'
import { SETUP_AGENT_SEQUENCE_STARTUP_COMMAND_ENV as STARTUP } from '../../../../shared/agent-launch/startup/setup-agent-sequencing'
import { buildAgentResumeStartupPlan } from '../../../../shared/agent-launch/startup/tui-agent-resume-startup'
import { removeSavedCodexDirectories } from './codex-resume-directories'

function settings(id: string, roots: unknown) {
  return JSON.stringify({
    type: 'event_msg',
    payload: {
      type: 'thread_settings_applied',
      thread_id: id,
      thread_settings: { runtime_workspace_roots: roots }
    }
  })
}

it('omits only exact roots from the latest matching Codex snapshot on terminal resume', async ({
  onTestFinished
}) => {
  const dir = await mkdtemp(join(tmpdir(), 'codex-resume-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'rollout.jsonl')
  const agentArgs =
    '--add-dir "/work/shared dir" --model sample --add-dir=/work/old --add-dir=/work/new'
  const plan = buildAgentResumeStartupPlan({
    agent: 'codex',
    providerSession: { key: 'session_id', id: 'thread-1' },
    cmdOverrides: {},
    platform: 'linux',
    agentArgs
  })
  assert(plan)
  expect(plan.launchConfig.agentArgs).toBe(agentArgs)
  const command = plan.launchCommand
  const env = { [STARTUP]: "codex '--add-dir=/work/shared dir' 'resume' 'thread-1'" }
  const restore = (input: string) =>
    removeSavedCodexDirectories(input, env, file, 'thread-1', 'posix')
  expect(await restore(command)).toEqual({ command, env })
  const latest = settings('thread-1', ['/work/shared dir', '/work'])
  await writeFile(
    file,
    [settings('thread-1', ['/work/old']), latest, settings('other', ['/work/new'])].join('\n')
  )
  expect(await restore(command)).toEqual({
    command:
      "codex '-c' 'disable_paste_burst=true' '--model' 'sample' '--add-dir=/work/old' '--add-dir=/work/new' '-c' 'check_for_update_on_startup=false' 'resume' 'thread-1'",
    env: { [STARTUP]: "codex 'resume' 'thread-1'" }
  })
  for (const suffix of ['', 'fork thread-1', 'resume other', '-- resume thread-1']) {
    const input = `codex '--add-dir' '/work/shared dir' ${suffix}`
    expect((await restore(input)).command).toBe(input)
  }
  for (const invalid of [settings('thread-1', [false]), latest.slice(0, -5)]) {
    await writeFile(file, `${latest}\n${invalid}`)
    expect(await restore(command)).toEqual({ command, env })
  }
})
