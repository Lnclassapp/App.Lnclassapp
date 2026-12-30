// Un exercice ouvert : le paquet, le brouillon, et ce qui les accorde quand le serveur rend un paquet plus récent.
import type { ExercisePack, PostedAnswer } from "@lnclass/trial-contract"
import type { KeptCopy } from "@lnclass/trial-queue"
import { reasonOf } from "../lib/content.ts"
import { StorageError, type StorageFailure } from "../lib/db.ts"
import { type Draft, deleteDraft, draftSaver, fits, newDraft, onFreshPack, readDraft, saveDraft } from "../lib/drafts.ts"
import { observable } from "../lib/observable.ts"
import type { Runtime } from "./runtime.ts"

export type ExerciseState =
  | { status: "loading" }
  | { status: "failed"; reason: "network" | "missing" | "error" }
  | {
      status: "ready"
      pack: ExercisePack
      draft: Draft
      /** L'exercice a changé au serveur : la copie commencée a été remise à zéro. */
      restarted: boolean
      /** Le téléphone n'a pas pu garder la dernière réponse. */
      unsaved: boolean
    }

export function openExercise(runtime: Runtime, exercise: string) {
  const state = observable<ExerciseState>({ status: "loading" })
  const session = runtime.session.get()
  if (session.status !== "signed-in") throw new Error("Écran réservé à un élève connecté")
  const student = session.student.public_id
  const source = runtime.source("pack", exercise)
  let handingIn = false

  const ready = () => {
    const now = state.get()
    return now.status === "ready" ? now : null
  }

  const saver = draftSaver(
    (draft) => saveDraft(student, exercise, draft),
    (error) => {
      if (error) console.warn("brouillon non gardé", error)
      const now = ready()
      if (now && now.unsaved !== (error !== null)) state.set({ ...now, unsaved: error !== null })
    },
  )

  async function savedDraft(pack: ExercisePack): Promise<Draft | null> {
    const draft = await readDraft(student, exercise)
    if (!draft || !fits(draft, pack)) return null
    // App tuée entre « copie écrite » et « brouillon effacé » : cette copie est déjà rendue.
    const handedIn = (await runtime.listCopies()).some((copy) => copy.client_copy_id === draft.client_copy_id)
    return handedIn ? null : draft
  }

  const orNull = <T>(reading: Promise<T | null>): Promise<T | null> =>
    reading.catch((error: unknown) => {
      console.warn("lecture du téléphone impossible", error)
      return null
    })

  async function show(pack: ExercisePack, restarted = false) {
    const draft = restarted ? null : await orNull(savedDraft(pack))
    state.set({ status: "ready", pack, draft: draft ?? newDraft(pack), restarted, unsaved: false })
  }

  async function receive(fresh: ExercisePack) {
    const now = ready()
    if (handingIn) return
    if (!now) await show(fresh)
    else {
      const verdict = onFreshPack(now.draft, fresh)
      if (verdict === "keep") return
      if (verdict === "swap") state.set({ ...now, pack: fresh })
      else await show(fresh, now.draft.touched)
    }
    await source.save(fresh).catch((error: unknown) => console.warn("exercice non gardé sur le téléphone", error))
  }

  async function load(): Promise<void> {
    const request = source.fetch().then(
      (pack) => ({ pack }),
      (error: unknown) => ({ error }),
    )
    const stored = await orNull(source.read())
    if (stored) await show(stored)
    const reply = await request
    if ("pack" in reply) return receive(reply.pack)
    if (!stored) state.set({ status: "failed", reason: reasonOf(reply.error) })
  }

  return {
    state,
    load,

    answer(question: number, value: PostedAnswer): void {
      const now = ready()
      if (!now || handingIn) return
      const draft = { ...now.draft, touched: true, answers: { ...now.draft.answers, [String(question)]: value } }
      state.set({ ...now, draft })
      saver.push(draft)
    },

    /** Résolu quand la copie est écrite sur le disque. Rejette avec StorageError sinon : la copie n'est PAS rendue. */
    async handIn(): Promise<KeptCopy> {
      const now = ready()
      if (!now) throw new Error("Aucun exercice à rendre")
      handingIn = true
      try {
        const { client_copy_id, started_at, answers } = now.draft
        const kept = await runtime.handIn({ pack: now.pack, client_copy_id, started_at, answers })
        await saver.settle()
        await deleteDraft(student, exercise).catch((error: unknown) => console.warn("brouillon non effacé", error))
        return kept
      } finally {
        handingIn = false
      }
    },
  }
}

export type OpenExercise = ReturnType<typeof openExercise>

export const storageReason = (error: unknown): StorageFailure => (error instanceof StorageError ? error.reason : "unavailable")
