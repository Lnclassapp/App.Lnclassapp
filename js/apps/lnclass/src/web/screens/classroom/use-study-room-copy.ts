import { type RefObject, useEffect, useRef, useState } from "react"
import { studyRoomAnswersOf } from "#contracts/classroom/study-room-answers.ts"
import type { StudyRoomSaveReply } from "#contracts/classroom/study-room-copies.ts"
import texts from "#i18n/generated/study_room_composition.ts"
import { scope } from "#i18n/index.ts"
import { callApi, ScreenError } from "#web/lib/api.ts"
import { readStored, store } from "#web/lib/storage.ts"
import { studyRoomDuration } from "./study-room-helper.ts"

const t = scope(texts, "classroom.study_room_copies.show")
const DEBOUNCE = 600
const AWAY_MIN = 2000
const REMINDER_VISIBLE = 10_000
const MAX_RESENDS = 3

/** Les champs tels que le formulaire les nomme : `answers[q1]`, `answers[q1][]`, `answers[q1][o1]`. */
type Entries = [name: string, value: string][]
type Draft = { revision: number; entries: Entries; unsynced: boolean }
type Shown = { status: string; reminder: string | null; left: number; done: number }
type Options = {
  form: HTMLFormElement
  /** L'adresse de la copie, sans `/api`, et celle de la séance. */
  path: string
  sessionPath: string
  storageKey: string
  remaining: number
  revision: number
  show(change: Partial<Shown>): void
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const fieldsOf = (root: ParentNode): Field[] => [...root.querySelectorAll<Field>("input, textarea, select")]
const isTick = (field: Field): field is HTMLInputElement =>
  field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")
const isAnswered = (question: Element): boolean =>
  fieldsOf(question).some((field) => (isTick(field) ? field.checked : field.value.trim() !== ""))

/** La copie d'une séance : enregistrée après chaque saisie, gardée sur l'appareil sans réseau, renvoyée au retour (ADR-0153). */
class CopySync {
  readonly #options: Options
  #revision: number
  #deadline: number
  #acked: string
  #hiddenAt: number | null = null
  #leaving = false
  #allowed = false
  #pending: ReturnType<typeof setTimeout> | undefined
  #reminder: ReturnType<typeof setTimeout> | undefined
  #clock: ReturnType<typeof setInterval> | undefined

  constructor(options: Options) {
    this.#options = options
    this.#revision = options.revision
    this.#deadline = performance.now() + options.remaining * 1000
    this.#acked = JSON.stringify(this.#entries())
  }

  connect(): () => void {
    this.#restoreDraft()
    this.#updateProgress()
    this.#tick()
    if (!this.#leaving) this.#clock = setInterval(() => this.#tick(), 1000)
    const onVisibility = () => this.#visibilityChanged()
    const onOnline = () => this.#flush()
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("online", onOnline)
    return () => {
      clearInterval(this.#clock)
      clearTimeout(this.#pending)
      clearTimeout(this.#reminder)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("online", onOnline)
    }
  }

  changed(): void {
    this.#updateProgress()
    this.#say(t(".status_saving"))
    clearTimeout(this.#pending)
    this.#pending = setTimeout(() => void this.#save(), DEBOUNCE)
  }

  saveNow(): void {
    clearTimeout(this.#pending)
    void this.#save()
  }

  /** Un lien du sujet qu'on ouvre depuis la copie n'est pas une sortie à signaler. */
  allowLeave(): void {
    this.#allowed = true
  }

  dismissReminder(): void {
    this.#options.show({ reminder: null })
  }

  #entries(): Entries {
    const entries: Entries = []
    for (const [name, value] of new FormData(this.#options.form)) if (name.startsWith("answers[")) entries.push([name, String(value)])
    return entries
  }

  async #save(): Promise<void> {
    this.#revision += 1
    const entries = this.#entries()
    this.#writeDraft(entries, true)
    if (!navigator.onLine) return this.#say(t(".status_device"))
    await this.#send(entries, this.#revision)
  }

  /**
   * La version la plus récente gagne côté serveur. S'il ignore la version (stored: false) alors que le contenu diffère de ce qu'il a
   * reçu, on reprend la sienne et on renvoie la suivante : « enregistrée » ne se lit que si le serveur a vraiment pris le contenu.
   */
  async #send(entries: Entries, revision: number, attempt = 0): Promise<void> {
    const body = JSON.stringify({ revision, answers: studyRoomAnswersOf(entries) })
    let reply: Awaited<ReturnType<typeof callApi>>
    try {
      reply = await callApi(this.#options.path, { method: "patch", body })
    } catch (error) {
      if (error instanceof ScreenError || error instanceof SyntaxError) return this.#say(t(".status_device"))
      throw error
    }
    const { status, ok } = reply
    if (status === 409) return this.#leave(t(".closing"))
    if (status === 403) return this.#leave(t(".status_removed"))
    if (status === 404 || status === 422) {
      // Refus définitif : on le dit, et le brouillon n'est plus à renvoyer.
      this.#writeDraft(entries, false)
      return this.#say(t(".status_rejected"))
    }
    const saved = reply.body as StudyRoomSaveReply | null
    if (!ok || saved?.status !== "saved") return this.#say(t(".status_device"))

    this.#deadline = performance.now() + saved.remaining * 1000
    const key = JSON.stringify(entries)
    if (!saved.stored && key !== this.#acked) {
      if (attempt >= MAX_RESENDS) return this.#say(t(".status_device"))
      this.#revision = saved.revision + 1
      this.#writeDraft(entries, true)
      return this.#send(entries, this.#revision, attempt + 1)
    }
    this.#acked = key
    if (saved.revision >= this.#revision) this.#writeDraft(entries, false)
    this.#say(t(".status_saved"))
  }

  #flush(): void {
    const draft = this.#readDraft()
    if (draft?.unsynced && draft.revision >= this.#revision) void this.#send(draft.entries, draft.revision)
  }

  #visibilityChanged(): void {
    if (document.visibilityState === "hidden") {
      this.#hiddenAt = this.#allowed ? null : Date.now()
      this.#allowed = false
      return
    }
    const away = this.#hiddenAt === null ? 0 : Date.now() - this.#hiddenAt
    this.#hiddenAt = null
    if (away >= AWAY_MIN) this.#remind()
    // Le serveur redit l'heure et sa version ; renvoyer la version courante est sans effet s'il l'a déjà.
    if (navigator.onLine) void this.#send(this.#entries(), this.#revision)
  }

  #remind(): void {
    this.#options.show({ reminder: t(".reminder", { time: studyRoomDuration(this.#left()) }) })
    clearTimeout(this.#reminder)
    this.#reminder = setTimeout(() => this.dismissReminder(), REMINDER_VISIBLE)
  }

  #left(): number {
    return Math.max(0, (this.#deadline - performance.now()) / 1000)
  }

  #tick(): void {
    const left = this.#left()
    this.#options.show({ left })
    if (left <= 0 && !this.#leaving) this.#leave(t(".closing"))
  }

  #leave(why: string): void {
    this.#leaving = true
    clearInterval(this.#clock)
    this.#say(why)
    window.location.assign(this.#options.sessionPath)
  }

  #updateProgress(): void {
    this.#options.show({ done: [...this.#options.form.querySelectorAll("[data-question]")].filter(isAnswered).length })
  }

  #say(status: string): void {
    this.#options.show({ status })
  }

  #writeDraft(entries: Entries, unsynced: boolean): void {
    store("local", this.#options.storageKey, JSON.stringify({ revision: this.#revision, entries, unsynced } satisfies Draft))
  }

  #readDraft(): Draft | null {
    return readDraft(this.#options.storageKey)
  }

  #restoreDraft(): void {
    const draft = this.#readDraft()
    if (!draft?.unsynced || draft.revision <= this.#revision) return
    this.#fill(draft.entries)
    this.#revision = draft.revision
    this.#say(t(".status_device"))
    if (navigator.onLine) this.#flush()
  }

  #fill(entries: Entries): void {
    const used = new Map<string, number>()
    for (const field of fieldsOf(this.#options.form)) {
      if (!field.name.startsWith("answers[")) continue
      const values = entries.filter(([name]) => name === field.name).map(([, value]) => value)
      if (isTick(field)) {
        field.checked = values.includes(field.value)
        continue
      }
      const index = used.get(field.name) ?? 0
      used.set(field.name, index + 1)
      field.value = values[index] ?? ""
    }
  }
}

/** Le brouillon gardé sur l'appareil ; un contenu illisible vaut « rien de gardé ». */
export function readDraft(storageKey: string): Draft | null {
  const raw = readStored("local", storageKey)
  if (raw === null) return null
  try {
    return JSON.parse(raw) as Draft | null
  } catch (error) {
    console.warn("brouillon illisible", error)
    return null
  }
}

/**
 * Une page de Rails ouverte pendant la bascule a pu laisser son brouillon sous sa propre clé : il passe sous la nôtre s'il attend encore
 * et s'il est le plus récent. L'ancienne clé part d'abord, pour qu'un stockage plein ait la place ; si la nôtre est refusée, elle revient.
 */
export function adoptRailsDraft(storageKey: string, railsKey: string): void {
  const raw = readStored("local", railsKey)
  const draft = readDraft(railsKey)
  if (raw === null) return
  store("local", railsKey, null)
  if (!draft?.unsynced || draft.revision <= (readDraft(storageKey)?.revision ?? -1)) return
  store("local", storageKey, raw)
  if (readStored("local", storageKey) !== raw) store("local", railsKey, raw)
}

type Given = Omit<Options, "form" | "show"> & {
  railsDraftKey: string

  /** Le nombre de questions déjà répondues, pour le premier affichage. */
  done: number
}
export type StudyRoomCopy = Shown & {
  form: RefObject<HTMLFormElement | null>
  changed(): void
  saveNow(): void
  allowLeave(): void
  dismissReminder(): void
}

export function useStudyRoomCopy({ done, ...given }: Given): StudyRoomCopy {
  const { path, sessionPath, storageKey, railsDraftKey } = given
  const form = useRef<HTMLFormElement>(null)
  const sync = useRef<CopySync | null>(null)
  // Une relecture de la page ne recommence pas la copie en cours : seuls comptent l'heure et la version de l'arrivée.
  const arrival = useRef(given)
  const [shown, setShown] = useState<Shown>({ status: "", reminder: null, left: given.remaining, done })

  useEffect(() => {
    if (!form.current) return
    const { remaining, revision } = arrival.current
    adoptRailsDraft(storageKey, railsDraftKey)
    const show = (change: Partial<Shown>) => setShown((before) => ({ ...before, ...change }))
    const current = new CopySync({ form: form.current, path, sessionPath, storageKey, remaining, revision, show })
    sync.current = current
    return current.connect()
  }, [path, sessionPath, storageKey, railsDraftKey])

  return {
    ...shown,
    form,
    changed: () => sync.current?.changed(),
    saveNow: () => sync.current?.saveNow(),
    allowLeave: () => sync.current?.allowLeave(),
    dismissReminder: () => sync.current?.dismissReminder(),
  }
}
