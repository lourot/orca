import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type * as NodeFs from 'node:fs'
import type * as NodeOs from 'node:os'

const state = vi.hoisted(() => ({
  home: '',
  failLinks: false,
  failCopies: false,
  failInstall: false,
  failRenameInstall: false,
  unreadable: '',
  competingContents: ''
}))

vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof NodeOs>()),
  homedir: () => state.home
}))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeFs>()
  return {
    ...actual,
    readdirSync: (...args: Parameters<typeof actual.readdirSync>) => {
      if (args[0] === state.unreadable) {
        throw new Error('read denied')
      }
      return actual.readdirSync(...args)
    },
    cpSync: (...args: Parameters<typeof actual.cpSync>) => {
      if (state.failCopies) {
        throw new Error('copy denied')
      }
      return actual.cpSync(...args)
    },
    renameSync: (...args: Parameters<typeof actual.renameSync>) => {
      if (
        state.failRenameInstall &&
        args[0] === join(state.home, 'account', '.orca-skills-mirror', 'skills')
      ) {
        throw new Error('rename denied')
      }
      return actual.renameSync(...args)
    },
    symlinkSync: (...args: Parameters<typeof actual.symlinkSync>) => {
      if (state.failLinks) {
        throw new Error('link denied')
      }
      if (state.failInstall && args[1] === join(state.home, 'account', 'skills')) {
        if (state.competingContents) {
          actual.mkdirSync(args[1])
          actual.writeFileSync(join(args[1].toString(), 'local.md'), state.competingContents)
        }
        throw new Error('install denied')
      }
      return actual.symlinkSync(...args)
    }
  }
})

import { syncSystemCodexSkillsIntoManagedHome } from './codex-home-paths'

let accountHome: string
let skillsPath: string
let sourceSkills: string
let backupPath: string
const sharedSkill = '---\nname: sample-review\ndescription: Review changes.\n---\nReview.\n'

/** Model the directory Codex creates before Orca has installed shared skills. */
function createBootstrapSkills(): void {
  mkdirSync(join(skillsPath, '.system'), { recursive: true })
  writeFileSync(join(skillsPath, '.system', '.codex-system-skills.marker'), 'original\n')
}

beforeEach(() => {
  state.home = mkdtempSync(join(tmpdir(), 'orca-skills-repair-'))
  state.failLinks = false
  state.failCopies = false
  state.failInstall = false
  state.failRenameInstall = false
  state.unreadable = ''
  state.competingContents = ''
  accountHome = join(state.home, 'account')
  skillsPath = join(accountHome, 'skills')
  sourceSkills = join(state.home, '.codex', 'skills')
  backupPath = join(accountHome, '.orca-skills-before-mirror')
  mkdirSync(accountHome)
  mkdirSync(join(sourceSkills, 'sample-review'), { recursive: true })
  writeFileSync(join(sourceSkills, 'sample-review', 'SKILL.md'), sharedSkill)
})

afterEach(() => {
  rmSync(state.home, { recursive: true, force: true })
})

describe('managed Codex bootstrap skills repair', () => {
  it.each(['empty', 'built-in-only'])('repairs a %s directory and retains one original', (kind) => {
    if (kind === 'empty') {
      mkdirSync(skillsPath)
    } else {
      createBootstrapSkills()
    }

    syncSystemCodexSkillsIntoManagedHome(accountHome)
    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(existsSync(join(skillsPath, 'sample-review', 'SKILL.md'))).toBe(true)
    expect(readFileSync(join(skillsPath, 'sample-review', 'SKILL.md'), 'utf-8')).toBe(sharedSkill)
    expect(readdirSync(backupPath)).toEqual(kind === 'empty' ? [] : ['.system'])
    if (kind === 'built-in-only') {
      expect(
        readFileSync(join(backupPath, '.system', '.codex-system-skills.marker'), 'utf-8')
      ).toBe('original\n')
    }
    expect(readdirSync(accountHome).sort()).toEqual(['.orca-skills-before-mirror', 'skills'])
  })

  it.each(['file', 'directory', 'symlink'])('preserves account-local custom %s entries', (kind) => {
    createBootstrapSkills()
    const customPath = join(skillsPath, 'local')
    if (kind === 'file') {
      writeFileSync(customPath, 'local\n')
    } else if (kind === 'directory') {
      mkdirSync(customPath)
    } else {
      symlinkSync(sourceSkills, customPath, process.platform === 'win32' ? 'junction' : undefined)
    }

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(existsSync(customPath)).toBe(true)
    expect(lstatSync(skillsPath).isSymbolicLink()).toBe(false)
    expect(existsSync(join(skillsPath, 'sample-review'))).toBe(false)
    expect(existsSync(backupPath)).toBe(false)
  })

  it('preserves an unrelated root link', () => {
    const external = join(state.home, 'external')
    mkdirSync(external)
    writeFileSync(join(external, 'local.md'), 'local\n')
    symlinkSync(external, skillsPath, process.platform === 'win32' ? 'junction' : undefined)

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(external, 'local.md'), 'utf-8')).toBe('local\n')
    expect(existsSync(join(skillsPath, 'sample-review'))).toBe(false)
    expect(existsSync(backupPath)).toBe(false)
  })

  it('preserves a linked .system directory', () => {
    const external = join(state.home, 'external')
    mkdirSync(external)
    writeFileSync(join(external, '.codex-system-skills.marker'), 'custom\n')
    mkdirSync(skillsPath)
    symlinkSync(
      external,
      join(skillsPath, '.system'),
      process.platform === 'win32' ? 'junction' : undefined
    )

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(external, '.codex-system-skills.marker'), 'utf-8')).toBe('custom\n')
    expect(existsSync(join(skillsPath, 'sample-review'))).toBe(false)
    expect(existsSync(backupPath)).toBe(false)
  })

  it.each(process.platform === 'win32' ? ['missing'] : ['missing', 'linked'])(
    'preserves a .system directory with a %s marker',
    (kind) => {
      mkdirSync(join(skillsPath, '.system'), { recursive: true })
      if (kind === 'linked') {
        const marker = join(state.home, 'marker')
        writeFileSync(marker, 'custom\n')
        symlinkSync(marker, join(skillsPath, '.system', '.codex-system-skills.marker'))
      }

      syncSystemCodexSkillsIntoManagedHome(accountHome)

      expect(readdirSync(skillsPath)).toEqual(['.system'])
      expect(existsSync(backupPath)).toBe(false)
    }
  )

  it.each(['missing', 'unreadable'])('preserves bootstrap skills when the source is %s', (kind) => {
    createBootstrapSkills()
    if (kind === 'missing') {
      rmSync(sourceSkills, { recursive: true })
    } else {
      state.unreadable = sourceSkills
    }

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(skillsPath, '.system', '.codex-system-skills.marker'), 'utf-8')).toBe(
      'original\n'
    )
    expect(existsSync(backupPath)).toBe(false)
  })

  it('preserves unreadable target directories', () => {
    createBootstrapSkills()
    state.unreadable = skillsPath

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(existsSync(join(skillsPath, '.system', '.codex-system-skills.marker'))).toBe(true)
    expect(existsSync(backupPath)).toBe(false)
  })

  it.each(['backup', 'staging'])('does not overwrite an existing %s path', (kind) => {
    createBootstrapSkills()
    const retained = kind === 'backup' ? backupPath : join(accountHome, '.orca-skills-mirror')
    mkdirSync(retained)
    writeFileSync(join(retained, 'retained.md'), 'retained\n')

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(retained, 'retained.md'), 'utf-8')).toBe('retained\n')
    expect(existsSync(join(skillsPath, '.system'))).toBe(true)
  })

  it('uses a marked copy when links are unavailable and refreshes it without more backups', () => {
    createBootstrapSkills()
    state.failLinks = true

    syncSystemCodexSkillsIntoManagedHome(accountHome)
    writeFileSync(join(sourceSkills, 'sample-review', 'SKILL.md'), 'updated\n')
    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(skillsPath, 'sample-review', 'SKILL.md'), 'utf-8')).toBe('updated\n')
    expect(readFileSync(join(backupPath, '.system', '.codex-system-skills.marker'), 'utf-8')).toBe(
      'original\n'
    )
    expect(readdirSync(accountHome).sort()).toEqual([
      '.orca-resource-copies',
      '.orca-skills-before-mirror',
      'skills'
    ])
  })

  it('leaves the original in place when staging cannot copy shared skills', () => {
    createBootstrapSkills()
    state.failLinks = true
    state.failCopies = true

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(skillsPath, '.system', '.codex-system-skills.marker'), 'utf-8')).toBe(
      'original\n'
    )
    expect(existsSync(backupPath)).toBe(false)
    expect(existsSync(join(accountHome, '.orca-skills-mirror'))).toBe(false)
  })

  it('restores the original when installation fails after retaining it', () => {
    createBootstrapSkills()
    state.failInstall = true

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(skillsPath, '.system', '.codex-system-skills.marker'), 'utf-8')).toBe(
      'original\n'
    )
    expect(existsSync(backupPath)).toBe(false)
  })

  it('restores the original when a staged fallback copy cannot be installed', () => {
    createBootstrapSkills()
    state.failLinks = true
    state.failRenameInstall = true

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(skillsPath, '.system', '.codex-system-skills.marker'), 'utf-8')).toBe(
      'original\n'
    )
    expect(existsSync(backupPath)).toBe(false)
    expect(existsSync(join(accountHome, '.orca-skills-mirror'))).toBe(false)
  })

  it('preserves a concurrently created destination and the retained original', () => {
    createBootstrapSkills()
    state.failInstall = true
    state.competingContents = 'concurrent skill\n'

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(skillsPath, 'local.md'), 'utf-8')).toBe('concurrent skill\n')
    expect(readFileSync(join(backupPath, '.system', '.codex-system-skills.marker'), 'utf-8')).toBe(
      'original\n'
    )
  })

  it('recovers a missing skills destination after interruption without replacing the backup', () => {
    createBootstrapSkills()
    renameSync(skillsPath, backupPath)

    syncSystemCodexSkillsIntoManagedHome(accountHome)

    expect(readFileSync(join(skillsPath, 'sample-review', 'SKILL.md'), 'utf-8')).toBe(sharedSkill)
    expect(readFileSync(join(backupPath, '.system', '.codex-system-skills.marker'), 'utf-8')).toBe(
      'original\n'
    )
  })
})
