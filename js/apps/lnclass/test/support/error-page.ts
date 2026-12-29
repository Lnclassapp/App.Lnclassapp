import { expect } from "vitest"
import type { Client } from "./index.ts"

const BROWSER = { headers: { Accept: "text/html,application/xhtml+xml,image/avif,*/*;q=0.8" } }
const TAG = { headers: { Accept: "image/avif,image/webp,*/*;q=0.8" } }

/** Un fichier absent : la page « Page introuvable » pour un navigateur ; du JSON pour une balise <img>, et toujours sous `/api`. */
export async function expectNotFoundPage(client: Client, address: string): Promise<void> {
  const page = await client.get(address, BROWSER)
  expect([page.status, page.headers.get("Content-Type")], address).toEqual([404, expect.stringContaining("text/html")])
  expect(page.text, address).toContain("Page introuvable")
  await expectRefusal(client, address, [404, { error: "not_found" }])
}

/** Un fichier refusé : une page en 403 pour un navigateur (pages.test.ts : le cadre y reçoit le refus) ; du JSON pour le reste. */
export async function expectForbiddenPage(client: Client, address: string): Promise<void> {
  const page = await client.get(address, BROWSER)
  expect([page.status, page.headers.get("Content-Type")], address).toEqual([403, expect.stringContaining("text/html")])
  await expectRefusal(client, address, [403, { error: "forbidden" }])
}

async function expectRefusal(client: Client, address: string, refusal: [number, object]): Promise<void> {
  for (const reply of [await client.get(address, TAG), await client.get(`/api${address}`, BROWSER)])
    expect([reply.status, reply.json], address).toEqual(refusal)
}
