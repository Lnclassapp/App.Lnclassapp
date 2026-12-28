// Ce que l'élève a ouvert, gardé par compte pour le relire sans réseau.
import type { ExercisePack, Home, Lesson } from "@lnclass/trial-contract"
import { ApiFailure } from "./api.ts"
import { phone } from "./db.ts"

export type ContentKinds = { home: Home; lesson: Lesson; pack: ExercisePack }

const key = (student: string, kind: keyof ContentKinds, id: string) => `${student}|${kind}|${id}`

export const saveContent = <K extends keyof ContentKinds>(student: string, kind: K, id: string, value: ContentKinds[K]): Promise<void> =>
  phone.put("content", key(student, kind, id), value)

export const readContent = async <K extends keyof ContentKinds>(student: string, kind: K, id: string): Promise<ContentKinds[K] | null> =>
  // La clé porte le type : seul saveContent écrit ici.
  ((await phone.get("content", key(student, kind, id))) as ContentKinds[K] | undefined) ?? null

export const forgetContent = (student: string): Promise<void> => phone.removeByPrefix("content", `${student}|`)

export type Loaded<T> =
  { state: "loading" } | { state: "ready"; data: T; fresh: boolean } | { state: "failed"; reason: "network" | "missing" | "error" }

export type Source<T> = { read: () => Promise<T | null>; fetch: () => Promise<T>; save: (value: T) => Promise<void> }

export const reasonOf = (error: unknown): "network" | "missing" | "error" => {
  if (!(error instanceof ApiFailure)) return "error"
  return error.kind === "network" || error.kind === "auth" ? "network" : error.status === 404 ? "missing" : "error"
}

/** Le téléphone d'abord, le réseau ensuite. Un échec du réseau ne retire jamais ce qui est déjà affiché. */
export async function load<T>(source: Source<T>, emit: (loaded: Loaded<T>) => void): Promise<void> {
  const request = source.fetch().then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  )
  let stored: T | null = null
  try {
    stored = await source.read()
  } catch (error) {
    console.warn("lecture du téléphone impossible", error)
  }
  if (stored !== null) emit({ state: "ready", data: stored, fresh: false })

  const reply = await request
  if ("error" in reply) {
    if (stored === null) emit({ state: "failed", reason: reasonOf(reply.error) })
    return
  }
  emit({ state: "ready", data: reply.value, fresh: true })
  try {
    await source.save(reply.value)
  } catch (error) {
    console.warn("page non gardée sur le téléphone", error)
  }
}
