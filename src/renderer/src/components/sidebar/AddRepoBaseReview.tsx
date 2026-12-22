import { useCallback, useEffect, useRef, useState } from 'react'
import { BaseRefPicker } from '@/components/source-control/BaseRefPicker'
import { Button } from '@/components/ui/button'
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import {
  selectDetectedWorktreesByRepo,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { getRepoHostIdentity } from '../../../../shared/repository/repo-host-identity'
import { getRepoExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { BrowseAddedRepo } from './project-admission/dialog/add-repo-dialog-types'
import { suggestBrowseProjectBase } from './browse-project-base'

type BaseChoice = BrowseAddedRepo & {
  baseRef: string | undefined
  primaryRef: string | null
  loaded: boolean
  savedRef: string | undefined
}

function ProjectBaseChoice({
  choice,
  index,
  onChange,
  onDefault
}: {
  choice: BaseChoice
  index: number
  onChange: (index: number, ref: string | undefined) => void
  onDefault: (index: number, ref: string | null) => void
}) {
  const defaultResolved = useCallback(
    (ref: string | null) => onDefault(index, ref),
    [index, onDefault]
  )
  return (
    <fieldset className="min-w-0 space-y-2 border-b border-border pb-4 last:border-0 last:pb-0">
      <legend className="text-sm font-semibold">{choice.repo.displayName}</legend>
      <p className="break-all font-mono text-xs text-muted-foreground">{choice.selectedPath}</p>
      <BaseRefPicker
        repoId={choice.repo.id}
        hostId={getRepoExecutionHostId(choice.repo)}
        currentBaseRef={choice.baseRef}
        onSelect={(ref) => onChange(index, ref)}
        onUsePrimary={
          choice.primaryRef ? () => onChange(index, choice.primaryRef ?? undefined) : undefined
        }
        onDefaultResolved={defaultResolved}
        selectionDescription={
          choice.baseRef
            ? translate(
                'components.sidebar.AddRepoBaseReview.selection',
                'Selected for new worktrees'
              )
            : undefined
        }
      />
    </fieldset>
  )
}

/** Keep import-time choices local until the user confirms them. */
export function AddRepoBaseReview({
  projects,
  onComplete
}: {
  projects: BrowseAddedRepo[]
  onComplete: () => Promise<void>
}) {
  const updateRepo = useAppStore((state) => state.updateRepo)
  const [choices, setChoices] = useState<BaseChoice[]>(() => {
    const state = useAppStore.getState()
    const worktrees = selectWorktreesByRepo(state)
    const detected = selectDetectedWorktreesByRepo(state)
    return [
      ...new Map(projects.map((project) => [getRepoHostIdentity(project.repo), project])).values()
    ].map((project) => ({
      ...project,
      baseRef: suggestBrowseProjectBase(project, [
        ...(worktrees[project.repo.id] ?? []),
        ...(detected[project.repo.id]?.worktrees ?? [])
      ]),
      primaryRef: null,
      loaded: false,
      savedRef: project.repo.worktreeBaseRef
    }))
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const active = useRef(true)
  const title = useRef<HTMLHeadingElement>(null)
  const submitting = useRef(false)
  useEffect(() => {
    active.current = true
    title.current?.focus()
    return () => {
      active.current = false
    }
  }, [])
  const changeChoice = useCallback((index: number, ref: string | undefined) => {
    setChoices((current) =>
      current.map((choice, at) => (at === index ? { ...choice, baseRef: ref } : choice))
    )
  }, [])
  const resolveDefault = useCallback((index: number, ref: string | null) => {
    setChoices((current) =>
      current.map((choice, at) =>
        at === index
          ? {
              ...choice,
              baseRef: choice.baseRef ?? ref ?? undefined,
              primaryRef: ref,
              loaded: true
            }
          : choice
      )
    )
  }, [])
  const finish = async (save: boolean): Promise<void> => {
    if (submitting.current) {
      return
    }
    submitting.current = true
    setSaving(true)
    setError(null)
    try {
      if (save) {
        for (const [index, choice] of choices.entries()) {
          if (!active.current) {
            return
          }
          if (!choice.baseRef || choice.baseRef === choice.savedRef) {
            continue
          }
          const saved = await updateRepo(
            choice.repo.id,
            { worktreeBaseRef: choice.baseRef },
            { hostId: getRepoExecutionHostId(choice.repo) }
          )
          if (!active.current) {
            return
          }
          if (!saved) {
            setError(
              translate(
                'components.sidebar.AddRepoBaseReview.saveFailed',
                'Could not save the base for {{project}}. Try again or skip for now.',
                { project: choice.repo.displayName }
              )
            )
            return
          }
          setChoices((current) =>
            current.map((entry, at) =>
              at === index ? { ...entry, savedRef: choice.baseRef } : entry
            )
          )
        }
      }
      if (active.current) {
        await onComplete()
      }
    } catch {
      if (active.current) {
        setError(
          translate(
            'components.sidebar.AddRepoBaseReview.finishFailed',
            'Could not finish opening the project. Try again.'
          )
        )
      }
    } finally {
      submitting.current = false
      if (active.current) {
        setSaving(false)
      }
    }
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle ref={title} tabIndex={-1}>
          {translate('components.sidebar.AddRepoBaseReview.title', 'Default worktree base')}
        </DialogTitle>
        <DialogDescription>
          {translate(
            'components.sidebar.AddRepoBaseReview.description',
            'New worktrees will start from this branch. Your projects have been added.'
          )}
        </DialogDescription>
      </DialogHeader>
      <fieldset
        disabled={saving}
        className="min-h-0 max-h-[50vh] space-y-4 overflow-y-auto scrollbar-sleek"
      >
        <legend className="sr-only">
          {translate('components.sidebar.AddRepoBaseReview.title', 'Default worktree base')}
        </legend>
        {choices.map((choice, index) => (
          <ProjectBaseChoice
            key={getRepoHostIdentity(choice.repo)}
            choice={choice}
            index={index}
            onChange={changeChoice}
            onDefault={resolveDefault}
          />
        ))}
      </fieldset>
      {choices.some((choice) => !choice.loaded && !choice.baseRef) ? (
        <p role="status" className="text-xs text-muted-foreground">
          {translate(
            'components.sidebar.AddRepoBaseReview.loading',
            'Detecting the default branch...'
          )}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="ghost" disabled={saving} onClick={() => void finish(false)}>
          {translate('components.sidebar.AddRepoBaseReview.skip', 'Skip for now')}
        </Button>
        <Button
          disabled={saving || choices.some((choice) => !choice.baseRef)}
          onClick={() => void finish(true)}
        >
          {translate('components.sidebar.AddRepoBaseReview.continue', 'Continue')}
        </Button>
      </DialogFooter>
    </>
  )
}
