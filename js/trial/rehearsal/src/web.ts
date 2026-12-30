import { type IncomingHttpHeaders, request } from "node:http"
import { RehearsalError } from "./lines.ts"

export type Cookies = Map<string, string>
export type Page = { status: number; path: string; body: string }

/** Un navigateur réduit au nécessaire : il parle comme Caddy (HTTPS annoncé, nom du site) et garde ses cookies. */
export class Browser {
  readonly cookies: Cookies
  readonly #host: string
  #csrf = ""

  constructor(host: string, cookies: Cookies = new Map()) {
    this.#host = host
    this.cookies = cookies
  }

  async get(server: string, path: string): Promise<Page> {
    let next = path
    for (let hop = 0; hop < 6; hop++) {
      const answer = await this.#send(server, "GET", next)
      const location = answer.headers.location
      if (answer.status >= 300 && answer.status < 400 && location) {
        next = pathOf(location, next)
        continue
      }
      this.#csrf = /<meta name="csrf-token" content="([^"]+)"/.exec(answer.body)?.[1] ?? this.#csrf
      return { status: answer.status, path: next, body: answer.body }
    }
    throw new RehearsalError("statut", { statut: 310 })
  }

  /** Envoie un formulaire avec le jeton de la dernière page lue, quel que soit le serveur qui l'a rendue. */
  async post(server: string, path: string, fields: Record<string, string>): Promise<number> {
    const body = new URLSearchParams({ ...fields, authenticity_token: this.#csrf }).toString()
    return (await this.#send(server, "POST", path, body, "application/x-www-form-urlencoded")).status
  }

  /** Une écriture des pages de Node : du JSON, sans jeton. */
  async postJson(server: string, path: string, body: object): Promise<number> {
    return (await this.#send(server, "POST", path, JSON.stringify(body), "application/json")).status
  }

  async #send(server: string, method: string, path: string, body?: string, type = "") {
    const answer = await send(
      server,
      method,
      path,
      {
        host: this.#host,
        cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        "x-forwarded-proto": "https",
        "x-forwarded-host": this.#host,
        accept: "text/html",
        "user-agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
        ...(body === undefined
          ? {}
          : {
              "content-type": type,
              "content-length": String(Buffer.byteLength(body)),
              origin: `https://${this.#host}`,
            }),
      },
      body,
    )
    for (const cookie of answer.headers["set-cookie"] ?? []) {
      const [, name = "", value = ""] = /^([^=;]+)=([^;]*)/.exec(cookie) ?? []
      if (value === "" || /;\s*max-age=0/i.test(cookie)) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
    return answer
  }
}

const pathOf = (location: string, from: string): string => {
  const url = new URL(location, new URL(from, "http://local"))
  return url.pathname + url.search
}

type Answer = { status: number; headers: IncomingHttpHeaders; body: string }
export const send = (server: string, method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const url = new URL(server)
    const call = request({ host: url.hostname, port: url.port, method, path, headers, timeout: 30_000 }, (answer) => {
      const chunks: Buffer[] = []
      answer.on("data", (chunk: Buffer) => chunks.push(chunk))
      answer.on("error", reject)
      answer.on("end", () =>
        resolve({ status: answer.statusCode ?? 0, headers: answer.headers, body: Buffer.concat(chunks).toString("utf8") }),
      )
    })
    call.on("timeout", () => call.destroy(new RehearsalError("delai")))
    call.on("error", reject)
    call.end(body)
  })

/** Attend que /up réponde 200 ; `alive` arrête l'attente quand le programme est déjà tombé. */
export const waitUp = async (server: string, seconds: number, alive: () => boolean = () => true): Promise<void> => {
  const end = performance.now() + seconds * 1000
  while (performance.now() < end) {
    if (!alive()) throw new RehearsalError("arret")
    const status = await send(server, "GET", "/up").then(
      (answer) => answer.status,
      () => 0,
    )
    if (status === 200) return
    await pause(200)
  }
  throw new RehearsalError("delai")
}

export const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
