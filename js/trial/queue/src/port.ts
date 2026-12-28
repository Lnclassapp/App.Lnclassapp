// La file des copies rendues : ce que la page et le service worker branchent dessus.
import type { ExercisePack, PostedAnswer, RejectReason, SentCopy, SyncResult, TraceEvent } from "@lnclass/trial-contract"

/** Une copie gardée sur le téléphone. status « pending » : à envoyer. */
export type KeptCopy = SentCopy & {
  /** Le compte qui l'a rendue : jamais envoyée sous un autre compte (téléphone partagé). */
  student_public_id: string
  provisional_percent: number
  status: "pending" | "synced" | "rejected"
  reason: RejectReason | null
  server_percent: number | null
}

/**
 * Le rangement durable. `write` ne se résout qu'une fois les octets sur le disque (fsync), en remplaçant la copie de même
 * client_copy_id d'un seul tenant : après une coupure de courant, on relit l'ancienne version ou la nouvelle, jamais un reste.
 * `readAll` signale un enregistrement illisible par `corrupt` au lieu de le sauter en silence.
 */
export type CopyStore = {
  write(copy: KeptCopy): Promise<void>
  readAll(): Promise<{ copies: KeptCopy[]; corrupt: string[] }>
  /**
   * À fournir dès que deux contextes partagent le rangement (page et service worker) : relit la copie et la remplace dans UNE
   * transaction (IndexedDB : get puis put dans la même transaction « readwrite »), avec la même promesse de disque que `write`.
   * `change` reçoit la version rangée (null : aucune, ou illisible) et rend celle à écrire, ou null pour ne rien changer.
   * Sans elle, la file relit puis écrit : rien ne se perd, mais une copie envoyée peut redevenir « pending » un instant.
   */
  update?(id: string, change: (current: KeptCopy | null) => KeptCopy | null): Promise<void>
}

/**
 * L'envoi, au nom d'un compte. Rejette avec SendError ; ne traduit jamais un échec en réponse vide.
 * Il doit toujours finir (AbortSignal.timeout) : la file n'a pas de minuterie, un envoi qui pend la bloque.
 */
export type SendCopies = (studentId: string, copies: SentCopy[]) => Promise<SyncResult[]>

/** network : pas de réseau ou coupure, avant ou APRÈS que le serveur a tout écrit ; auth : 401 ; unreadable : réponse illisible. */
export class SendError extends Error {
  readonly code: string
  constructor(code: "network" | "auth" | "unreadable" | `http_${number}`) {
    super(code)
    this.name = "SendError"
    this.code = code
  }
}

/**
 * synced, rejected : copies rangées par cet envoi. pending : ce qui attend encore pour le compte connecté.
 * error : null, un code de SendError, ou
 * - account_changed : un autre compte est connecté, ici ou dans le cookie ; tout est gardé ;
 * - paused, locked, error : le serveur a répondu « plus tard » ; unanswered : il n'a rien dit d'une copie ;
 * - storage : le téléphone n'a pas pu lire (pending est alors le dernier compte connu) ou noter la réponse ;
 * - oversize : une copie dépasse à elle seule la taille d'un envoi ; corrupt : un enregistrement est illisible.
 */
export type FlushSummary = { synced: number; rejected: number; pending: number; error: string | null }

export type HandIn = {
  pack: ExercisePack
  answers: Record<string, PostedAnswer>
  provisional_percent: number
  started_at: string
  /** Fourni par la page de mesures ; sinon tiré au sort. Rendre deux fois le même id ne crée qu'une copie. */
  client_copy_id?: string
}

export type CopyQueue = {
  /** Écrit la copie sur le disque, trace « kept », puis lance un envoi sans l'attendre. Rejette si l'écriture échoue. */
  handIn(input: HandIn): Promise<KeptCopy>
  /**
   * Envoie les copies en attente du compte courant, par lots. Deux appels en même temps partagent le même envoi.
   * Ne rejette pas : un échec est dans `error`.
   */
  flush(): Promise<FlushSummary>
  /** Les copies du compte courant, la plus récente d'abord. */
  list(): Promise<KeptCopy[]>
  subscribe(listener: (summary: FlushSummary) => void): () => void
}

export type QueueOptions = {
  store: CopyStore
  send: SendCopies
  studentId: () => string | null
  trace: (event: TraceEvent) => void
  /** Un seul envoi à la fois entre la page et le service worker (Web Locks) ; par défaut, dans ce contexte seulement. */
  exclusive?: <T>(run: () => Promise<T>) => Promise<T>
  now?: () => Date
  uuid?: () => string
}

/** Fourni par ./index.ts : `createCopyQueue(options: QueueOptions): CopyQueue`. */
export type CreateCopyQueue = (options: QueueOptions) => CopyQueue
