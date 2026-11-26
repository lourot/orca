export type WorktreeReintegrationSnapshot = {
  childWorktreeId: string
  baseRef: string
  child: { path: string; ref: string; oid: string }
  parent: { path: string; ref: string; oid: string }
}

export type WorktreeReintegrationResult =
  | { status: 'updated' | 'up_to_date' }
  | {
      status: 'blocked' | 'rebase_restored' | 'rebase_recovery_needed' | 'parent_failed'
      detail: string
    }
