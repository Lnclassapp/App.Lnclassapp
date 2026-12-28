// Contrat de l'essai (phase 0) : ce que se disent la PWA, son service worker et l'API, servis par la même adresse.
// Jetable, sauf la forme des copies : c'est celle de Rails (POST /offline_copies, ADR-0133 §4.5).

/** Une proposition du paquet. Son rang dans `answers` tient lieu d'identifiant. */
export type PackAnswer = {
  position: number
  content: string
  match_content: string | null
  correct: boolean
  blank: number
}

export type QuestionKind = "choice" | "ordering" | "matching" | "select" | "fill_blank" | "numeric" | "written" | "notebook"

/** Une question du paquet, telle que Rails la sert (même forme que test/fixtures/files/offline/grading_cases.json). */
export type PackQuestion = {
  id: number
  question_type: string
  kind: QuestionKind
  /** HTML sûr, formules déjà rendues par le serveur (KaTeX) : le téléphone ne charge pas KaTeX. */
  content: string
  explanation: string | null
  /** Décimal en texte : "1.0". */
  points: string
  unit: string | null
  numeric_tolerance: string | null
  answers: PackAnswer[]
  /** Ordre d'affichage : rangs dans `answers`. */
  display: number[]
  /** Figure à dessiner sous l'énoncé (lib/figures), ou null. */
  figure: Figure | null
}

export type Figure = { type: string; alt: string; spec: Record<string, unknown> }

/** Ce que l'élève répond à une question : les champs que Rails lit (CopyInput). */
export type PostedAnswer = { display_order?: string[]; response_text?: string; blanks?: Record<string, string> }

export type ExercisePack = {
  exercise_public_id: string
  title: string
  subject: string
  questions: PackQuestion[]
  digest: string
  pack_token: string
  issued_at: string
}

/** Les seuls champs qui partent au serveur : jamais la note du téléphone. */
export type SentCopy = {
  /** UUID v4 tiré sur le téléphone : un second envoi rend already_synced. */
  client_copy_id: string
  exercise_public_id: string
  pack_token: string
  started_at: string
  submitted_at: string
  answers: Record<string, PostedAnswer>
}

export type RejectReason = "wrong_owner" | "expired" | "stale" | "paused" | "locked" | "forbidden" | "invalid" | "error"

export type SyncResult =
  | { client_copy_id: string; status: "synced" | "already_synced"; percent: number }
  | { client_copy_id: string; status: "rejected"; reason: RejectReason }

/** Ces refus ne sont pas définitifs : la copie reste en attente sur le téléphone. */
export const RETRYABLE: readonly RejectReason[] = ["paused", "locked", "error"]

export const MAX_COPIES_PER_SEND = 20
export const MAX_SEND_BYTES = 256 * 1024

export type Student = { public_id: string; first_name: string }
export type LessonCard = { public_id: string; title: string; subject: string; level: string; minutes: number; exercise_public_id: string }
export type Home = { student: Student; lessons: LessonCard[] }
/** html : formules déjà rendues par le serveur. */
export type Lesson = LessonCard & { html: string }
export type ServerCopy = { client_copy_id: string; exercise_public_id: string; percent: number; submitted_at: string; received_at: string }

/**
 * Les routes, sous /api/v1. La session est un cookie HttpOnly, Secure, SameSite=Lax : la page ne voit jamais le jeton.
 * Toute écriture exige un en-tête Origin (ou Sec-Fetch-Site) de la même adresse ; pas de CORS.
 */
export type Api = {
  "POST /session": { body: { contact: string; pin: string }; reply: { student: Student } } // 401 invalid, 429 rate_limited
  "DELETE /session": { reply: null } // 204, jeton révoqué en base
  "GET /home": { reply: Home }
  "GET /lessons/:public_id": { reply: Lesson }
  "GET /exercises/:public_id/pack": { reply: ExercisePack }
  // 401, 413 too_large, 422 invalid, 429 rate_limited
  "POST /offline_copies": { body: { student_public_id: string; copies: SentCopy[] }; reply: { results: SyncResult[] } }
  "GET /copies": { reply: { copies: ServerCopy[] } }
  "POST /reports": { body: TrialReport; reply: null } // 204, les mesures faites sur le téléphone
}
export type ApiError = { error: string }

/**
 * `student_public_id` dans l'envoi : le compte dont la file part. Le serveur refuse tout le lot (409 account_changed) si le
 * cookie est celui d'un autre élève : sur un téléphone partagé, la session peut changer entre la lecture et l'envoi.
 */
export const ACCOUNT_CHANGED = "account_changed"

export type TraceEvent =
  /** L'accueil est peint et touchable. ms : depuis le début de la navigation. from_worker : page servie par le service worker. */
  | { event: "ready"; screen: "home" | "login"; signed_in: boolean; offline: boolean; ms: number; from_worker: boolean }
  /** La copie est écrite sur le disque : à partir d'ici, elle est promise à l'élève (« Copie rendue »). */
  | { event: "kept"; id: string }
  | { event: "synced"; id: string; percent: number }
  | { event: "rejected"; id: string; reason: RejectReason }
  /** Émis au démarrage et après chaque envoi. error : null, ou le premier échec (network, auth, http_500…). */
  | { event: "queue"; pending: number; error: string | null }

/** Ce que la page « Mesures » du téléphone envoie. Rien sur la personne : ni contact, ni nom, ni adresse IP gardée. */
export type TrialReport = {
  /** Tiré au sort sur le téléphone, pour ranger les rapports d'un même appareil. */
  device_id: string
  taken_at: string
  device: { user_agent: string; memory_gb: number | null; cores: number | null; screen: string; standalone: boolean }
  launches: { ms: number; offline: boolean; from_worker: boolean; at: string }[]
  frames: { gesture: "scroll" | "drag"; frames: number; under_33ms: number; worst_ms: number }[]
  copies: { kept: number; on_server: number; lost: string[]; duplicated: string[]; waiting: number }
}

/** Critères de la feuille de route, phase 0. */
export const CRITERIA = { launch_median_ms: 5000, launches: 10, smooth_frame_ms: 33, smooth_share: 0.9, lost_copies: 0 } as const

/** Compte fictif de l'essai en local et en test. En ligne, les PIN viennent de l'environnement, jamais du dépôt. */
export const TRIAL_ACCOUNT = { contact: "0700000001", pin: "2580" } as const
export const TRIAL_API_PORT = 4100
