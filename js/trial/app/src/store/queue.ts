import type { CopyStore, CreateCopyQueue } from "@lnclass/trial-queue"
import { createCopyQueue, SendError } from "@lnclass/trial-queue"
import type { ApiClient } from "../lib/api.ts"
import { oneAtATime } from "../lib/channel.ts"
import { idbCopyStore } from "../lib/copy-store.ts"
import type { Identity } from "../lib/identity.ts"
import { trace } from "../lib/trace.ts"

export type QueueParts = {
  api: ApiClient
  /** L'élève connecté sur ce téléphone, même si le serveur a refusé son cookie : il peut encore rendre et revoir ses copies. */
  identity: () => Identity | null
  store?: CopyStore
  exclusive?: <T>(run: () => Promise<T>) => Promise<T>
  create?: CreateCopyQueue
}

/** La même file pour la page et pour le service worker : même base, même verrou, même envoi. */
export function openQueue({ api, identity, store = idbCopyStore(), exclusive = oneAtATime, create = createCopyQueue }: QueueParts) {
  return create({
    store,
    exclusive,
    trace,
    studentId: () => identity()?.public_id ?? null,
    send: async (studentId, copies) => {
      const who = identity()
      // Changé de compte ou cookie refusé depuis : rien ne part, les copies attendent.
      if (who?.public_id !== studentId || who.expired) throw new SendError("auth")
      return api.sendCopies(studentId, copies)
    },
  })
}
