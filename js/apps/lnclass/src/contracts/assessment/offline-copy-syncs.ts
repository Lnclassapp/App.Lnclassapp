import { z } from "zod"

/** POST /offline_copies. Une autre forme que la liste attendue vaut 422, jugée par la route. */
export const offlineCopiesBody = z.looseObject({ copies: z.unknown().optional() })

export type SyncRejection =
  | "wrong_owner"
  | "expired"
  | "stale"
  | "paused"
  | "locked"
  | "forbidden"
  | "invalid"
  /** Une panne sur cette copie seule : l'appareil la retente. */
  | "error"

export type SyncResult =
  | {
      readonly client_copy_id: string | null
      readonly status: "synced" | "already_synced"
      readonly percent: number | null
      readonly url: string
    }
  | { readonly client_copy_id: string | null; readonly status: "rejected"; readonly reason: SyncRejection }

export type SyncResults = { readonly results: readonly SyncResult[] }
