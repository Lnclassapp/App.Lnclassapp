import { beforeEach, expect, test } from "vitest"
import { IllustrationInput } from "../../../src/communication/dtos/illustration-input.ts"
import { Illustration, type Shape } from "../../../src/communication/entities/illustration.ts"
import { ManageIllustrationsPolicy } from "../../../src/communication/policies/manage-illustrations-policy.ts"
import type { Drawing } from "../../../src/communication/ports/drawing-reader-port.ts"
import type { IllustrationRepositoryPort } from "../../../src/communication/ports/illustration-repository-port.ts"
import { AddIllustration } from "../../../src/communication/use-cases/add-illustration.ts"
import { failure, type Result, success } from "../../../src/shared/result.ts"
import { bytes, codeOf, contentTeam, FakeTransaction, illustration, OUTSIDERS, partial, refusal, unwrap, upload } from "../fakes.ts"

const RECT: Shape = { name: "rect", attributes: { width: "48", height: "48" }, children: [] }
const DRAWING = success<Drawing>({ viewBox: "0 0 64 64", shapes: [RECT] })
const FULL = { code: "invalid", errors: { file: [{ code: "library_full", count: 50 }] } }
const { LIBRARY_CAP, MAX_BYTES } = Illustration
const SVG = bytes('<svg viewBox="0 0 64 64"><rect width="48" height="48"/></svg>')
const svg = upload(SVG)
const refused = (reason: string): Result<Drawing> => failure("invalid", { file: [reason] })

/** active : les illustrations encore proposées ; addedMeanwhile : celles qu'un autre ajout aura écrites quand le verrou est obtenu. */
const setup = () => {
  const state = { active: 0, addedMeanwhile: 0, created: [] as Illustration[], calls: [] as string[], reads: [] as Uint8Array[] }
  const illustrations = partial<IllustrationRepositoryPort>({
    lockLibrary: async () => {
      state.calls.push("lock")
      state.active += state.addedMeanwhile
      return true
    },
    available: async () => {
      state.calls.push("count")
      return Array.from({ length: state.active + state.created.length }, () => illustration())
    },
    create: async ({ illustration: added }) => {
      state.calls.push("create")
      state.created.push(added)
      return new Illustration({ ...added, id: state.created.length, publicId: `ill0000000000${state.created.length}` })
    },
  })
  return { state, illustrations, transaction: new FakeTransaction() }
}
let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})

/** Le port de lecture rend `read` ; les octets reçus par cet ajout sont gardés dans reads. */
const add = (
  dto: IllustrationInput,
  { by = contentTeam(), read = DRAWING }: { by?: ReturnType<typeof contentTeam> | null; read?: Result<Drawing> } = {},
) => {
  s.state.reads = []
  const drawings = {
    read: async (input: { bytes: Uint8Array }) => {
      s.state.reads.push(input.bytes)
      return read
    },
  }
  const { illustrations, transaction } = s
  return new AddIllustration({ illustrations, drawings, transaction, policy: new ManageIllustrationsPolicy() }).call({ actor: by, dto })
}
const bus = (file = svg) => new IllustrationInput({ name: "Bus", file })

test("AV-08 : l'équipe ajoute « Bus scolaire » : ses formes reconstruites, à son nom, dans une transaction", async () => {
  const result = await add(new IllustrationInput({ name: "  Bus   scolaire ", file: svg }))

  expect(unwrap(result)).toMatchObject({ id: 1, publicId: "ill00000000001", name: "Bus scolaire" })
  expect(s.state.created).toEqual([new Illustration({ name: "Bus scolaire", viewBox: "0 0 64 64", shapes: [RECT], createdById: 7 })])
  expect(s.state.reads).toEqual([SVG])
  expect(s.transaction.calls).toBe(1)
})

test("AV-08 : le fichier est lu en entier jusqu'à 50 Ko, en octets bruts", async () => {
  const content = bytes(`<svg>${"é".repeat(100)}</svg>`)
  await add(bus(upload(content)))

  expect(s.state.reads).toEqual([content])
})

test("AV-11 : hors de l'équipe : forbidden, rien n'est lu ni écrit", async () => {
  for (const by of OUTSIDERS) {
    expect(codeOf(await add(bus(), { by })), by?.role).toBe("forbidden")
    expect(s.state.reads).toEqual([])
  }
  expect(s.state.calls).toEqual([])
  expect(s.transaction.calls).toBe(0)
})

test.each(["unsafe", "not_svg", "empty"])(
  "AV-09 : un dessin refusé par la lecture (%s) donne sa raison sous « Dessin » ; rien n'est écrit",
  async (reason) => {
    expect(refusal(await add(bus(), { read: refused(reason) }))).toEqual({ code: "invalid", errors: { file: [reason] } })
    expect(s.state.created).toEqual([])
    expect(s.transaction.calls).toBe(0)
  },
)

test("AV-09 : un fichier de plus de 50 Ko est refusé avant toute lecture", async () => {
  const read = () => {
    throw new Error("le fichier ne devait pas être lu")
  }

  expect(refusal(await add(new IllustrationInput({ name: "Bus", file: { size: MAX_BYTES + 1, read } })))).toEqual({
    code: "invalid",
    errors: { file: [{ code: "too_heavy", count: 50 }] },
  })
  expect(s.state.reads).toEqual([])
  expect(s.state.created).toEqual([])
})

test("un fichier de 50 Ko tout juste est lu ; d'un poids annoncé trompeur, jamais plus de 50 Ko ne passent", async () => {
  await add(bus(upload(new Uint8Array(MAX_BYTES))))
  expect(s.state.reads.map(({ length }) => length)).toEqual([MAX_BYTES])

  await add(bus({ size: 10, read: () => new Uint8Array(MAX_BYTES * 2) }))
  expect(s.state.reads.map(({ length }) => length)).toEqual([MAX_BYTES])
})

test("un fichier vide est confié à la lecture, qui le refuse", async () => {
  expect(refusal(await add(bus(upload(bytes(""))), { read: refused("not_svg") })).errors).toEqual({ file: ["not_svg"] })
  expect(s.state.reads).toEqual([bytes("")])
})

test.each([
  ["sans fichier", { name: "Bus" }, DRAWING, { file: ["blank"] }, 0],
  ["sans nom ni fichier", {}, DRAWING, { name: ["blank"], file: ["blank"] }, 0],
  ["nom vide", { name: "   ", file: svg }, DRAWING, { name: ["blank"] }, 1],
  ["nom de 31 caractères", { name: "B".repeat(31), file: svg }, DRAWING, { name: [{ code: "too_long", count: 30 }] }, 1],
  ["sans nom, dessin refusé", { file: svg }, refused("unsafe"), { name: ["blank"], file: ["unsafe"] }, 1],
])("%s : les raisons s'affichent ensemble, le dessin n'est lu que s'il y en a un", async (_case, fields, read, errors, reads) => {
  expect(refusal(await add(new IllustrationInput(fields), { read }))).toEqual({ code: "invalid", errors })
  expect(s.state.reads).toHaveLength(reads)
  expect(s.state.created).toEqual([])
})

test("la bibliothèque est plafonnée à 50 illustrations actives : la 51e est refusée sans rien lire ni écrire", async () => {
  s.state.active = LIBRARY_CAP

  expect(LIBRARY_CAP).toBe(50)
  expect(refusal(await add(bus()))).toEqual(FULL)
  expect(s.state.reads).toEqual([])
  expect(s.state.created).toEqual([])
  expect(s.transaction.calls).toBe(0)
})

// L'ordre des appels seulement : le verrou lui-même se prouve sur deux connexions, dans le repository.
test("le plafond est recompté sous le verrou, dans la transaction : un ajout fait entre-temps le remplit", async () => {
  Object.assign(s.state, { active: LIBRARY_CAP - 1, addedMeanwhile: 1 })

  expect(refusal(await add(bus()))).toEqual(FULL)
  expect(s.state.calls).toEqual(["count", "lock", "count"])
  expect(s.transaction.calls).toBe(1)
})

test("sous le verrou, une bibliothèque de 49 reçoit l'ajout : compte, verrou, recompte, écriture", async () => {
  s.state.active = LIBRARY_CAP - 1

  expect(codeOf(await add(bus()))).toBe("ok")
  expect(s.state.calls).toEqual(["count", "lock", "count", "create"])
})

test("avec 49 illustrations actives, l'ajout passe ; la suivante est refusée", async () => {
  s.state.active = LIBRARY_CAP - 1

  expect(codeOf(await add(bus()))).toBe("ok")
  expect(refusal(await add(bus()))).toEqual(FULL)
  expect(s.state.created).toHaveLength(1)
})

test("AV-09 : des formes interdites rendues par le port ne sont pas écrites : seules les formes permises le sont", async () => {
  const forbidden = [
    { name: "script", attributes: {}, children: [] },
    { name: "rect", attributes: { onload: "alert(1)" }, children: [] },
    { name: "path", attributes: { d: "M0 0" }, children: [RECT] },
    { name: "rect", attributes: { width: "url(#a)" }, children: [] },
    "<script>alert(1)</script>",
  ]

  expect(codeOf(await add(bus(), { read: success({ viewBox: "0 0 64 64", shapes: [...forbidden, RECT] }) }))).toBe("ok")
  expect(s.state.created.map(({ shapes }) => shapes)).toEqual([[RECT]])
})

test.each<[string, Drawing]>([
  ["aucune forme permise", { viewBox: "0 0 64 64", shapes: [{ name: "script", attributes: {}, children: [] }] }],
  ["viewBox piégée", { viewBox: '0 0 64 64" onload="alert(1)', shapes: [RECT] }],
  ["sans viewBox", { viewBox: null, shapes: [RECT] }],
  ["sans formes", { viewBox: "0 0 64 64 ", shapes: null }],
])("AV-09 : %s : le dessin est vide, rien n'est écrit", async (_case, drawing) => {
  expect(refusal(await add(bus(), { read: success(drawing) }))).toEqual({ code: "invalid", errors: { file: ["empty"] } })
  expect(s.state.created).toEqual([])
  expect(s.transaction.calls).toBe(0)
})

test("un nom de 30 caractères est accepté", async () => {
  expect(codeOf(await add(new IllustrationInput({ name: "B".repeat(30), file: svg })))).toBe("ok")
})
