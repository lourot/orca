import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync
} from 'node:fs'
import { join } from 'node:path'
import { observe } from '../codex-path-observation'
import { markCopiedResource } from './codex-managed-home-resource-copy-marker'

/** Only Codex's generated bootstrap folder may be replaced without merging local skills. */
function isBootstrapSkillsDirectory(skillsPath: string): boolean {
  if (!lstatSync(skillsPath).isDirectory()) {
    return false
  }
  const names = readdirSync(skillsPath)
  const marker = observe(() =>
    lstatSync(join(skillsPath, '.system', '.codex-system-skills.marker'))
  )
  return (
    names.length === 0 ||
    (names.length === 1 &&
      names[0] === '.system' &&
      lstatSync(join(skillsPath, '.system')).isDirectory() &&
      marker.kind === 'present' &&
      marker.value.isFile())
  )
}

/** Retain one original bootstrap folder while installing the normal shared-skills mirror. */
export function repairCodexBootstrapSkills(
  systemSkillsPath: string,
  managedHomePath: string,
  install: (stagingHomePath: string) => void
): void {
  const skillsPath = join(managedHomePath, 'skills')
  const backupPath = join(managedHomePath, '.orca-skills-before-mirror')
  const stagingHomePath = join(managedHomePath, '.orca-skills-mirror')
  let stagingCreated = false
  let originalMoved = false
  try {
    readdirSync(systemSkillsPath)
    if (
      realpathSync(systemSkillsPath) === realpathSync(skillsPath) ||
      !isBootstrapSkillsDirectory(skillsPath)
    ) {
      return
    }
    if (observe(() => lstatSync(backupPath)).kind !== 'absent') {
      console.warn('[codex-home] Skills repair skipped; the retained-original path is unavailable.')
      return
    }
    mkdirSync(stagingHomePath)
    stagingCreated = true
    install(stagingHomePath)
    const stagedSkillsPath = join(stagingHomePath, 'skills')
    const stagedSkills = lstatSync(stagedSkillsPath)
    if (
      !isBootstrapSkillsDirectory(skillsPath) ||
      observe(() => lstatSync(backupPath)).kind !== 'absent'
    ) {
      return
    }
    renameSync(skillsPath, backupPath)
    originalMoved = true
    if (stagedSkills.isSymbolicLink()) {
      // Creating the link exclusively preserves a destination created by a concurrent Codex.
      symlinkSync(
        readlinkSync(stagedSkillsPath),
        skillsPath,
        process.platform === 'win32' ? 'junction' : undefined
      )
    } else {
      renameSync(stagedSkillsPath, skillsPath)
      markCopiedResource(managedHomePath, 'skills', systemSkillsPath)
    }
  } catch (error) {
    console.warn('[codex-home] Failed to repair bootstrap skills:', error)
  } finally {
    if (originalMoved && observe(() => lstatSync(skillsPath)).kind === 'absent') {
      try {
        renameSync(backupPath, skillsPath)
      } catch (error) {
        console.warn('[codex-home] Failed to restore retained bootstrap skills:', error)
      }
    }
    if (stagingCreated) {
      try {
        rmSync(stagingHomePath, { recursive: true, force: true })
      } catch (error) {
        console.warn('[codex-home] Failed to remove skills repair staging directory:', error)
      }
    }
  }
}
