import { inRollback } from "@lnclass/db/testing"
import { offlineKeyFor } from "@lnclass/rails-compat"
import { beforeEach, expect, it } from "vitest"
import { keys } from "#server/config.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import type { PageContext } from "#server/http/pages.ts"
import { secret } from "#server/http/protection.ts"
import { type Client, signInAs, testApp, visitor, withDatabase } from "../support/index.ts"

withDatabase()
// Les adresses des cinq écrans gardés et de quelques autres, avec une réponse quelconque.
const KEPT = ["/api/students", "/api/teachers", "/api/courses/svt", "/api/exercises/e1", "/api/exercises/e1/offline_copy"]
const probe = (router: Router): void => {
  for (const path of [...KEPT, "/api/account", "/api/exercises/e1/offline_pack"]) router.get(path, open(), (c) => c.json({}))
  router.get("/api/courses/secrete", open(), secret(), (c) => c.json({}))
  router.get("/api/courses/absente", open(), (c) => c.json({}, 404))
  router.post("/api/courses/svt", open(), (c) => c.json({}))
}
/** La page appelle l'API et recopie l'en-tête reçu dans son corps. */
async function render(_: Request, { apiFetch }: PageContext): Promise<Response> {
  const kept = (await apiFetch("/api/courses/svt")).headers.get("Lnclass-Offline")
  return new Response(String(kept), { headers: { "Content-Type": "text/html" } })
}
beforeEach(() => testApp(probe, { pages: render }))
const mark = async (client: Client, path: string) => {
  const { headers } = await client.get(path)
  return [headers.get("Lnclass-Offline"), headers.get("Lnclass-Offline-Key")]
}
const NEVER = [null, null]

it(
  "les données des cinq écrans gardés portent « keep » et la clé du compte connecté",
  inRollback(async () => {
    const client = await signInAs("student")
    for (const path of KEPT) expect(await mark(client, path), path).toEqual(["keep", offlineKeyFor(keys(), client.user.id)])
  }),
)

it(
  "rien pour un visiteur, un autre écran, le corrigé, un secret, une erreur, un envoi",
  inRollback(async () => {
    for (const path of KEPT) expect(await mark(visitor(), path), path).toEqual(NEVER)
    const client = await signInAs("student")
    for (const path of ["/api/account", "/api/exercises/e1/offline_pack", "/api/courses/secrete", "/api/courses/absente"])
      expect(await mark(client, path), path).toEqual(NEVER)
    expect((await client.post("/api/courses/svt", {})).headers.get("Lnclass-Offline")).toBeNull()
  }),
)

it(
  "l'appel fait par la page elle-même n'est pas marqué : c'est la page qui l'est",
  inRollback(async () => {
    const reply = await (await signInAs("student")).get("/courses/svt")
    expect([reply.text, reply.headers.get("Lnclass-Offline")]).toEqual(["null", "keep"])
  }),
)
