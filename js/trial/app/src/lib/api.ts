import { ACCOUNT_CHANGED, type Api, type SentCopy, type SyncResult, type TrialReport } from "@lnclass/trial-contract"
import { SendError } from "@lnclass/trial-queue"

const TIMEOUT_MS = 20_000
const CUT_OFF = "cut-off"

/** network : rien n'est arrivé, ou la réponse s'est perdue ; unreadable : réponse 2xx illisible ; http : refus du serveur. */
export class ApiFailure extends Error {
  readonly kind: "network" | "auth" | "unreadable" | "http"
  readonly status: number
  constructor(kind: ApiFailure["kind"], status = 0) {
    super(status ? `${kind} ${status}` : kind)
    this.name = "ApiFailure"
    this.kind = kind
    this.status = status
  }
}

export type ApiOptions = {
  fetch?: typeof fetch
  /** Appelé après chaque requête : le serveur a répondu, ou non. */
  onReach?: (reached: boolean) => void
  /** Le cookie est refusé (401), ou c'est celui d'un autre élève (409). */
  onExpired?: () => void
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiFailure("unreadable")
  }
}

const isAccountChanged = (status: number, text: string) => status === 409 && text.includes(ACCOUNT_CHANGED)

export function createApi({ fetch: send = (input, init) => fetch(input, init), onReach, onExpired }: ApiOptions = {}) {
  const running = new Map<Promise<unknown>, AbortController>()

  async function call({ signal }: AbortController, method: string, path: string, body?: unknown): Promise<unknown> {
    let status: number
    let text: string
    try {
      const response = await send(`/api/v1${path}`, {
        method,
        signal,
        cache: "no-store",
        credentials: "same-origin",
        ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      })
      status = response.status
      text = await response.text()
    } catch {
      if (signal.reason !== CUT_OFF) onReach?.(false)
      throw new ApiFailure("network")
    }
    // Le relais (Caddy) répond 502 à 504 quand le serveur est éteint : pour l'élève, c'est la même chose que pas de réseau.
    const reached = status < 502 || status > 504
    onReach?.(reached)
    if (!reached) throw new ApiFailure("network", status)
    const signingIn = path === "/session" && method === "POST"
    if ((status === 401 && !signingIn) || isAccountChanged(status, text)) {
      // Une réponse d'avant un changement de compte ne dit rien du nouveau.
      if (signal.reason !== CUT_OFF) onExpired?.()
      throw new ApiFailure("auth", status)
    }
    if (status < 200 || status > 299) throw new ApiFailure("http", status)
    return status === 204 ? null : parse(text)
  }

  function tracked<K extends keyof Api>(method: string, path: string, body?: unknown): Promise<Api[K]["reply"]> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    // Le contrat (tests de l'API) garantit la forme ; on ne la revérifie pas champ par champ sur le téléphone.
    const request = call(controller, method, path, body) as Promise<Api[K]["reply"]>
    running.set(request, controller)
    const forget = () => {
      clearTimeout(timer)
      running.delete(request)
    }
    request.then(forget, forget)
    return request
  }

  const id = (value: string) => encodeURIComponent(value)

  return {
    signIn: (contact: string, pin: string) => tracked<"POST /session">("POST", "/session", { contact, pin }),
    signOut: () => tracked<"DELETE /session">("DELETE", "/session"),
    home: () => tracked<"GET /home">("GET", "/home"),
    lesson: (publicId: string) => tracked<"GET /lessons/:public_id">("GET", `/lessons/${id(publicId)}`),
    pack: (publicId: string) => tracked<"GET /exercises/:public_id/pack">("GET", `/exercises/${id(publicId)}/pack`),
    copies: () => tracked<"GET /copies">("GET", "/copies"),
    report: (report: TrialReport) => tracked<"POST /reports">("POST", "/reports", report),
    sendCopies: async (student_public_id: string, copies: SentCopy[]): Promise<SyncResult[]> => {
      try {
        const reply = await tracked<"POST /offline_copies">("POST", "/offline_copies", { student_public_id, copies })
        if (!Array.isArray(reply?.results)) throw new ApiFailure("unreadable")
        return reply.results
      } catch (error) {
        throw toSendError(error)
      }
    },
    /** Coupe toutes les requêtes et attend leur fin : aucune ne doit finir sous le compte suivant. */
    async cutOff(): Promise<void> {
      for (const controller of running.values()) controller.abort(CUT_OFF)
      await Promise.allSettled(running.keys())
    },
  }
}

export type ApiClient = ReturnType<typeof createApi>

function toSendError(error: unknown): unknown {
  if (!(error instanceof ApiFailure)) return error
  return new SendError(error.kind === "http" ? `http_${error.status}` : error.kind)
}
