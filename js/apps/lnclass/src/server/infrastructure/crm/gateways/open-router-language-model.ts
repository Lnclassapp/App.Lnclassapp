import type { LanguageModelPort } from "@lnclass/domain/crm/ports/language-model-port"
import { isBlank, strip } from "@lnclass/domain/shared/natural-key"
import { type Failure, failure, success } from "@lnclass/domain/shared/result"

const URL = "https://openrouter.ai/api/v1/chat/completions"
const OPEN_TIMEOUT = 5_000
const READ_TIMEOUT = 30_000
/**
 * Une dictée dure jusqu'à 3 min : son traitement dépasse 30 s (mesuré le 2026-11-09). 90 s reste sous la péremption d'une
 * génération en attente (2 min) et sous l'attente de la page pour une dictée (120 s).
 */
const AUDIO_READ_TIMEOUT = 90_000
/** Une réponse de chat tient en quelques Ko : au-delà, elle est refusée sans être lue en entier. */
const MAX_BODY_BYTES = 256 * 1024
/** Seulement les fournisseurs qui ne conservent pas les données. */
const PROVIDER_PREFERENCES = { data_collection: "deny" }
const TIMEOUT_CODES = ["ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT"]

type Request = Parameters<LanguageModelPort["complete"]>[0]
type Reason = "not_configured" | "timeout" | "provider_error" | "invalid_response"

/** L'API de chat compatible OpenAI d'OpenRouter, sans nouvelle tentative. Ni la clé, ni le corps, ni les messages au journal. */
export class OpenRouterLanguageModel implements LanguageModelPort {
  readonly #apiKey: string | null
  readonly #fetch: typeof fetch
  readonly #logger: Pick<Console, "warn">

  constructor(options: { apiKey: string | null; fetch?: typeof fetch; logger?: Pick<Console, "warn"> }) {
    this.#apiKey = options.apiKey
    this.#fetch = options.fetch ?? fetch
    this.#logger = options.logger ?? console
  }

  async complete(request: Request): ReturnType<LanguageModelPort["complete"]> {
    const { model } = request
    const named = model ?? ""
    if (isBlank(this.#apiKey)) return this.#refuse("not_configured", "not_configured")

    const started = performance.now()
    const limit = new Deadline()
    try {
      const readTimeout = request.audio ? AUDIO_READ_TIMEOUT : READ_TIMEOUT
      limit.extend(OPEN_TIMEOUT + readTimeout)
      const response = await this.#fetch(URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.#apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload(request)),
        redirect: "manual",
        signal: limit.signal,
      })
      if (!response.ok) {
        await response.body?.cancel()
        return this.#refuse("provider_error", `status=${response.status} model=${named}`)
      }
      const body = await readCapped(response, () => limit.extend(readTimeout))
      if (body === null) return this.#refuse("invalid_response", `status=${response.status} model=${named} body_too_large`)

      const answer = parse(body, model)
      return answer ? success({ ...answer, durationMs: Math.round(performance.now() - started) }) : refusal("invalid_response")
    } catch (error) {
      const network = networkError(error)
      if (!network) throw error
      return network.timeout
        ? this.#refuse("timeout", `timeout ${network.name} model=${named}`)
        : this.#refuse("provider_error", `network ${network.name} model=${named}`)
    } finally {
      limit.clear()
    }
  }

  #refuse(reason: Reason, line: string): Failure {
    this.#logger.warn(`[crm.openrouter] ${line}`)
    return refusal(reason)
  }
}

const refusal = (reason: Reason): Failure => failure("unavailable", { reason: [reason] })

/** Comme read_timeout de Net::HTTP : le délai repart à chaque morceau reçu. */
class Deadline {
  readonly #controller = new AbortController()
  #timer: NodeJS.Timeout | undefined

  get signal(): AbortSignal {
    return this.#controller.signal
  }

  extend(milliseconds: number): void {
    this.clear()
    this.#timer = setTimeout(() => this.#controller.abort(new DOMException("délai dépassé", "TimeoutError")), milliseconds)
  }

  clear(): void {
    clearTimeout(this.#timer)
  }
}

/** null au-delà du plafond. */
async function readCapped(response: Response, onChunk: () => void): Promise<string | null> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    onChunk()
    size += chunk.length
    if (size > MAX_BODY_BYTES) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString("utf8")
}

function payload({ messages, model, maxTokens, json, audio }: Request): Record<string, unknown> {
  return {
    model,
    max_tokens: maxTokens,
    messages: withAudio(messages, audio ?? null),
    provider: PROVIDER_PREFERENCES,
    ...(json ? { response_format: { type: "json_object" } } : {}),
  }
}

/** L'audio part avec le dernier message de l'utilisateur, tel quel (aucune lecture ni décodage côté serveur). */
function withAudio(messages: Request["messages"], audio: NonNullable<Request["audio"]> | null): readonly unknown[] {
  if (audio === null) return messages
  const last = messages.findLastIndex(({ role }) => role === "user")
  const part = { type: "input_audio", input_audio: { data: Buffer.from(audio.data).toString("base64"), format: audio.format } }
  return messages.map((message, index) =>
    index === last ? { ...message, content: [{ type: "text", text: message.content }, part] } : message,
  )
}

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? Reflect.get(value, key) : null
const integer = (value: unknown): number => Number.parseInt(String(value ?? 0), 10) || 0

function parse(
  body: string,
  model: string | null,
): { text: string; model: string | null; inputTokens: number; outputTokens: number } | null {
  const data = readJson(body)
  const choices = field(data, "choices")
  const text = field(field(Array.isArray(choices) ? choices[0] : null, "message"), "content")
  if (typeof text !== "string" || isBlank(strip(text))) return null

  const usage = field(data, "usage")
  const served = field(data, "model")
  return {
    text,
    model: typeof served === "string" && !isBlank(served) ? served : model,
    inputTokens: integer(field(usage, "prompt_tokens")),
    outputTokens: integer(field(usage, "completion_tokens")),
  }
}

function readJson(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
}

/** Un échec de réseau de fetch : un TypeError qui porte sa cause, ou l'abandon posé par le délai. Le reste est un bug. */
function networkError(error: unknown): { name: string; timeout: boolean } | null {
  if (error instanceof DOMException && error.name === "TimeoutError") return { name: error.name, timeout: true }
  if (!(error instanceof TypeError) || !(error.cause instanceof Error)) return null
  const { cause } = error
  const name = "code" in cause && typeof cause.code === "string" ? cause.code : cause.name
  return { name, timeout: TIMEOUT_CODES.includes(name) }
}
