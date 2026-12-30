import { beforeEach, describe, expect, it, vi } from "vitest"
import { ApiFailure } from "../../src/lib/api.ts"
import { type Loaded, load, readContent, saveContent } from "../../src/lib/content.ts"
import { type Draft, draftSaver, newDraft } from "../../src/lib/drafts.ts"
import { parseIdentity } from "../../src/lib/identity.ts"
import { blankPhone, packOf } from "../support.ts"

beforeEach(async () => {
  await blankPhone()
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

async function seen(source: { read: () => Promise<string | null>; fetch: () => Promise<string>; save?: () => Promise<void> }) {
  const states: Loaded<string>[] = []
  await load({ save: async () => undefined, ...source }, (state) => states.push(state))
  return states.map((state) => (state.state === "ready" ? `${state.data}${state.fresh ? " (frais)" : ""}` : JSON.stringify(state)))
}
const fail = async () => {
  throw new ApiFailure("network")
}

describe("le téléphone d'abord, le réseau ensuite", () => {
  it("montre ce qui est gardé avant même la réponse du serveur", async () => {
    expect(await seen({ read: async () => "gardé", fetch: async () => "neuf" })).toEqual(["gardé", "neuf (frais)"])
  })
  it("sans réseau, garde l'écran ; sans rien, dit pourquoi", async () => {
    expect(await seen({ read: async () => "gardé", fetch: fail })).toEqual(["gardé"])
    expect(await seen({ read: async () => null, fetch: fail })).toEqual(['{"state":"failed","reason":"network"}'])
  })
  it("téléphone illisible ou plein : la page du serveur s'affiche quand même", async () => {
    const broken = async () => {
      throw new Error("base refusée")
    }
    expect(await seen({ read: broken, fetch: async () => "neuf", save: broken })).toEqual(["neuf (frais)"])
  })
  it("chaque compte a ses pages", async () => {
    const pack = packOf()
    await saveContent("awa", "pack", "e", pack)
    expect(await readContent("awa", "pack", "e")).toEqual(pack)
    expect(await readContent("koffi", "pack", "e")).toBeNull()
  })
})

describe("le brouillon", () => {
  it("garde toujours la dernière réponse, sans écrire toutes les autres", async () => {
    const written: Draft[] = []
    const slow = async (draft: Draft) => {
      await new Promise((resolve) => setTimeout(resolve, 5))
      written.push(draft)
    }
    const saver = draftSaver(slow, () => undefined)
    const drafts = Array.from({ length: 20 }, (_, index) => newDraft(packOf(), new Date(index)))
    for (const draft of drafts) saver.push(draft)
    await saver.settle()
    expect(written).toEqual([drafts[0], drafts[19]])
  })
})

it("un élève connecté illisible vaut personne, jamais un écran cassé", () => {
  for (const value of [null, undefined, "x", {}, { public_id: "" }, { public_id: "a" }]) expect(parseIdentity(value)).toBeNull()
  expect(parseIdentity({ public_id: "a", first_name: "Awa", token: "secret" })).toEqual({
    public_id: "a",
    first_name: "Awa",
    expired: false,
  })
})
