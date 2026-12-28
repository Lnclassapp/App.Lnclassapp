import { beforeEach, describe, expect, it, vi } from "vitest"
import { createShell, PREFIX, type ShellFile } from "../../src/worker/shell.ts"

const ORIGIN = "https://essai.example"

/** Un Cache Storage en mémoire : ce que le service worker en utilise. */
function memoryCaches() {
  const stores = new Map<string, Map<string, Response>>()
  const keyOf = (request: RequestInfo | URL) => new URL(request instanceof Request ? request.url : String(request), ORIGIN).pathname
  const open = (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>()
    stores.set(name, store)
    return {
      put: async (request: RequestInfo, response: Response) => void store.set(keyOf(request), response),
      match: async (request: RequestInfo) => store.get(keyOf(request))?.clone(),
    }
  }
  const caches = {
    open: async (name: string) => open(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (request: RequestInfo) => {
      for (const store of stores.values()) if (store.has(keyOf(request))) return store.get(keyOf(request))?.clone()
      return undefined
    },
  }
  return { caches: caches as unknown as CacheStorage, stores }
}

const file = (url: string): ShellFile => ({ url, integrity: `sha256-${url}`, hashed: url.startsWith("/assets/") })

let phone = memoryCaches()
let pages = 0
let network = vi.fn<(request: Request) => Promise<Response>>()
beforeEach(() => {
  phone = memoryCaches()
  pages = 0
  network = vi.fn(async (request: Request) => new Response(`réseau ${new URL(request.url).pathname}`))
})

const shellOf = (version: string, urls: string[]) =>
  createShell({
    precache: { version, files: urls.map(file) },
    origin: ORIGIN,
    caches: phone.caches,
    fetch: (request) => network(request),
    openPages: async () => pages,
  })
const V1 = ["/", "/assets/a-1.js", "/manifest.webmanifest"]
const V2 = ["/", "/assets/a-2.js", "/manifest.webmanifest"]
const names = () => [...phone.stores.keys()]

/** Node ne sait pas créer une requête « navigate » : on la décrit. */
const navigation = (path: string) => ({ url: ORIGIN + path, method: "GET", mode: "navigate" }) as Request
const get = (path: string, init?: RequestInit) => new Request(ORIGIN + path, init)
const text = async (response: Promise<Response> | null) => (response ? (await response).text() : null)
const down = () => network.mockRejectedValue(new TypeError("Failed to fetch"))

describe("l'installation", () => {
  it("garde tous les fichiers du build, chacun avec son empreinte", async () => {
    await shellOf("1", V1).install()
    expect([...(phone.stores.get(`${PREFIX}1`)?.keys() ?? [])].sort()).toEqual([...V1].sort())
    expect(network.mock.calls.map(([request]) => request.integrity).sort()).toEqual(V1.map((url) => `sha256-${url}`).sort())
  })

  it("tout ou rien : un seul fichier manqué et la nouvelle version n'existe pas, l'ancienne reste", async () => {
    await shellOf("1", V1).install()
    network.mockImplementation(async (request) => new Response("", { status: request.url.endsWith("a-2.js") ? 404 : 200 }))
    await expect(shellOf("2", V2).install()).rejects.toThrow("/assets/a-2.js : 404")
    expect(names()).toEqual([`${PREFIX}1`])
  })

  it("refuse une réponse redirigée : le navigateur refuserait de l'afficher", async () => {
    network.mockImplementation(async () => Object.defineProperty(new Response("ok"), "redirected", { value: true }))
    await expect(shellOf("1", V1).install()).rejects.toThrow("redirigé")
    expect(names()).toEqual([])
  })

  it("ne retélécharge pas un fichier au nom inchangé, mais relit toujours la page", async () => {
    await shellOf("1", V1).install()
    network.mockClear()
    await shellOf("2", [...V1, "/assets/b.js"]).install()
    expect(network.mock.calls.map(([request]) => new URL(request.url).pathname).sort()).toEqual([
      "/",
      "/assets/b.js",
      "/manifest.webmanifest",
    ])
  })
})

describe("les anciennes versions", () => {
  it("partent à l'activation, sans toucher aux autres caches", async () => {
    await phone.caches.open("autre")
    await shellOf("1", V1).install()
    const next = shellOf("2", V2)
    await next.install()
    await next.activate()
    expect(names()).toEqual(["autre", `${PREFIX}2`])
  })

  it("restent tant qu'une page est ouverte : elle peut encore charger ses fichiers, sans réseau", async () => {
    await shellOf("1", V1).install()
    const next = shellOf("2", V2)
    await next.install()
    pages = 1
    await next.activate()
    down()
    expect(await text(next.respond(get("/assets/a-1.js")))).toBe("réseau /assets/a-1.js")
    pages = 0
    await next.sweep()
    expect(names()).toEqual([`${PREFIX}2`])
  })
})

describe("les requêtes", () => {
  it("toute page de l'app s'ouvre depuis le téléphone, sans une seule requête", async () => {
    const shell = shellOf("1", V1)
    await shell.install()
    network.mockClear()
    for (const path of ["/", "/?source=app", "/lecons/abc", "/mesures"])
      expect(await text(shell.respond(navigation(path)))).toBe("réseau /")
    expect(network).not.toHaveBeenCalled()
  })

  it("montre la page de sa version, pas celle d'à côté", async () => {
    await shellOf("1", V1).install()
    network.mockImplementation(async () => new Response("version 2"))
    const next = shellOf("2", V2)
    await next.install()
    expect(await text(next.respond(navigation("/")))).toBe("version 2")
  })

  it("ne touche ni à l'API, ni aux envois, ni à un autre site", async () => {
    const shell = shellOf("1", V1)
    await shell.install()
    expect(shell.respond(get("/api/v1/home"))).toBeNull()
    expect(shell.respond(navigation("/api/v1/home"))).toBeNull()
    expect(shell.respond(navigation("/trial/reports"))).toBeNull()
    expect(shell.respond(get("/assets/a-1.js", { method: "POST" }))).toBeNull()
    expect(shell.respond(new Request("https://ailleurs.example/assets/a-1.js"))).toBeNull()
    expect(shell.respond(get("/inconnu.png"))).toBeNull()
  })

  it("garde un fichier de l'app absent de la liste à sa première lecture, jamais une erreur", async () => {
    const shell = shellOf("1", V1)
    await shell.install()
    network.mockResolvedValueOnce(new Response("", { status: 404 }))
    await shell.respond(get("/assets/rare.woff2"))
    expect(await text(shell.respond(get("/assets/rare.woff2")))).toBe("réseau /assets/rare.woff2")
    down()
    expect(await text(shell.respond(get("/assets/rare.woff2")))).toBe("réseau /assets/rare.woff2")
  })

  it("cache effacé par Android et pas de réseau : une page le dit, en français", async () => {
    down()
    const reply = await shellOf("1", V1).respond(navigation("/"))
    expect(reply?.status).toBe(503)
    expect(await reply?.text()).toContain("Pas de connexion")
  })
})
