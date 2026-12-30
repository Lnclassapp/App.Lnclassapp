import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { afterEach, expect, it } from "vitest"
import type { ImportStartedReply, ImportsModel, NewImportModel, ShowImportModel } from "#contracts/teams/imports.ts"
import imports from "#server/api/teams/imports.routes.ts"
import { ImportFileStore } from "#server/infrastructure/catalog/repositories/import-file-store.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { importReport, row, rows, seedReferential, testStorage } from "../../../catalog/repositories/support.ts"
import { expectRights, type SignedInClient, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
testStorage()
testApp(imports)

let sent: [string, object | undefined][] = []
const openQueue = (accepts = true) =>
  setQueue({
    async enqueue(name, payload) {
      if (accepts) sent.push([name, payload])
      return accepts
    },
  })
afterEach(() => {
  setQueue(null)
  sent = []
})

const PATH = "/api/teams/imports"
const member = (): Promise<SignedInClient> => signInAs("team", { team_role: "admin" })
const form = (kind: string, files: readonly (readonly [string, string | Uint8Array])[]): FormData => {
  const data = new FormData()
  data.append("kind", kind)
  for (const [name, content] of files) data.append("files[]", new File([content as string], name, { type: "application/json" }))
  return data
}
const megabytes = (count: number) => new Uint8Array(count * 1024 * 1024).fill(120)
const reportCount = async () => (await rows("import_reports")).length
const done = () => ({ finished_at: new Date() })
const show = async (publicId: string, client?: SignedInClient) =>
  (await (client ?? (await member())).get<ShowImportModel>(`${PATH}/${publicId}`)).json

it(
  "l'équipe seulement, sur les quatre adresses, rapport d'une génération compris",
  inRollback(async () => {
    const report = await importReport({ kind: "classrooms", checksum_sha256: null })
    const only = (team: number) => ({ visitor: 401, student: 403, teacher: 403, school_admin: 403, team })
    await expectRights(`GET ${PATH}`, only(200))
    await expectRights(`GET ${PATH}/new?kind=schools`, only(200))
    await expectRights(`GET ${PATH}/${report.public_id}`, only(200))
    // IM-10 : plusieurs fichiers n'y changent rien.
    const files = form("course_tree", [
      ["a.json", "{}"],
      ["b.json", "{}"],
    ])
    openQueue()
    await expectRights(`POST ${PATH}`, only(200), { body: files })
    expect(await reportCount()).toBe(1)
  }),
)

it(
  "la liste : les plus récents d'abord, filtrés par type ; un type inconnu ne filtre rien",
  inRollback(async () => {
    const author = await create("users", { role: "team", team_role: "admin", first_name: "Awa", last_name: "Koné" })
    const at = new Date("2026-09-25T10:00:00Z")
    const schools = await importReport({
      imported_by_id: author.id,
      status: "completed",
      files: [{ name: "ecoles.json" }, { name: "autres.json" }],
      total_count: 14,
      imported_count: 12,
      skipped_count: 1,
      error_count: 1,
      created_at: at,
      ...done(),
    })
    await importReport({ kind: "drenas", status: "rejected", created_at: new Date(at.getTime() + 1000), ...done() })
    const client = await member()

    const all = (await client.get<ImportsModel>(PATH)).json
    expect([all.kind, all.imports.map(({ kind }) => kind)]).toEqual([null, ["drenas", "schools"]])
    expect(all.imports[1]).toEqual({
      publicId: schools.public_id,
      kind: "schools",
      filename: "ecoles.json",
      fileCount: 2,
      status: "completed",
      importedCount: 12,
      skippedCount: 1,
      errorCount: 1,
      importedByName: "Awa Koné",
      createdAt: at.toISOString(),
    })
    const drenas = (await client.get<ImportsModel>(`${PATH}?kind=drenas`)).json
    expect([drenas.kind, drenas.imports.map(({ status }) => status)]).toEqual(["drenas", ["rejected"]])
    expect((await client.get<ImportsModel>(`${PATH}?kind=unknown`)).json).toMatchObject({ kind: null, imports: [{}, {}] })
    expect((await client.get<ImportsModel>(`${PATH}?kind=classrooms`)).json).toEqual({ kind: "classrooms", imports: [] })
  }),
)

// ADR-0113 §4.4 : l'import d'exercices seuls est retiré.
it(
  "un type retiré : ses rapports se lisent encore, il n'a plus de formulaire ; un type inconnu non plus",
  inRollback(async () => {
    const old = await importReport({ kind: "exercises", status: "completed", ...done() })
    const client = await member()
    expect((await client.get<ImportsModel>(PATH)).json.imports).toHaveLength(1)
    expect((await client.get(`${PATH}/${old.public_id}`)).status).toBe(200)
    for (const kind of ["?kind=exercises", "?kind=unknown", "?kind=", ""]) expect((await client.get(`${PATH}/new${kind}`)).status).toBe(404)
    expect((await client.post(PATH, form("unknown", [["a.json", "{}"]]))).status).toBe(404)
    expect((await client.get(`${PATH}/inconnu`)).status).toBe(404)
  }),
)

it(
  "le formulaire porte ce que cite l'aide de son type : slugs des DRENA, ou niveaux, séries et matières",
  inRollback(async () => {
    const client = await member()
    const help = async (kind: string) => (await client.get<NewImportModel>(`${PATH}/new?kind=${kind}`)).json
    expect(await help("schools")).toEqual({ kind: "schools", referential: null, drenas: [] })
    expect(await help("course_tree")).toEqual({ kind: "course_tree", referential: { levels: [], materials: [] }, drenas: null })
    expect(await help("drenas")).toEqual({ kind: "drenas", referential: null, drenas: null })

    await create("drenas", { name: "Abidjan 2", slug: "drena-abidjan-2" })
    await seedReferential()
    expect((await help("schools")).drenas).toEqual([{ slug: "drena-abidjan-2", name: "Abidjan 2" }])
    const { referential } = await help("course_tree")
    expect(referential?.levels.find(({ name }) => name === "3ème")).toEqual({ name: "3ème", series: [] })
    expect(referential?.levels.some(({ series }) => series.length > 1)).toBe(true)
    expect(Object.keys(referential?.materials[0] ?? {})).toEqual(["name", "shortname"])
  }),
)

const blank = "Choisissez au moins un fichier .json."
it.each<[string, () => object, Record<string, string[]>]>([
  [
    "plus de 20 Mo",
    () => form("schools", [["ecoles.json", new Uint8Array(ImportKind.MAX_BYTES + 1)]]),
    { files: ["« ecoles.json » dépasse 20 Mo."] },
  ],
  ["pas un .json", () => form("schools", [["ecoles.csv", "{}"]]), { files: ["« ecoles.csv » n'est pas un fichier .json."] }],
  ["aucun fichier", () => ({ kind: "schools" }), { files: [blank] }],
  [
    "du texte à la place du fichier",
    () => {
      const data = form("schools", [])
      data.append("files[]", "pas un fichier")
      return data
    },
    { files: [blank] },
  ],
  [
    "IM-09 : deux fichiers pour un type à un fichier",
    () =>
      form("schools", [
        ["ecoles.json", "{}"],
        ["autres.json", "{}"],
      ]),
    { files: ["Vous avez choisi 2 fichiers : 1 au plus."] },
  ],
  [
    "IM-07 : 51 fiches de cours",
    () =>
      form(
        "course_tree",
        Array.from({ length: 51 }, (_, index) => [`cours-${index}.json`, "{}"] as const),
      ),
    { files: ["Vous avez choisi 51 fichiers : 50 au plus."] },
  ],
  [
    "IM-07 : 50 Mo et un octet",
    () =>
      form("course_tree", [
        ["0.json", megabytes(20)],
        ["1.json", megabytes(20)],
        ["2.json", megabytes(10)],
        ["un-octet.json", "x"],
      ]),
    { files: ["Les fichiers font 50,0 Mo au total : 50 Mo au plus."] },
  ],
])("envoi refusé, rien n'est créé : %s", (_, body, errors) =>
  inRollback(async () => {
    openQueue()
    const reply = await (await member()).post(PATH, body())
    expect([reply.status, reply.json]).toEqual([422, { errors }])
    expect([await reportCount(), sent]).toEqual([0, []])
  })(),
)

// B-008 : une requête forgée est un type inconnu ou un envoi refusé, jamais une erreur du serveur.
it(
  "un corps forgé répond 404",
  inRollback(async () => {
    const client = await member()
    for (const body of [{}, { kind: { x: "1" } }, { kind: 3 }, { kind: ["schools"] }, undefined])
      expect((await client.post(PATH, body)).status).toBe(404)
  }),
)

it(
  "le type de l'adresse passe avant celui du corps ; vide, il ne compte pas",
  inRollback(async () => {
    const client = await member()
    const missing = { errors: { files: ["Choisissez au moins un fichier .json."] } }
    for (const body of [{}, { import: "forged" }, { kind: { x: "1" } }, { kind: "unknown" }]) {
      const reply = await client.post(`${PATH}?kind=schools`, body)
      expect([reply.status, reply.json]).toEqual([422, missing])
    }
    expect((await client.post(`${PATH}?kind=unknown`, { kind: "schools" })).status).toBe(404)
    expect((await client.post(`${PATH}?kind=%20`, { kind: "schools" })).status).toBe(422)

    openQueue()
    expect((await client.post(`${PATH}?kind=drenas`, form("schools", [["a.json", "{}"]]))).status).toBe(200)
    expect(await rows("import_reports")).toMatchObject([{ kind: "drenas" }])
  }),
)

it(
  "un envoi accepté : le rapport en file, sa tâche lancée, le message et ce que montrent le suivi et la nouvelle ligne",
  inRollback(async () => {
    openQueue()
    const client = await member()
    const reply = await client.post<ImportStartedReply>(PATH, form("schools", [["ecoles.json", '{"schools":[]}']]))
    const [report] = await rows("import_reports")
    expect(reply.status).toBe(200)
    expect(reply.json).toMatchObject({
      redirect: `/teams/imports/${report?.public_id}`,
      flash: { kind: "notice", message: "Import lancé." },
      import: { publicId: report?.public_id, kind: "schools", filename: "ecoles.json", fileCount: 1, status: "queued", isStalled: false },
    })
    expect(report?.imported_by_id).toBe(client.user.id)
    expect(sent).toEqual([["school/import_schools", { reportId: report?.id }]])
  }),
)

it(
  "DR-07 : un fichier de DRENA part vers la tâche des DRENA",
  inRollback(async () => {
    openQueue()
    const client = await member()
    expect((await client.post(PATH, form("drenas", [["drenas.json", "{}"]]))).status).toBe(200)
    expect(await rows("import_reports")).toMatchObject([{ kind: "drenas", status: "queued", imported_by_id: client.user.id }])
    expect(sent.map(([name]) => name)).toEqual(["school/import_drenas"])
  }),
)

it(
  "IM-01 : plusieurs fiches de cours font un seul rapport, noms dans l'ordre d'envoi, deux noms identiques distingués",
  inRollback(async () => {
    openQueue()
    const files = [
      ["cours.json", "{}"],
      ["a.json", "[]"],
      ["cours.json", "{ }"],
    ] as const
    const reply = await (await member()).post<ImportStartedReply>(PATH, form("course_tree", files))
    const [report, ...others] = await rows("import_reports")
    expect(others).toEqual([])
    expect(reply.json.import).toMatchObject({ filename: "cours.json", fileCount: 3 })
    expect(report?.files).toMatchObject([{ name: "cours.json" }, { name: "a.json" }, { name: "cours.json (2)" }])
    expect((await new ImportFileStore().read({ reportId: report?.id ?? 0 })).map(({ content }) => content)).toEqual(["{}", "[]", "{ }"])
    expect(sent.map(([name]) => name)).toEqual(["catalog/import_course_tree"])
  }),
)

it(
  "un second import du même type pendant que l'un tourne est refusé avec sa raison",
  inRollback(async () => {
    openQueue()
    await importReport({ status: "queued", created_at: new Date(), updated_at: new Date() })
    const reply = await (await member()).post(PATH, form("schools", [["ecoles.json", "{}"]]))
    expect([reply.status, reply.json]).toEqual([422, { errors: { kind: ["Un import de ce type est déjà en cours."] } }])
    expect([await reportCount(), sent]).toEqual([1, []])
  }),
)

it(
  "un rapport fini : compteurs, détails, fichiers et erreurs, sans rien de plus que l'écran",
  inRollback(async () => {
    const finishedAt = new Date("2026-09-25T10:00:00Z")
    const reason = { code: "json_invalid", params: {} }
    const report = await importReport({
      kind: "course_tree",
      status: "completed",
      total_count: 4,
      imported_count: 1,
      skipped_count: 1,
      error_count: 2,
      details: JSON.stringify({ questions_created: 77 }),
      finished_at: finishedAt,
      import_errors: JSON.stringify([{ path: "courses[0].name", code: "blank", params: {}, file: "a.json" }]),
      files: [
        { name: "a.json", byte_size: 9, status: "read", imported: 1, skipped: 1, errors: 2 },
        { name: "c.json", byte_size: 9, status: "rejected", reason },
      ],
    })
    const { regeneration, import: shown } = await show(report.public_id)
    expect(regeneration).toBeNull()
    expect(shown).toMatchObject({
      status: "completed",
      finishedAt: finishedAt.toISOString(),
      totalCount: 4,
      importedCount: 1,
      skippedCount: 1,
      errorCount: 2,
      details: { questions_created: 77 },
      importErrors: [{ path: "courses[0].name", code: "blank", params: {}, file: "a.json" }],
      files: [
        { name: "a.json", status: "read", reason: null, imported: 1, skipped: 1, errors: 2 },
        { name: "c.json", status: "rejected", reason, imported: null, skipped: null, errors: null },
      ],
    })
    expect(JSON.stringify(shown)).not.toMatch(/"(id|byte_size|byteSize|checksum\w*)":/)
  }),
)

it(
  "une erreur notée sans paramètres se lit avec des paramètres vides",
  inRollback(async () => {
    const report = await importReport({
      status: "rejected",
      ...done(),
      import_errors: JSON.stringify([{ path: "schools[0].name", code: "blank" }]),
      files: [{ name: "a.json", byte_size: 9, status: "rejected", reason: { code: "json_invalid" } }],
    })
    expect((await show(report.public_id)).import).toMatchObject({
      importErrors: [{ path: "schools[0].name", code: "blank", params: {}, file: null }],
      files: [{ name: "a.json", reason: { code: "json_invalid", params: {} } }],
    })
  }),
)

// UDR-0105, RM-12, RM-23.
it(
  "une régénération nomme sa DRENA ou son établissement, null s'il est supprimé ; jamais un code",
  inRollback(async () => {
    const drena = await create("drenas", { name: "Abidjan 1" })
    const school = await create("schools", { name: "Lycée Moderne de Cocody", drena_id: drena.id })
    const client = await signInAs("team", { team_role: "content" })
    const regeneration = async (kind: string, selection: Record<string, unknown>) => {
      const details = JSON.stringify({ selection, expected_count: 3 })
      const { public_id } = await importReport({ kind, checksum_sha256: null, status: "completed", details, ...done() })
      const model = await show(public_id, client)
      expect(model.import.details).toEqual({ expected_count: 3 })
      expect(JSON.stringify(model)).not.toContain(school.school_code)
      return model.regeneration
    }
    const filters = { drena: drena.public_id, school_type: "private", status: "active", school_year: null }
    expect(await regeneration("school_codes", filters)).toEqual({ selection: filters, scope: { drenaName: "Abidjan 1", schoolName: null } })
    expect((await regeneration("classroom_links", { school: school.public_id, school_year: "2026-2027" }))?.scope).toEqual({
      drenaName: null,
      schoolName: "Lycée Moderne de Cocody",
    })
    expect((await regeneration("school_codes", { drena: "disparue" }))?.scope).toEqual({ drenaName: null, schoolName: null })
  }),
)

// ADR-0096 §4.3 : une tâche tuée net ne laisse aucune trace.
it(
  "bloqué : en cours ou en file, sans signe de vie depuis la limite ; jamais un rapport qui avance, ni un rapport fini",
  inRollback(async () => {
    const ago = (seconds: number) => new Date(Date.now() - seconds * 1000)
    const limit = StartImport.STALE_AFTER
    const stalled = async (given: Record<string, unknown>) => {
      const { public_id, id } = await importReport({
        kind: "school_codes",
        ...given,
        ...(!ImportKind.isValid(given.kind) && { checksum_sha256: null }),
      })
      await db()
        .updateTable("import_reports")
        .set({ updated_at: given.updated_at as Date })
        .where("id", "=", id)
        .execute()
      return (await show(public_id)).import.isStalled
    }
    expect(await stalled({ status: "importing", updated_at: ago(limit + 60) })).toBe(true)
    expect(await stalled({ kind: "classroom_links", status: "queued", updated_at: ago(3600) })).toBe(true)
    expect(await stalled({ kind: "schools", status: "importing", started_at: ago(10_800), updated_at: ago(60) })).toBe(false)
    expect(await stalled({ kind: "drenas", status: "completed", updated_at: ago(7200), ...done() })).toBe(false)
  }),
)

it(
  "le suivi relit le même rapport : son état et ce qui est déjà traité",
  inRollback(async () => {
    const client = await member()
    const { id, public_id } = await importReport({ status: "importing", processed_count: 200 })
    expect((await show(public_id, client)).import).toMatchObject({ status: "importing", processedCount: 200, finishedAt: null })
    await db().updateTable("import_reports").set({ status: "failed", finished_at: new Date() }).where("id", "=", id).execute()
    expect((await show(public_id, client)).import.status).toBe("failed")
    expect((await row("import_reports", id)).status).toBe("failed")
  }),
)

it(
  "la grande limite est pour les fichiers de l'équipe : 2 Mo de JSON répondent 413, une élève 403 avant toute lecture",
  inRollback(async () => {
    const heavy = { kind: "course_tree", text: "a".repeat(2 * 1024 * 1024) }
    expect(await (await member()).post(PATH, heavy)).toMatchObject({
      status: 413,
      json: { error: "too_large", errors: { base: ["Le fichier est trop volumineux."] } },
    })
    const sent = form("course_tree", [["a.json", megabytes(3)]])
    expect((await (await signInAs("student")).post(PATH, sent)).status).toBe(403)
    expect(await reportCount()).toBe(0)
  }),
)

it(
  "la file refuse la tâche : le formulaire le dit, le rapport est en échec et le type n'est pas bloqué",
  inRollback(async () => {
    const client = await member()
    openQueue(false)
    const reply = await client.post(PATH, form("schools", [["ecoles.json", "{}"]]))
    expect(reply).toMatchObject({
      status: 503,
      json: { errors: { base: ["Le traitement n'a pas pu être lancé. Réessayez dans un instant."] } },
    })
    expect(await rows("import_reports")).toMatchObject([{ status: "failed", import_errors: [{ code: "not_enqueued" }] }])
    openQueue()
    expect((await client.post(PATH, form("schools", [["ecoles.json", "{}"]]))).status).toBe(200)
  }),
)
