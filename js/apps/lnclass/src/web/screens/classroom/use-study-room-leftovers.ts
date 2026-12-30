import { useEffect, useState } from "react"
import { store } from "#web/lib/storage.ts"
import { readDraft } from "./use-study-room-copy.ts"

/** Vrai si la copie gardée sur cet appareil n'est jamais partie avant l'échéance ; le brouillon est ensuite effacé. */
export function useStudyRoomLeftovers(storageKey: string): boolean {
  const [left, setLeft] = useState(false)
  useEffect(() => {
    if (readDraft(storageKey)?.unsynced) setLeft(true)
    store("local", storageKey, null)
  }, [storageKey])
  return left
}
