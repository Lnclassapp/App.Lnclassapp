import { readFileSync } from "node:fs"
import { createContext, runInContext } from "node:vm"

export const SOURCE = readFileSync(new URL("../../../public/service-worker.js", import.meta.url), "utf8")
export const ORIGIN = "https://lnclass.test"
const absolute = (url: string | { url: string }): string => new URL(typeof url === "string" ? url : url.url, ORIGIN).href

/** Un Cache Storage minimal : `keys()` suit l'ordre d'insertion, remettre une adresse la place en dernier. */
export class FakeCaches {
  readonly stores = new Map<string, Map<string, Response>>()
  async open(name: string) {
    const rows = this.stores.get(name) ?? new Map<string, Response>()
    this.stores.set(name, rows)
    return {
      match: async (url: string) => rows.get(absolute(url))?.clone(),
      put: async (url: string, response: Response) => {
        rows.delete(absolute(url))
        rows.set(absolute(url), response)
      },
      delete: async (url: string) => rows.delete(absolute(url)),
      keys: async () => [...rows.keys()].map((url) => ({ url })),
      addAll: async (urls: string[]) => {
        for (const url of urls) rows.set(absolute(url), new Response(`fichier ${url}`))
      },
    }
  }
  has = async (name: string) => this.stores.has(name)
  delete = async (name: string) => this.stores.delete(name)
  keys = async () => [...this.stores.keys()]
  /** Les adresses gardées dans un cache, sans l'origine. */
  paths = (name: string): string[] => [...(this.stores.get(name)?.keys() ?? [])].map((url) => url.slice(ORIGIN.length))
}

export type Asked = { url: string; method: string; mode: string; headers: Headers }
export type Network = (request: Asked, init?: RequestInit) => Promise<Response>
type Listener = (event: object) => void

/** Le programme d'arrière-plan, chargé dans un contexte neuf ; les caches donnés survivent à un redémarrage. */
export class Worker {
  readonly listeners: Record<string, Listener> = {}
  persistCalls = 0
  readonly shown: { title: string; options: object }[] = []
  readonly opened: string[] = []
  readonly focused: string[] = []
  windows: string[] = []

  constructor(caches: FakeCaches, network: Network) {
    const self = {
      location: { origin: ORIGIN },
      addEventListener: (name: string, listener: Listener) => {
        this.listeners[name] = listener
      },
      skipWaiting: async () => {},
      navigator: { storage: { persist: async () => Boolean(++this.persistCalls) } },
      registration: { showNotification: async (title: string, options: object) => void this.shown.push({ title, options }) },
      clients: {
        claim: async () => {},
        matchAll: async () => this.windows.map((url) => ({ url, focus: async () => void this.focused.push(url) })),
        openWindow: async (url: string) => void this.opened.push(url),
      },
    }
    // fetch(request) ou fetch("/chemin") : le réseau de test reçoit toujours une requête.
    const fetch = (asked: Asked | string, init?: RequestInit) =>
      network(typeof asked === "string" ? request(asked, { accept: "*/*" }) : asked, init)
    runInContext(SOURCE, createContext({ self, caches, fetch, Response, Headers, URL, Date, console, Promise }))
  }

  /** Rend la réponse posée (undefined : pas interceptée), et attend le travail laissé en arrière-plan. */
  async dispatch(name: string, extra: object = {}): Promise<Response | undefined> {
    const waits: unknown[] = []
    let answer: Promise<Response> | undefined
    this.listeners[name]?.({
      waitUntil: (promise: unknown) => waits.push(promise),
      respondWith: (promise: Promise<Response>) => {
        answer = promise
      },
      ...extra,
    })
    const response = await answer
    await Promise.all(waits)
    return response
  }

  fetch = (path: string, options?: RequestOptions) => this.dispatch("fetch", { request: request(path, options) })
  message = (type: string, key: unknown) => this.dispatch("message", { data: { type, key } })
}

type RequestOptions = { method?: string; mode?: string; accept?: string }
export const request = (path: string, { method = "GET", mode = "cors", accept = "text/html" }: RequestOptions = {}): Asked => ({
  url: absolute(path),
  method,
  mode,
  headers: new Headers({ Accept: accept }),
})
