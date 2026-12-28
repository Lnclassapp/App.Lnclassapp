import { afterEach, expect, test, vi } from "vitest"
import { OpenRouterLanguageModel } from "#server/infrastructure/crm/gateways/open-router-language-model.ts"

const MODEL = "deepseek/deepseek-chat"
const MESSAGES = [
  { role: "system", content: "Tu aides." },
  { role: "user", content: "Bonjour" },
] as const
const BODY = JSON.stringify({ choices: [{ message: { content: "Salut" } }], usage: { prompt_tokens: 12, completion_tokens: 3 } })

afterEach(() => {
  vi.useRealTimers()
})

type Request = Parameters<OpenRouterLanguageModel["complete"]>[0]
type Answer = Response | Error | typeof fetch
async function call(answer: Answer, { apiKey = "sk-test" as string | null, ...args }: Partial<Request> & { apiKey?: string | null } = {}) {
  const sent: { url: string; init: RequestInit | undefined }[] = []
  const log: string[] = []
  const http: typeof fetch = (url, init) => {
    sent.push({ url: String(url), init })
    if (answer instanceof Error) return Promise.reject(answer)
    return answer instanceof Response ? Promise.resolve(answer) : answer(url, init)
  }
  const model = new OpenRouterLanguageModel({ apiKey, fetch: http, logger: { warn: (line: string) => void log.push(line) } })
  const result = await model.complete({ messages: MESSAGES, model: MODEL, maxTokens: 300, ...args })
  return { result, log: log.join("\n"), sent, body: () => JSON.parse(String(sent[0]?.init?.body)) }
}
const refused = (reason: string) => ({ ok: false, code: "unavailable", errors: { reason: [reason] } })
const network = (code: string) => new TypeError("fetch failed", { cause: Object.assign(new Error("dns sk-test Bonjour"), { code }) })

test("une réussite rend le texte, le modèle, les jetons et une durée", async () => {
  const { result, log } = await call(new Response(BODY))
  expect(result).toEqual({
    ok: true,
    value: { text: "Salut", model: MODEL, inputTokens: 12, outputTokens: 3, durationMs: expect.any(Number) },
  })
  expect(log).toBe("")
})

test("la requête est un POST JSON signé par la clé, sans suivre de redirection", async () => {
  const { sent, body } = await call(new Response(BODY))
  expect(sent).toHaveLength(1)
  expect(sent[0]?.url).toBe("https://openrouter.ai/api/v1/chat/completions")
  expect(sent[0]?.init).toMatchObject({
    method: "POST",
    headers: { Authorization: "Bearer sk-test", "Content-Type": "application/json" },
    redirect: "manual",
  })
  expect(body()).toEqual({ model: MODEL, max_tokens: 300, messages: MESSAGES, provider: { data_collection: "deny" } })
})

test("json demande un objet JSON", async () => {
  expect((await call(new Response(BODY), { json: true })).body().response_format).toEqual({ type: "json_object" })
})

test("l'audio part en base64 avec le dernier message de l'utilisateur", async () => {
  const { body } = await call(new Response(BODY), { audio: { data: new TextEncoder().encode("OCTETS"), format: "webm" } })
  expect(body().messages).toEqual([
    MESSAGES[0],
    {
      role: "user",
      content: [
        { type: "text", text: "Bonjour" },
        { type: "input_audio", input_audio: { data: "T0NURVRT", format: "webm" } },
      ],
    },
  ])
})

// Mesuré le 2026-11-09 : une dictée réelle a dépassé 30 s.
test("un texte attend 30 s la réponse, une dictée 90 s, plus 5 s de connexion", async () => {
  vi.useFakeTimers()
  const silent: typeof fetch = (_, init) =>
    new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)))
  for (const [seconds, audio] of [
    [35, null],
    [95, { data: new Uint8Array(1), format: "webm" }],
  ] as const) {
    let done = false
    const pending = call(silent, { audio }).finally(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(seconds * 1000 - 1)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const { result, log } = await pending
    expect(result).toEqual(refused("timeout"))
    expect(log).toBe(`[crm.openrouter] timeout TimeoutError model=${MODEL}`)
  }
})

test("sans clé : not_configured, au journal, sans appel", async () => {
  for (const apiKey of [null, " "]) {
    const { result, sent, log } = await call(new Response(BODY), { apiKey })
    expect([result, sent, log]).toEqual([refused("not_configured"), [], "[crm.openrouter] not_configured"])
  }
})

test.each([429, 402, 500, 503, 401, 302])("%i : provider_error, au journal sans corps, ni clé, ni message", async (status) => {
  const { result, log } = await call(new Response("refusé sk-test Bonjour", { status }))
  expect(result).toEqual(refused("provider_error"))
  expect(log).toBe(`[crm.openrouter] status=${status} model=${MODEL}`)
})

test.each([
  ["ETIMEDOUT", "timeout", "timeout"],
  ["UND_ERR_CONNECT_TIMEOUT", "timeout", "timeout"],
  ["UND_ERR_HEADERS_TIMEOUT", "timeout", "timeout"],
  ["ENOTFOUND", "provider_error", "network"],
  ["ECONNRESET", "provider_error", "network"],
])("%s : %s, au journal sans clé ni message", async (code, reason, kind) => {
  const { result, log } = await call(network(code))
  expect(result).toEqual(refused(reason))
  expect(log).toBe(`[crm.openrouter] ${kind} ${code} model=${MODEL}`)
})

test("un bug n'est pas une panne du fournisseur : il lève", async () => {
  await expect(call(new TypeError("bug"))).rejects.toThrow("bug")
})

test.each([
  "<html>oops",
  "{}",
  "[]",
  "null",
  JSON.stringify({ choices: [] }),
  JSON.stringify({ choices: [{ message: {} }] }),
  JSON.stringify({ choices: [{ message: { content: "  " } }] }),
])("corps illisible ou sans texte : invalid_response (%s)", async (body) => {
  expect((await call(new Response(body))).result).toEqual(refused("invalid_response"))
})

test("sans usage, zéro jeton ; le nom du modèle servi l'emporte", async () => {
  const body = JSON.stringify({ model: "deepseek/deepseek-chat-v3", choices: [{ message: { content: "Salut" } }] })
  expect((await call(new Response(body))).result).toMatchObject({
    ok: true,
    value: { model: "deepseek/deepseek-chat-v3", inputTokens: 0, outputTokens: 0 },
  })
})

test("un corps de 2 Mo est refusé sans être lu en entier ; juste sous le plafond, il est lu", async () => {
  let read = 0
  const huge = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (++read > 32) controller.close()
      else controller.enqueue(new Uint8Array(65_536).fill(120))
    },
  })
  const { result, log } = await call(new Response(huge))
  expect(result).toEqual(refused("invalid_response"))
  expect(log).toBe(`[crm.openrouter] status=200 model=${MODEL} body_too_large`)
  expect(read).toBeLessThan(10)

  const body = JSON.stringify({ choices: [{ message: { content: "x".repeat(200_000) } }] })
  expect((await call(new Response(body))).result.ok).toBe(true)
})
