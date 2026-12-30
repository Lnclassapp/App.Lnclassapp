// Le cœur de l'app, un seul par page : l'élève connecté, le réseau, la file des copies et ce qui la relance.
import { gradeCopy } from "@lnclass/grader"
import type { ExercisePack, Student } from "@lnclass/trial-contract"
import type { CopyQueue, KeptCopy } from "@lnclass/trial-queue"
import type { Answers } from "../lib/answers.ts"
import { type ApiClient, ApiFailure, createApi } from "../lib/api.ts"
import { type ContentKinds, forgetContent, readContent, type Source, saveContent } from "../lib/content.ts"
import { StorageError, type StorageFailure } from "../lib/db.ts"
import { onFreshPack, readDraft } from "../lib/drafts.ts"
import { type Identity, type IdentityStore, identityStore } from "../lib/identity.ts"
import { observable } from "../lib/observable.ts"
import { createJournal, type Journal } from "../measures/journal.ts"
import type { Phone } from "./phone.ts"
import { openQueue, type QueueParts } from "./queue.ts"

export type SessionState = { status: "loading" } | { status: "signed-out" } | { status: "signed-in"; student: Student; expired: boolean }
export type HandInRequest = { pack: ExercisePack; answers: Answers; started_at: string; client_copy_id: string }

export type RuntimeParts = {
  phone: Phone
  createApi?: typeof createApi
  identity?: IdentityStore
  journal?: Journal
  queue?: Pick<QueueParts, "create" | "exclusive" | "store">
}

const RETRY_MIN_MS = 5_000
const RETRY_MAX_MS = 60_000
const warn = (what: string) => (error: unknown) => console.warn(what, error)

export function createRuntime({
  phone,
  createApi: open = createApi,
  identity = identityStore(),
  journal = createJournal(),
  queue: parts = {},
}: RuntimeParts) {
  const session = observable<SessionState>({ status: "loading" })
  const online = observable(true)
  const copies = observable<KeptCopy[]>([])
  /** Le téléphone refuse d'écrire : l'élève doit le savoir avant de commencer une copie. */
  const storage = observable<StorageFailure | null>(null)

  const current = (): Identity | null => {
    const state = session.get()
    return state.status === "signed-in" ? { ...state.student, expired: state.expired } : null
  }
  const show = (who: Identity | null) =>
    session.set(
      who
        ? { status: "signed-in", student: { public_id: who.public_id, first_name: who.first_name }, expired: who.expired }
        : { status: "signed-out" },
    )
  const mustBeSignedIn = (): Identity => {
    const who = current()
    if (!who) throw new Error("Personne n'est connecté")
    return who
  }

  /** L'app marche même si le téléphone refuse d'écrire ; elle le dit. Seule une copie rendue exige une écriture réussie. */
  async function remember(write: Promise<void>): Promise<void> {
    try {
      await write
    } catch (error) {
      storage.set(error instanceof StorageError ? error.reason : "unavailable")
      console.warn("écriture impossible sur le téléphone", error)
    }
  }

  const api: ApiClient = open({ onReach: online.set, onExpired: () => void expire() })
  const queue: CopyQueue = openQueue({ ...parts, api, identity: current })

  async function expire() {
    const who = current()
    if (!who || who.expired) return
    show({ ...who, expired: true })
    await remember(identity.write({ ...who, expired: true }))
    phone.announce("session")
  }

  const refreshCopies = async () => {
    const who = current()
    if (!who) return copies.set([])
    const list = await queue.list()
    if (current()?.public_id === who.public_id) copies.set(list)
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  let delay = RETRY_MIN_MS

  function retry() {
    clearTimeout(timer)
    const who = current()
    if (who && !who.expired) queue.flush().catch(warn("envoi impossible"))
    else if (!who) finishSignOut().catch(warn("déconnexion non finie"))
  }

  queue.subscribe((summary) => {
    clearTimeout(timer)
    delay = summary.error === null ? RETRY_MIN_MS : Math.min(delay * 2, RETRY_MAX_MS)
    // L'événement « online » manque souvent sur Android : on réessaie aussi à la montre, écran allumé.
    if (summary.pending > 0 && summary.error !== "auth") timer = setTimeout(() => phone.visible() && retry(), delay)
    if (summary.error === "network") phone.registerSync().catch(warn("envoi en arrière-plan indisponible"))
    phone.announce("copies")
    refreshCopies().catch(warn("copies illisibles"))
  })

  async function handIn({ pack, answers, started_at, client_copy_id }: HandInRequest): Promise<KeptCopy> {
    const provisional_percent = gradeCopy(pack.questions, answers).percent
    const entry = await journal.begin(mustBeSignedIn().public_id, client_copy_id)
    const kept = await queue.handIn({ pack, answers, provisional_percent, started_at, client_copy_id })
    // La copie est sur le disque : plus rien, ci-dessous, ne doit la faire passer pour perdue.
    await journal.kept(entry).catch(warn("journal de l'essai non écrit"))
    phone.registerSync().catch(warn("envoi en arrière-plan indisponible"))
    phone.askToPersist().catch(warn("stockage durable non demandé"))
    await refreshCopies().catch(warn("copies illisibles"))
    return kept
  }

  function source<K extends keyof ContentKinds>(kind: K, id: string): Source<ContentKinds[K]> {
    const student = mustBeSignedIn().public_id
    const requests: { [Kind in keyof ContentKinds]: () => Promise<ContentKinds[Kind]> } = {
      home: api.home,
      lesson: () => api.lesson(id),
      pack: () => api.pack(id),
    }
    return {
      read: () => readContent(student, kind, id),
      fetch: requests[kind],
      // La réponse d'un compte parti entre-temps n'est pas gardée.
      save: async (value) => (current()?.public_id === student ? saveContent(student, kind, id, value) : undefined),
    }
  }

  /** L'exercice d'une leçon ouverte se garde avec elle : l'élève peut le faire sans réseau, même sans l'avoir ouvert. */
  async function keepPackOf(exercise: string): Promise<void> {
    const wanted = source("pack", exercise)
    const [fresh, draft] = await Promise.all([wanted.fetch(), readDraft(mustBeSignedIn().public_id, exercise)])
    // « keep » : une copie commencée tient à l'ordre de l'ancien paquet. « restart » : l'écran de l'exercice le dira.
    if (!draft || onFreshPack(draft, fresh) !== "keep") await wanted.save(fresh)
  }

  let finishing: Promise<void> | null = null

  /** Dit au serveur une déconnexion faite sans réseau : d'ici là, le cookie reste bon sur ce téléphone. */
  function finishSignOut(): Promise<void> {
    finishing ??= (async () => {
      if (current() || !(await identity.readSigningOut())) return
      try {
        await api.signOut()
      } catch (error) {
        // auth : le serveur ne connaît déjà plus ce cookie, il n'y a plus rien à lui dire.
        if (!(error instanceof ApiFailure) || error.kind !== "auth") throw error
      }
      await identity.writeSigningOut(false)
    })().finally(() => {
      finishing = null
    })
    return finishing
  }

  async function signIn(contact: string, pin: string): Promise<void> {
    // Le cookie change à la réponse : aucune requête de l'ancien compte ne doit partir ou finir avec le nouveau.
    await api.cutOff()
    await finishing?.catch(() => undefined)
    const previous = current()
    const { student } = await api.signIn(contact, pin)
    if (previous && previous.public_id !== student.public_id) await remember(forgetContent(previous.public_id))
    const who = { ...student, expired: false }
    await remember(identity.write(who))
    await remember(identity.writeSigningOut(false))
    show(who)
    phone.announce("session")
    await refreshCopies().catch(warn("copies illisibles"))
    retry()
  }

  /** Oublie le compte et ses pages, jamais ses copies ni ses brouillons : ils l'attendent à sa prochaine connexion. */
  async function signOut(): Promise<void> {
    const leaving = current()
    if (!leaving) return
    clearTimeout(timer)
    await api.cutOff()
    await remember(identity.writeSigningOut(true))
    await remember(identity.clear())
    show(null)
    copies.set([])
    phone.announce("session")
    await remember(forgetContent(leaving.public_id))
    finishSignOut().catch(warn("déconnexion à redire au serveur au retour du réseau"))
  }

  /** Un autre onglet a changé d'élève : cette page suit, sinon elle mêlerait deux comptes. */
  async function follow(): Promise<void> {
    const before = current()
    const saved = await identity.read()
    if (saved?.public_id === before?.public_id && saved?.expired === before?.expired) return
    if (saved?.public_id !== before?.public_id) await api.cutOff()
    show(saved)
    await refreshCopies()
    retry()
  }

  return {
    session,
    online,
    copies,
    storage,
    api,
    journal,
    handIn,
    retry,
    source,
    keepPackOf,
    refreshCopies,
    signIn,
    signOut,
    /** Essaie d'envoyer, puis dit combien de copies attendent encore. */
    prepareSignOut: async (): Promise<number> => (await queue.flush()).pending,
    listCopies: () => queue.list(),
    flush: () => queue.flush(),

    async start(): Promise<void> {
      online.set(phone.connected())
      try {
        show(await identity.read())
      } catch (error) {
        storage.set(error instanceof StorageError ? error.reason : "unavailable")
        console.warn("élève connecté illisible", error)
        show(null)
      }
      phone.listen({
        onNetwork(connected) {
          online.set(connected)
          if (connected) retry()
        },
        onResume: retry,
        onSignal: (signal) => void (signal === "session" ? follow() : refreshCopies()).catch(warn("suivi des autres onglets impossible")),
      })
      // L'accueil n'attend pas la suite : c'est lui qui se mesure au démarrage.
      refreshCopies().catch(warn("copies illisibles"))
      retry()
    },
  }
}

export type Runtime = ReturnType<typeof createRuntime>
