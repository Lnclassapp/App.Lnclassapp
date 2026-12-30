import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Window } from "happy-dom"
import { afterEach, describe, expect, it } from "vitest"
import { sitemapXml } from "#server/api/communication/sitemap.ts"
import sitemaps from "#server/api/communication/sitemaps.routes.ts"
import { configure, readConfig } from "#server/config.ts"
import { signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { publicCatalog } from "../catalog/public-support.ts"

withDatabase()
testApp(sitemaps)
afterEach(() => configure(null))
const canonicalHost = (host: string): void => configure(readConfig({ NODE_ENV: "test", CANONICAL_HOST: host }))
const updatedAt = (table: "articles" | "courses", { id }: { id: number }, date: string) =>
  db()
    .updateTable(table)
    .set({ updated_at: new Date(date) })
    .where("id", "=", id)
    .execute()
const urlsOf = (xml: string) =>
  [...xml.matchAll(/<url>\s*<loc>(.*?)<\/loc>(?:\s*<lastmod>(.*?)<\/lastmod>)?\s*<\/url>/g)].map(([, loc, lastmod]) => [
    loc,
    lastmod ?? null,
  ])
const read = async (headers = {}) => urlsOf((await visitor().get("/sitemap.xml", { headers })).text)
const STATIC = ["", "aide", "mission", "confidentialite", "conditions-utilisation", "conditions-vente", "blog"]

describe("/sitemap.xml", () => {
  it("l'accueil, l'aide, les pages publiques, le blog et chaque article publié avec sa date", () =>
    inRollback(async () => {
      const older = await create("articles", {
        status: "published",
        title: "Réviser le bac",
        slug: "reviser-le-bac",
        published_at: new Date("2026-09-01T08:00:00Z"),
      })
      const newer = await create("articles", {
        status: "published",
        title: "La rentrée",
        slug: "la-rentree",
        published_at: new Date("2026-09-20T08:00:00Z"),
      })
      await updatedAt("articles", older, "2026-09-25T10:30:00Z")
      await updatedAt("articles", newer, "2026-09-21T09:00:00Z")
      const reply = await visitor().get("/sitemap.xml")
      expect(reply.status).toBe(200)
      expect(reply.headers.get("Content-Type")).toMatch(/^application\/xml/)
      expect(reply.headers.get("Cache-Control")).toBe("max-age=3600, public")
      expect(reply.headers.get("Set-Cookie")).toBeNull()
      expect(urlsOf(reply.text)).toEqual([
        ...STATIC.map((path) => [`https://lnclass.com/${path}`, null]),
        ["https://lnclass.com/blog/la-rentree", "2026-09-21T09:00:00Z"],
        ["https://lnclass.com/blog/reviser-le-bac", "2026-09-25T10:30:00Z"],
      ])
    })())

  it("CC-21 : les pages du catalogue qui ont un cours publié, avec la date du plus récent, et elles seules", () =>
    inRollback(async () => {
      const { course, series } = await publicCatalog()
      const suites = await course("tle", "mathematiques", { series: series("d") })
      const sixieme = await course("6eme", "svt")
      await course("5eme", "mathematiques", { status: "draft" })
      await updatedAt("courses", suites, "2026-10-10T08:00:00Z")
      await updatedAt("courses", sixieme, "2026-10-12T09:00:00Z")
      expect((await read()).slice(STATIC.length)).toEqual([
        ["https://lnclass.com/niveaux", "2026-10-12T09:00:00Z"],
        ["https://lnclass.com/niveaux/6eme", "2026-10-12T09:00:00Z"],
        ["https://lnclass.com/niveaux/tle", "2026-10-10T08:00:00Z"],
        ["https://lnclass.com/niveaux/tle/d", "2026-10-10T08:00:00Z"],
        ["https://lnclass.com/matieres/mathematiques", "2026-10-10T08:00:00Z"],
        ["https://lnclass.com/matieres/svt", "2026-10-12T09:00:00Z"],
      ])
    })())

  it("sans cours publié, aucune adresse du catalogue ; ni brouillon ni article archivé", () =>
    inRollback(async () => {
      await (await publicCatalog()).course("tle", "mathematiques", { status: "archived" })
      for (const status of ["draft", "archived"]) await create("articles", { status, title: status, slug: status })
      expect((await read()).map(([loc]) => loc)).toEqual(STATIC.map((path) => `https://lnclass.com/${path}`))
    })())

  it("les octets du builder de Rails, un document valide, sans les pages hors ligne", () => {
    const catalog = { levels: [], series: [], materials: [] }
    const articles = [{ slug: "a", updatedAt: new Date("2026-09-21T09:00:00.123Z") }]
    const xml = sitemapXml({ online: ["mission"], articles, catalog })
    expect(xml).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://lnclass.com/</loc>
  </url>
  <url>
    <loc>https://lnclass.com/aide</loc>
  </url>
  <url>
    <loc>https://lnclass.com/mission</loc>
  </url>
  <url>
    <loc>https://lnclass.com/blog</loc>
  </url>
  <url>
    <loc>https://lnclass.com/blog/a</loc>
    <lastmod>2026-09-21T09:00:00Z</lastmod>
  </url>
</urlset>
`)
    const { documentElement: root } = new new Window().DOMParser().parseFromString(xml, "application/xml")
    expect([root.localName, root.namespaceURI]).toEqual(["urlset", "http://www.sitemaps.org/schemas/sitemap/0.9"])
  })

  it("les adresses suivent l'hôte canonique, jamais celui de la requête", () =>
    inRollback(async () => {
      canonicalHost("www.lnclass.com")
      for (const [loc] of await read({ Host: "example.org" })) expect(loc).toMatch(/^https:\/\/www\.lnclass\.com\//)
    })())

  it("un élève connecté lit le même plan, sans redirection", () =>
    inRollback(async () => {
      const { status, text } = await (await signInAs("student")).get("/sitemap.xml")
      expect([status, urlsOf(text)[0]?.[0]]).toEqual([200, "https://lnclass.com/"])
    })())
})

const HEAD = "# See https://www.robotstxt.org/robotstxt.html for documentation on how to use the robots.txt file\nUser-agent: *\n"
describe("/robots.txt", () => {
  const robots = (host: string) => visitor().get("/robots.txt", { headers: { Host: host } })

  it.each(["lnclass.com", "www.lnclass.com"])("CANONICAL_HOST %s : la production s'indexe et annonce son plan", async (canonical) => {
    canonicalHost(canonical)
    const { status, text, headers } = await robots("lnclass.com")
    expect([status, text]).toEqual([200, `${HEAD}Disallow:\n\nSitemap: https://${canonical}/sitemap.xml\n`])
    expect(headers.get("Content-Type")).toMatch(/^text\/plain/)
    expect(headers.get("Cache-Control")).toBe("max-age=86400, public")
    expect(headers.get("Set-Cookie")).toBeNull()
    expect(headers.get("X-Robots-Tag")).toBeNull()
  })

  it.each([
    ["app-staging.lnclass.com", "app-staging.lnclass.com"],
    ["app-develop.lnclass.com", "app-develop.lnclass.com"],
    ["app-staging.lnclass.com", "lnclass.com"],
    ["autre-hebergeur.example", "lnclass.com"],
    ["www.example.com", "lnclass.com"],
  ])("sur %s (CANONICAL_HOST %s), tout robot est refusé", async (host, canonical) => {
    canonicalHost(canonical)
    const { text, headers } = await robots(host)
    expect(text).toBe(`${HEAD}Disallow: /\n`)
    expect(headers.get("Cache-Control")).toBe("max-age=86400, public")
    expect(headers.get("X-Robots-Tag")).toBe("noindex, nofollow")
  })
})
