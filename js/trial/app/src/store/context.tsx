import { createContext, type ReactNode, useContext, useEffect, useState } from "react"
import type { ContentKinds, Loaded } from "../lib/content.ts"
import { load } from "../lib/content.ts"
import type { Identity } from "../lib/identity.ts"
import { useObservable } from "../lib/observable.ts"
import { browserPhone } from "./phone.ts"
import { createRuntime, type Runtime, type SessionState } from "./runtime.ts"

// Hors de React, un seul par page : deux files d'envoi se gêneraient. Au serveur du site, il ne démarre jamais et ne garde rien.
let shared: Runtime | null = null
let started = false
const sharedRuntime = (): Runtime => {
  shared ??= createRuntime({ phone: browserPhone() })
  return shared
}

const RuntimeContext = createContext<Runtime | null>(null)

export function RuntimeProvider({ children }: { children: ReactNode }) {
  const runtime = sharedRuntime()
  useEffect(() => {
    if (started) return
    started = true
    runtime.start().catch((error: unknown) => console.error("démarrage impossible", error))
  }, [runtime])
  return <RuntimeContext value={runtime}>{children}</RuntimeContext>
}

export function useRuntime(): Runtime {
  const runtime = useContext(RuntimeContext)
  if (!runtime) throw new Error("useRuntime hors de RuntimeProvider")
  return runtime
}

const LOADING: SessionState = { status: "loading" }
export const useSession = (): SessionState => useObservable(useRuntime().session, LOADING)

export function useStudent(): Identity {
  const state = useSession()
  if (state.status !== "signed-in") throw new Error("Écran réservé à un élève connecté")
  return { ...state.student, expired: state.expired }
}

/** Le téléphone d'abord, le réseau ensuite. */
export function useContent<K extends keyof ContentKinds>(kind: K, id: string): { loaded: Loaded<ContentKinds[K]>; reload: () => void } {
  const runtime = useRuntime()
  const [loaded, setLoaded] = useState<Loaded<ContentKinds[K]>>({ state: "loading" })
  const [attempt, setAttempt] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt relance la lecture
  useEffect(() => {
    let gone = false
    setLoaded({ state: "loading" })
    load(runtime.source(kind, id), (next) => !gone && setLoaded(next)).catch((error: unknown) => {
      console.error("lecture impossible", error)
      if (!gone) setLoaded({ state: "failed", reason: "error" })
    })
    return () => {
      gone = true
    }
  }, [runtime, kind, id, attempt])
  return { loaded, reload: () => setAttempt((count) => count + 1) }
}
