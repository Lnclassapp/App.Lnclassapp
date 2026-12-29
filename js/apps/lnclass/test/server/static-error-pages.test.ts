import { type DefaultTreeAdapterTypes, defaultTreeAdapter, parse } from "parse5"
import { beforeEach, describe, expect, it } from "vitest"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { captureLogs } from "#server/http/log.ts"
import type { PageContext } from "#server/http/pages.ts"
import { testApp, visitor, withDatabase } from "../support/index.ts"

withDatabase()
const PAGES = {
  "400": "Requête invalide",
  "404": "Page introuvable",
  "422": "Modification refusée",
  "500": "Une erreur est survenue",
}
const HTML = { headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" } }

const probe = (router: Router): void => {
  router.get("/api/probe/failure", open(), () => {
    throw new Error("détail interne")
  })
  router.get("/api/probe/failed-list", open(), (c) => c.json({ failed: true }, 500))
}
/** ?api= : le statut de la page est celui de l'appel, comme loadScreen. */
async function render(request: Request, { apiFetch }: PageContext): Promise<Response> {
  const url = new URL(request.url)
  const path = url.searchParams.get("api")
  const status = path ? (await apiFetch(path)).status : Number(url.searchParams.get("status") ?? 404)
  return new Response("<p>écran</p>", { status, headers: { "Content-Type": "text/html; charset=utf-8" } })
}
beforeEach(() => {
  captureLogs(() => {})
  return testApp(probe, { pages: render })
})

function elements(html: string): DefaultTreeAdapterTypes.Element[] {
  const found: DefaultTreeAdapterTypes.Element[] = []
  const walk = (node: DefaultTreeAdapterTypes.ParentNode): void => {
    for (const child of node.childNodes) {
      if (!defaultTreeAdapter.isElementNode(child)) continue
      found.push(child)
      walk(child)
    }
  }
  walk(parse(html))
  return found
}
const textOf = (element: DefaultTreeAdapterTypes.Element | undefined): string =>
  (element?.childNodes ?? []).map((node) => (defaultTreeAdapter.isTextNode(node) ? node.value : "")).join("")
const heading = (html: string): string => textOf(elements(html).find(({ tagName }) => tagName === "h1"))

describe("les pages statiques", () => {
  for (const [code, title] of Object.entries(PAGES))
    it(`/${code}.html est une page française titrée « ${title} », avec un lien vers l'accueil`, async () => {
      const { status, headers, text } = await visitor().get(`/${code}.html`)
      expect([status, headers.get("Content-Type")]).toEqual([200, "text/html; charset=UTF-8"])
      const page = elements(text)
      const one = (tag: string) => page.filter(({ tagName }) => tagName === tag)
      const attribute = (tag: string, name: string) => one(tag).map(({ attrs }) => attrs.find((attr) => attr.name === name)?.value)
      expect(attribute("html", "lang")).toEqual(["fr"])
      expect(one("title").map(textOf)).toEqual([`${title} · Lnclass`])
      expect(one("h1").map(textOf)).toEqual([title])
      expect(attribute("meta", "content")).toContain("width=device-width, initial-scale=1")
      expect(one("a").map((link) => [link.attrs.find(({ name }) => name === "href")?.value, textOf(link)])).toEqual([
        ["/", "Revenir à l'accueil"],
      ])
      expect([...one("script"), ...one("link"), ...one("img")]).toEqual([])
      expect(text).not.toMatch(/https?:\/\//)
      // Rails les sert sans CSP ; ici le style passe par le nonce de la réponse.
      expect(headers.get("Content-Security-Policy")).toContain(`'nonce-${attribute("style", "nonce")[0]}'`)
    })
})

describe("qui les reçoit", () => {
  it("un navigateur : la page et le statut ; l'API : du JSON", async () => {
    const unknown = await visitor().get("/inconnue/x", HTML)
    expect([unknown.status, heading(unknown.text)]).toEqual([404, PAGES["404"]])
    expect(await visitor().get("/api/inconnue/x", HTML)).toMatchObject({ status: 404, json: { error: "not_found" } })
    expect(await visitor().get("/inconnue/x", { headers: { Accept: "application/json" } })).toMatchObject({
      status: 404,
      json: { error: "not_found" },
    })
  })

  it("un formulaire venu d'un autre site : 422", async () => {
    const headers = { ...HTML.headers, Origin: "https://evil.example" }
    const forged = await visitor().post("/session", undefined, { headers })
    expect([forged.status, heading(forged.text)]).toEqual([422, PAGES["422"]])
  })

  it("une panne pendant le rendu : 500, sans son détail ; un écran qui dit lui-même son échec reste", async () => {
    const crashed = await visitor().get("/students?api=/api/probe/failure", HTML)
    expect([crashed.status, heading(crashed.text)]).toEqual([500, PAGES["500"]])
    expect(crashed.text).not.toContain("détail interne")
    expect(await visitor().get("/students?api=/api/probe/failed-list", HTML)).toMatchObject({ status: 500, text: "<p>écran</p>" })
  })

  it("une adresse connue de Rails dont l'objet manque garde l'écran de l'application ; une requête mal formée, non", async () => {
    expect(await visitor().get("/courses/inconnue", HTML)).toMatchObject({ status: 404, text: "<p>écran</p>" })
    expect(await visitor().get("/r/inconnue", HTML)).toMatchObject({ status: 404, text: "<p>écran</p>" })
    const short = await visitor().get("/inconnue", HTML)
    expect([short.status, heading(short.text)]).toEqual([404, PAGES["404"]])
    const malformed = await visitor().get("/students?status=400", HTML)
    expect([malformed.status, heading(malformed.text)]).toEqual([400, PAGES["400"]])
  })
})
