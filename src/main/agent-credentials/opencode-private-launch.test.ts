import { describe, expect, it } from 'vitest'
import { isPrivateOpenCodeLaunch } from './opencode-private-launch'

describe('isPrivateOpenCodeLaunch', () => {
  it.each([
    ['opencode --standalone', true],
    ["/Users/alice/.opencode/bin/opencode --standalone --prompt 'fix it; then & more $HOME'", true],
    ['opencode2 --standalone', true],
    ['opencode', false],
    ['opencode --server http://127.0.0.1:4096', false],
    ['opencode --standalone; opencode', false],
    ['opencode --standalone && opencode', false],
    ['opencode --standalone | tee log', false],
    ['opencode --standalone $(opencode)', false],
    ['opencode --standalone "$(opencode)"', false],
    ['opencode --standalone `opencode`', false],
    ['opencode --standalone\nopencode', false],
    ['claude --standalone', false],
    ['opencode -- --standalone', false],
    [undefined, false]
  ])('%j -> %s', (command, expected) => {
    expect(isPrivateOpenCodeLaunch(command, 'posix')).toBe(expected)
  })

  it('refuses non-POSIX shells', () => {
    expect(isPrivateOpenCodeLaunch('opencode --standalone', 'powershell')).toBe(false)
  })
})
