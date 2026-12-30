import { beforeAll, describe, expect, it } from "vitest"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { testApp, visitor, withDatabase } from "../support/index.ts"

const probe = (router: Router): void => {
  router.get("/api/probe/:text", open(), (c) => c.json({ text: c.req.param("text") }))
}
const render = async (): Promise<Response> => new Response("<p>écran</p>", { headers: { "Content-Type": "text/html" } })

withDatabase()
beforeAll(() => testApp(probe, { pages: render }))

describe("une adresse dont les octets ne sont pas de l'UTF-8 : 400, comme Rails", () => {
  for (const path of [
    "/courses/%ff",
    "/exercises/%FF",
    "/courses/%C3",
    "/exercises/a%e9b",
    "/courses?q=%ff",
    "/courses?q=100%",
    "/blog?utm_source=%E9",
    "/courses?%ff=1",
  ])
    it(path, async () => {
      const page = await visitor().get(path, { headers: { Accept: "text/html" } })
      expect(page.status).toBe(400)
      expect(page.text).toContain("Requête invalide")
    })

  it("l'API répond en JSON", async () => {
    expect(await visitor().get("/api/probe/%ff")).toMatchObject({ status: 400, json: { error: "refused" } })
  })

  it("un texte accentué, un « % » seul ou codé restent lisibles", async () => {
    expect((await visitor().get("/courses/%C3%A9t%C3%A9", { headers: { Accept: "text/html" } })).status).toBe(200)
    expect(await visitor().get("/api/probe/%C3%A9")).toMatchObject({ status: 200, json: { text: "é" } })
    expect((await visitor().get("/api/probe/100%")).status).toBe(200)
    expect((await visitor().get("/api/probe/%25ff")).status).toBe(200)
    expect((await visitor().get("/api/probe/a?q=%C3%A9+100%25%25ff")).status).toBe(200)
  })
})
