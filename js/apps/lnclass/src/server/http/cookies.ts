import { type CookieJar, type Json, newSession, type RailsSession, readSession, SESSION_COOKIE, writeSession } from "@lnclass/rails-compat"

type Options = { expires?: Date; path?: string }
const EPOCH = new Date(0)

/** Les cookies d'une requête, lisibles et inscriptibles par Rails. Une valeur posée se relit aussitôt, comme dans son cookie jar. */
export class Cookies {
  readonly #jar: CookieJar
  readonly #secure: boolean
  readonly #received = new Map<string, string>()
  readonly #written = new Map<string, string>()
  readonly #signed = new Map<string, Json>()
  readonly #encrypted = new Map<string, Json>()
  #session: RailsSession | null = null
  #sessionChanged = false

  constructor(input: { jar: CookieJar; header: string | undefined; secure: boolean }) {
    this.#jar = input.jar
    this.#secure = input.secure
    for (const pair of (input.header ?? "").split(/; */)) {
      const at = pair.indexOf("=")
      const name = pair.slice(0, at).trim()
      if (at > 0 && !this.#received.has(name)) this.#received.set(name, pair.slice(at + 1))
    }
  }

  has(name: string): boolean {
    return Boolean(this.#received.get(name))
  }

  /** cookies.signed[name] : null si le cookie manque ou s'il est falsifié. */
  signed(name: string): Json {
    return this.#signed.get(name) ?? this.#jar.readSigned(name, this.#received.get(name))
  }

  setSigned(name: string, value: Json, options: Options = {}): void {
    const raw = this.#jar.writeSigned(name, value, options.expires)
    this.#received.set(name, raw)
    this.#signed.set(name, value)
    this.#write(name, raw, options)
  }

  /** cookies.encrypted[name] : null si le cookie manque ou s'il est falsifié. */
  encrypted(name: string): Json {
    return this.#encrypted.get(name) ?? this.#jar.readEncrypted(name, this.#received.get(name))
  }

  setEncrypted(name: string, value: Json, options: Options = {}): void {
    const raw = this.#jar.writeEncrypted(name, value, options.expires)
    this.#received.set(name, raw)
    this.#encrypted.set(name, value)
    this.#write(name, raw, options)
  }

  delete(name: string): void {
    this.#received.delete(name)
    this.#signed.delete(name)
    this.#encrypted.delete(name)
    this.#write(name, "", { expires: EPOCH })
  }

  /** La session de Rails (un cookie chiffré). */
  readonly session = {
    get: (key: string): Json => (Object.hasOwn(this.#read(), key) ? (this.#read()[key] ?? null) : null),
    set: (key: string, value: Json): void => this.#change({ ...this.#read(), [key]: value }),
    delete: (key: string): void => {
      if (!Object.hasOwn(this.#read(), key)) return
      const { [key]: _removed, ...kept } = this.#read()
      this.#change({ ...kept, session_id: this.#read().session_id })
    },
    /** reset_session : un nouvel identifiant, plus rien dedans. */
    reset: (): void => this.#change(newSession()),
  }

  /** L'en-tête Cookie d'un appel interne : les cookies reçus, avec ceux que cette page vient de poser. */
  requestHeader(): string {
    return [...this.#received].map(([name, raw]) => `${name}=${raw}`).join("; ")
  }

  /** Les en-têtes Set-Cookie de la réponse. keepSession : une page préchargée ne change jamais la session. */
  headers({ keepSession }: { keepSession: boolean }): string[] {
    if (this.#sessionChanged && !keepSession) this.#write(SESSION_COOKIE, writeSession(this.#jar, this.#read()), {})
    return [...this.#written.values()]
  }

  #read(): RailsSession {
    this.#session ??= readSession(this.#jar, this.#received.get(SESSION_COOKIE)) ?? newSession()
    return this.#session
  }

  #change(session: RailsSession): void {
    this.#session = session
    this.#sessionChanged = true
  }

  #write(name: string, raw: string, { expires, path = "/" }: Options): void {
    const parts = [`${name}=${raw}`, `path=${path}`, ...(expires ? [`expires=${expires.toUTCString()}`] : [])]
    this.#written.set(`${name} ${path}`, [...parts, ...(this.#secure ? ["secure"] : []), "httponly", "samesite=lax"].join("; "))
  }
}
