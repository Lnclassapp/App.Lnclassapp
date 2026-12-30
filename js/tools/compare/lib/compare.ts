import { createHash } from "node:crypto"
import { readFlash, readSession, SESSION_COOKIE } from "@lnclass/rails-compat"
import { bodyDifferences, jsonBody, readBody } from "./body.ts"
import { address, contentDifferences, type Difference, errorsShown, openStream, readContent, toastsOf } from "./content.ts"
import type { Copy } from "./databases.ts"
import { effectDifferences, hideFresh, isObject, type Json, type Tables, valueDifferences } from "./effects.ts"
import { cookieHeader, header, type Reply, send } from "./request.ts"
import { cookiesOf, jar, knownRole, type Role } from "./roles.ts"
import type { Route } from "./routes.ts"

/** Prouve à l'app Node que l'écriture vient de son code (server/http/protection.ts). */
const REQUEST_HEADER = "x-lnclass-request"

export type Call = {
  route: Route
  path: string
  role: Role
  /** Corps d'une écriture : les champs du formulaire Rails (« session[pin] »). json : seulement si l'API Node attend autre chose. */
  form?: Readonly<Record<string, string | readonly string[]>>
  json?: unknown
  action?: string
}
/** Une écriture réelle, la même des deux côtés : actions/<lot>.ts. */
export type Action = Omit<Call, "route" | "action"> & { name: string; method: "POST" | "PATCH" | "DELETE" }
export const actionsOf = (actions: readonly Action[], roles: readonly Role[]): Action[] =>
  actions.filter(({ name, role }) => roles.includes(knownRole(role, `action « ${name} »`)))

/** Une réponse, dite de la même façon des deux côtés. */
export type Answer = {
  status: string
  /** Node : ce que rend l'adresse de la page elle-même, en plus de son API. */
  page: string | null
  html: string | null
  /** Fichier, JSON, XML : comparé octet à octet. */
  raw: string | null
  /** Le JSON d'une route que lit le programme de la page, et non une personne : comparé champ par champ. */
  body: Json | null
  messages: string[]
  /** Node : ce que la page dira d'après le corps de la réponse (errorSentences). */
  sentences?: string[]
  effects: Tables
  jobs: string[]
}
export interface Side {
  readonly name: string
  readonly port: number
  readonly copy: Copy
  /** Côté volontairement faussé : le même changement dans le navigateur. */
  readonly alter?: (html: string) => string
  ask(call: Call): Promise<Answer>
}

const statusOf = (status: number, location: string): string => {
  if (status === 401) return "connexion"
  if (status >= 300 && status < 400) return redirectionTo(location)
  return status < 300 ? "ok" : String(status)
}
const redirectionTo = (location: string): string => {
  const path = address(location)
  return path === "/login" || path.startsWith("/login?") ? "connexion" : `→ ${path}`
}
const isHtml = (reply: Reply): boolean => /text\/(html|vnd\.turbo-stream\.html)/.test(header(reply, "content-type"))
/** Une page, elle, dit la même chose en HTML chez Rails : son contenu se lit là. */
const bodyOf = (route: Route, reply: Reply): Json | null =>
  ["write", "json", "frame"].includes(route.kind) && isJson(reply) ? readBody(reply.body.toString("utf8")) : null
const isJson = (reply: Reply): boolean => header(reply, "content-type").includes("json") && reply.body.length > 0
const digest = (reply: Reply): string => {
  const type = header(reply, "content-type").split(";")[0] ?? ""
  const isText = /json|xml|text|javascript/.test(type)
  return `${type}\n${isText ? reply.body.toString("utf8").trim() : createHash("sha256").update(reply.body).digest("hex")}`
}

/** Les effets se lisent, puis la base revient à la graine : chaque appel est indépendant du précédent. */
async function settled(copy: Copy, answer: Omit<Answer, "effects" | "jobs">): Promise<Answer> {
  await copy.purge(await copy.touched())
  const touched = await copy.touched()
  const [effects, jobs] = [await copy.changes(touched), await copy.jobs(touched)]
  await copy.restore(touched)
  const hide = hideFresh(effects)
  const shown = (text: string | null): string | null => text && hide(text)
  const { status, page, html, raw, body, messages, sentences = [] } = answer
  return {
    status: hide(status),
    page: shown(page),
    html: shown(html),
    raw: shown(raw),
    body: JSON.parse(hide(JSON.stringify(body))) as Json,
    messages: messages.map(hide),
    sentences: sentences.map(hide),
    effects,
    jobs,
  }
}

export const railsHeaders = (copy: Copy): Record<string, string> => ({ "x-reference-database": copy.name })

export const railsSide = (name: string, port: number, copy: Copy): Side => ({
  name,
  port,
  copy,
  ask: async ({ route, path, role, form }) => {
    const { cookies, csrf } = cookiesOf(role)
    const isWrite = route.kind === "write"
    const reply = await send({
      method: route.method,
      port,
      path,
      headers: {
        ...railsHeaders(copy),
        cookie: cookieHeader(cookies),
        accept: isWrite ? "text/vnd.turbo-stream.html, text/html, application/xhtml+xml" : "text/html,application/xhtml+xml,*/*;q=0.8",
        ...(route.kind === "frame" && { "turbo-frame": "frame" }), // certaines routes refusent une demande hors cadre
        ...(isWrite && { "x-csrf-token": csrf, "content-type": "application/x-www-form-urlencoded" }),
      },
      ...(isWrite && { body: encodeForm(form ?? {}) }),
    })
    const html = isHtml(reply) ? openStream(reply.body.toString("utf8")) : null
    const body = bodyOf(route, reply)
    return settled(copy, {
      status: statusOf(reply.status, header(reply, "location")),
      page: null,
      html,
      raw: html === null && body === null && reply.status < 300 ? digest(reply) : null,
      body,
      messages: [...flashOf(reply), ...(isWrite && html !== null ? toastsOf(html) : []), ...(isWrite ? errorsOf(jsonOf(reply)) : [])],
    })
  },
})

const encodeForm = (form: NonNullable<Call["form"]>): string =>
  new URLSearchParams(
    Object.entries(form).flatMap(([name, value]) => [value].flat().map((one): [string, string] => [name, String(one)])),
  ).toString()

/** Le message posé dans la session pour la page suivante. */
function flashOf(reply: Reply): string[] {
  const raw = new RegExp(`^${SESSION_COOKIE}=([^;]+)`, "m").exec(header(reply, "set-cookie"))?.[1]
  const session = raw ? readSession(jar, raw) : null
  return session
    ? [...readFlash(session)].filter(([kind]) => ["notice", "alert", "info"].includes(kind)).map(([, text]) => String(text))
    : []
}

export const nodeSide = (port: number, copy: Copy): Side => ({
  name: "Node",
  port,
  copy,
  ask: async ({ route, path, role, form, json }) => {
    const headers = { cookie: cookieHeader(cookiesOf(role).cookies) }
    if (route.kind === "write") {
      const body = JSON.stringify(json ?? jsonBody(form ?? {}))
      const reply = await send({
        method: route.method,
        port,
        path: `/api${path}`,
        headers: { ...headers, "content-type": "application/json", accept: "application/json", [REQUEST_HEADER]: "1" },
        body,
      })
      return settled(copy, { ...fromApi(reply), page: null, html: null, raw: null, body: bodyOf(route, reply) })
    }
    if (route.kind === "raw") {
      const reply = await send({ method: "GET", port, path, headers })
      return settled(copy, {
        status: statusOf(reply.status, header(reply, "location")),
        page: null,
        html: null,
        raw: reply.status < 300 ? digest(reply) : null,
        body: null,
        messages: [],
      })
    }
    if (route.path === "/join") {
      // Une adresse sans API : la page seule renvoie ailleurs.
      const reply = await send({ method: "GET", port, path, headers: { ...headers, accept: "text/html" } })
      const status = statusOf(reply.status, header(reply, "location"))
      return settled(copy, { status, page: null, html: null, raw: null, body: null, messages: [] })
    }
    const answered = await send({ method: "GET", port, path: `/api${path}`, headers })
    const api = await settled(copy, { ...fromApi(answered), page: null, html: null, raw: null, body: bodyOf(route, answered) })
    if (route.kind === "frame" || route.kind === "json") return api
    const reply = await send({ method: "GET", port, path, headers: { ...headers, accept: "text/html" } })
    // Les effets de la page se lisent seuls : ouvrir l'adresse passe déjà par l'API.
    const page = await settled(copy, {
      status: "",
      page: statusOf(reply.status, header(reply, "location")),
      html: isHtml(reply) ? reply.body.toString("utf8") : null,
      raw: null,
      body: null,
      messages: [],
    })
    return { ...page, status: api.status, messages: api.messages }
  },
})

/** Un appel sans réponse lisible devient un écart du rapport, au lieu d'arrêter les suivants. Une application arrêtée, elle, arrête tout. */
export async function answerOf(side: Side, call: Call): Promise<Answer> {
  try {
    return await side.ask(call)
  } catch (error) {
    if (!(error instanceof Error) || ("code" in error && error.code === "ECONNREFUSED")) throw error
    await side.copy.restore(await side.copy.touched())
    return { status: `${FAILED} : ${error.message}`, page: null, html: null, raw: null, body: null, messages: [], effects: {}, jobs: [] }
  }
}
const FAILED = "panne"

/**
 * Une page entière se photographie, un refus aussi. Pas un morceau de page (sans doctype), ni une route JSON : ouverte
 * à la main, elle n'a pas d'écran.
 */
export const isFullPage = ({ route }: Call, left: Answer, right: Answer): boolean =>
  route.method === "GET" &&
  route.kind !== "json" &&
  left.status === right.status &&
  ((left.status === "ok" && ["page", "modal"].includes(route.kind)) ||
    (/^(ok|4\d\d)$/.test(left.status) && /^\s*<!doctype html/i.test(left.html ?? "")))

type ApiBody = { redirect?: unknown; flash?: { message?: unknown }; errors?: Record<string, unknown> }
const jsonOf = (reply: Reply): ApiBody | null =>
  header(reply, "content-type").includes("json") ? (JSON.parse(reply.body.toString("utf8")) as ApiBody | null) : null
const errorsOf = (body: ApiBody | null): string[] => {
  const errors = body?.errors
  return errors && typeof errors === "object"
    ? Object.values(errors)
        .flat()
        .filter((text) => typeof text === "string")
    : []
}
function fromApi(reply: Reply): Pick<Answer, "status" | "messages" | "sentences"> {
  const body = jsonOf(reply)
  const messages = [body?.flash?.message, ...errorsOf(body)].filter((text) => typeof text === "string")
  const redirect = reply.status < 300 && typeof body?.redirect === "string" ? body.redirect : null
  const status = redirect === null ? statusOf(reply.status, header(reply, "location")) : redirectionTo(redirect)
  return { status, messages, sentences: reply.status < 400 ? [] : errorSentences(body as Json) }
}

/**
 * Les erreurs que l'écran Node écrit d'après la réponse, mot pour mot : une phrase du corps, la même précédée du numéro de sa question,
 * ou la phrase d'un code.
 */
export function errorSentences(value: Json, key = ""): string[] {
  if (value === true) return [SAID_BY_CODE[key] ?? ""].filter(Boolean)
  if (typeof value === "string")
    return value.includes(" ")
      ? [...(/^\d+$/.test(key) ? [`Question ${key} : ${value}`] : []), value]
      : [SAID_BY_CODE[value] ?? ""].filter(Boolean)
  if (Array.isArray(value)) return value.flatMap((one) => errorSentences(one, key))
  return isObject(value) ? Object.entries(value).flatMap(([name, one]) => errorSentences(one, name)) : []
}
/** Les codes de sheet-checks/error.tsx et de teacher-registrations/form.tsx. */
const SAID_BY_CODE: Readonly<Record<string, string>> = {
  archived: "Cet exercice n'existe plus.",
  assignment_closed: "Ce devoir n'est plus à rendre.",
  assigned_pending: "Ce devoir est à rendre : ouvre-le dans Ma classe.",
  inviteInvalid: "Ce lien n'est plus valable. Choisissez votre établissement.",
}

export function answerDifferences(call: Call, left: Answer, right: Answer, names: readonly [string, string]): Difference[] {
  const found: Difference[] = []
  if (left.status !== right.status || left.status.startsWith(FAILED))
    found.push({ kind: "statut", lines: [`${names[0]} ${left.status}, ${names[1]} ${right.status}`] })
  if (right.page !== null && right.page !== left.status)
    found.push({ kind: "page", lines: [`${names[0]} ${left.status}, page ${names[1]} ${right.page}`] })
  const base = effectDifferences(left.effects, right.effects, names)
  if (base.length > 0) found.push({ kind: "base", lines: base })
  const isSameOutcome = left.status === right.status && (right.page === null || right.page === left.status)
  if (!isSameOutcome) return found
  const bytes = left.raw === null || right.raw === null ? [] : rawDifferences(left.raw, right.raw, names)
  if (bytes.length > 0) found.push({ kind: "octets", lines: bytes })
  const body = left.body === null ? [] : bodyDifferences(left.body, right.body, names)
  if (body.length > 0) found.push({ kind: "corps", lines: body })
  if (call.route.kind === "write") found.push(...messageDifferences(left, right))
  else if (left.status === "ok" && left.html !== null && right.html !== null)
    found.push(...contentDifferences(readContent(left.html), readContent(right.html)))
  return found
}
/** « type, puis contenu » : du JSON se compare clé par clé. */
function rawDifferences(left: string, right: string, names: readonly [string, string]): string[] {
  if (left === right) return []
  const [a, b] = [left, right].map((raw) =>
    raw.startsWith("application/json\n") ? (JSON.parse(raw.slice(raw.indexOf("\n"))) as Json) : null,
  )
  return a && b ? valueDifferences("json", "", a, b, names) : [brief(left), brief(right)]
}
const brief = (raw: string): string => (raw.length > 300 ? `${raw.slice(0, 300)}…` : raw)

/** Rails dit ses messages dans la session ou dans la page rendue ; Node, dans son JSON. */
function messageDifferences(left: Answer, right: Answer): Difference[] {
  const page = left.html === null ? "" : squeeze(hideCode(readContent(left.html).text.join(" ")))
  const [said, answered] = [left.messages.map(hideCode), right.messages.map(hideCode)]
  const unknown = answered.filter((text) => !said.includes(text) && !page.includes(squeeze(text)))
  const missing = said.filter((text) => !answered.includes(text) && text !== SAID_BY_PAGE[right.status])
  const shown = left.html === null ? [] : errorsShown(left.html).map(hideCode)
  const unsaid = shown.filter((text) => !isSaid(text, [...(right.sentences ?? []), ...answered, ...said, SAID_BY_PAGE[right.status] ?? ""]))
  const lines = [...[...missing, ...unsaid].map((text) => `- ${text}`), ...unknown.map((text) => `+ ${text}`)]
  return lines.length > 0 ? [{ kind: "message", lines }] : []
}
/** Rails joint parfois deux erreurs d'un champ en une phrase : « …, … et … ». La plus longue d'abord : l'une peut contenir l'autre. */
function isSaid(text: string, messages: readonly string[]): boolean {
  const known = messages.map(squeeze).filter(Boolean)
  const rest = known.sort((a, b) => b.length - a.length).reduce((left, message) => left.replaceAll(message, ""), squeeze(text))
  return /^(,|et)*$/.test(rest)
}
/** Pour ces deux refus, Node ne renvoie que le statut : c'est la page qui dit la phrase (web/lib/use-action.ts). */
const SAID_BY_PAGE: Readonly<Record<string, string>> = { 403: "Accès interdit.", 404: "Page introuvable." }
/** Un code d'établissement ou de classe se tire au hasard, et la base ne garde que son empreinte. */
const hideCode = (text: string): string => text.replace(/\b[A-Z0-9]{3}-[A-Z0-9]{3}\b/g, "‹code›")
const squeeze = (text: string): string => text.replace(/\s+/g, "")
