import { randomUUID } from "node:crypto"
import { gradeCopy } from "@lnclass/grader"
import type { ServerCopy, SyncResult } from "@lnclass/trial-contract"
import { sql } from "kysely"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import type { Db } from "../src/infrastructure/database.ts"
import { SECOND_ACCOUNT } from "../src/seed/content.ts"
import { copyOf, scratchDatabase, type TrialApp, trialApp } from "./support.ts"

const DAY = 24 * 3600 * 1000
let db: Db
let drop: () => Promise<void>
let trial: TrialApp
let session: string
beforeAll(async () => {
  ;({ db, drop } = await scratchDatabase())
})
afterAll(() => drop())
beforeEach(async () => {
  await db.deleteFrom("copies").execute()
  await db.deleteFrom("attempts").execute()
  trial = trialApp(db)
  session = await trial.signIn()
})

const stored = () => db.selectFrom("copies").selectAll().execute()
const rejected = (reason: string) => expect.objectContaining({ status: "rejected", reason })

describe("leçons et paquets", () => {
  it("sert l'accueil, une leçon aux formules déjà rendues et un paquet", async () => {
    const home = (await (await trial.api("/home", {}, session)).json()) as { lessons: { public_id: string }[] }
    expect(home.lessons).toHaveLength(3)
    const lesson = (await (await trial.api("/lessons/lecon-vecteurs", {}, session)).json()) as { html: string }
    expect(lesson.html).toContain('class="katex"')
    const pack = await trial.pack(session)
    expect(pack.issued_at).toBe(trial.time.now.toISOString())
    expect(pack.digest).toMatch(/^[\da-f]{16}$/)
    expect(pack.pack_token).not.toContain("eleve-1")
  })

  it("répond 404 à un identifiant inconnu, et rien sans session", async () => {
    for (const path of ["/lessons/rien", "/exercises/rien/pack", "/rien"]) {
      expect((await trial.api(path, {}, session)).status).toBe(404)
      expect((await trial.api(path)).status).toBe(401)
    }
  })

  it("compresse une leçon", async () => {
    const reply = await trial.api("/lessons/lecon-vecteurs", { headers: { "Accept-Encoding": "gzip" } }, session)
    expect(reply.headers.get("content-encoding")).toBe("gzip")
    expect(reply.headers.get("cache-control")).toBe("no-store")
  })
})

describe("envoi des copies", () => {
  it("recorrige et range une copie, puis la rend dans GET /copies", async () => {
    const pack = await trial.pack(session)
    const answers = { ...copyOf(pack).answers, "101": { display_order: ["9"] } }
    const copy = copyOf(pack, { answers })
    const { percent } = gradeCopy(pack.questions, answers)
    expect(percent).toBeGreaterThan(0)
    expect(percent).toBeLessThan(100)
    expect(await trial.send(session, [copy])).toEqual([{ client_copy_id: copy.client_copy_id, status: "synced", percent }])
    const { copies } = (await (await trial.api("/copies", {}, session)).json()) as { copies: ServerCopy[] }
    expect(copies).toEqual([
      {
        client_copy_id: copy.client_copy_id,
        exercise_public_id: pack.exercise_public_id,
        percent,
        submitted_at: copy.submitted_at,
        received_at: trial.time.now.toISOString(),
      },
    ])
  })

  it("ne lit jamais une note ni un statut venus du téléphone", async () => {
    const copy = {
      ...copyOf(await trial.pack(session), { answers: {} }),
      percent: 100,
      provisional_percent: 100,
      score: 100,
      status: "synced",
    }
    expect(await trial.send(session, [copy])).toMatchObject([{ status: "synced", percent: 0 }])
  })

  it("rend already_synced au second envoi, avec la première note, même si les réponses ont changé", async () => {
    const copy = copyOf(await trial.pack(session))
    expect(await trial.send(session, [copy])).toMatchObject([{ status: "synced", percent: 100 }])
    expect(await trial.send(session, [{ ...copy, answers: {} }])).toMatchObject([{ status: "already_synced", percent: 100 }])
    expect(await stored()).toHaveLength(1)
  })

  it("ne range qu'une copie quand 8 envois arrivent en même temps", async () => {
    const copy = copyOf(await trial.pack(session))
    const results = (await Promise.all(Array.from({ length: 8 }, () => trial.send(session, [copy])))).flat()
    expect(results.filter((result) => result.status === "synced")).toHaveLength(1)
    expect(results.filter((result) => result.status === "already_synced")).toHaveLength(7)
    expect(await stored()).toHaveLength(1)
  })

  it("rend already_synced quand l'autre envoi écrit entre notre lecture et notre écriture", async () => {
    // Un verrou tient les deux envois juste avant l'écriture : la course a lieu à coup sûr.
    const copy = copyOf(await trial.pack(session))
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let locked = () => {}
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve
    })
    const lock = db.transaction().execute(async (trx) => {
      await sql`LOCK TABLE copies IN SHARE ROW EXCLUSIVE MODE`.execute(trx)
      locked()
      await held
    })
    await isLocked
    const sends = [trial.send(session, [copy]), trial.send(session, [copy])]
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(await stored()).toHaveLength(0)
    release()
    await lock
    const results = (await Promise.all(sends)).flat()
    expect(results.map((result) => result.status).sort()).toEqual(["already_synced", "synced"])
    expect(await stored()).toHaveLength(1)
  })

  it("laisse deux élèves employer le même identifiant de copie", async () => {
    const client_copy_id = randomUUID()
    const other = await trial.signIn(SECOND_ACCOUNT)
    await trial.send(session, [copyOf(await trial.pack(session), { client_copy_id })])
    const reply = await trial.send(other, [copyOf(await trial.pack(other), { client_copy_id, answers: {} })], "eleve-2")
    expect(reply).toMatchObject([{ status: "synced", percent: 0 }])
    expect(await stored()).toHaveLength(2)
  })

  it("refuse tout le lot si la file est celle d'un autre élève que le cookie", async () => {
    const copy = copyOf(await trial.pack(session))
    const other = await trial.signIn(SECOND_ACCOUNT)
    const reply = await trial.post("/offline_copies", { student_public_id: "eleve-1", copies: [copy] }, other)
    expect(reply.status).toBe(409)
    expect(await reply.json()).toEqual({ error: "account_changed" })
    expect(await stored()).toHaveLength(0)
  })

  it("wrong_owner : jeton d'un autre élève, d'un autre exercice, altéré ou signé avec un autre secret", async () => {
    const pack = await trial.pack(session)
    const other = await trial.signIn(SECOND_ACCOUNT)
    const theirs = await trial.pack(other)
    const { pack_token } = pack
    const flipped = `${pack_token.slice(0, -4)}${pack_token.endsWith("AAAA") ? "BBBB" : "AAAA"}`
    const thales = await trial.pack(session, "exercice-thales")
    const copies = [
      copyOf(pack, { pack_token: theirs.pack_token }),
      copyOf(pack, { pack_token: thales.pack_token }),
      copyOf(pack, { pack_token: flipped }),
      copyOf(pack, { pack_token: "abc" }),
    ]
    expect(await trial.send(session, copies)).toEqual(copies.map(() => rejected("wrong_owner")))
    const elsewhere = trialApp(db, { secret: "un-autre-secret-de-test-0123456789abc" })
    expect(await elsewhere.send(await elsewhere.signIn(), [copyOf(pack)])).toEqual([rejected("wrong_owner")])
    expect(await stored()).toHaveLength(0)
  })

  it("expired : à 30 jours, pas une milliseconde avant", async () => {
    const pack = await trial.pack(session)
    trial.advance(30 * DAY - 1)
    const late = await trial.signIn()
    expect(await trial.send(late, [copyOf(pack)])).toMatchObject([{ status: "synced" }])
    trial.advance(1)
    expect(await trial.send(late, [copyOf(pack)])).toEqual([rejected("expired")])
  })

  it("stale et forbidden : exercice modifié, retiré ou inconnu ; une copie déjà rangée reste rangée", async () => {
    const pack = await trial.pack(session, "exercice-thales")
    const known = copyOf(pack)
    await trial.send(session, [known])
    const exercise = () => db.updateTable("exercises").where("public_id", "=", "exercice-thales")
    const { questions } = await db
      .selectFrom("exercises")
      .select("questions")
      .where("public_id", "=", "exercice-thales")
      .executeTakeFirstOrThrow()
    try {
      await exercise()
        .set({ questions: JSON.stringify(questions.map((question, index) => (index === 0 ? { ...question, points: "3.0" } : question))) })
        .execute()
      expect(await trial.send(session, [copyOf(pack), known])).toEqual([
        rejected("stale"),
        expect.objectContaining({ status: "already_synced" }),
      ])
      await exercise()
        .set({ questions: JSON.stringify(questions), published: false })
        .execute()
      expect(await trial.send(session, [copyOf(pack)])).toEqual([rejected("forbidden")])
      expect((await trial.api("/exercises/exercice-thales/pack", {}, session)).status).toBe(404)
    } finally {
      await exercise()
        .set({ questions: JSON.stringify(questions), published: true })
        .execute()
    }
    expect(await trial.send(session, [copyOf(pack, { exercise_public_id: "inconnu" })])).toEqual([rejected("forbidden")])
  })

  it("invalid : copie illisible ou question étrangère, sans bloquer les autres", async () => {
    const pack = await trial.pack(session)
    const broken: Record<string, unknown>[] = [
      { ...copyOf(pack), client_copy_id: "pas-un-uuid" },
      { ...copyOf(pack), started_at: "hier" },
      { ...copyOf(pack), answers: "rien" },
      { ...copyOf(pack), answers: { "9999": { response_text: "x" } } },
      {},
    ]
    const results = await trial.send(session, [...broken, copyOf(pack)])
    expect(results.slice(0, 5)).toEqual(broken.map(() => rejected("invalid")))
    expect(results[0]?.client_copy_id).toBe("pas-un-uuid")
    expect(results[5]).toMatchObject({ status: "synced", percent: 100 })
  })

  it("error : une copie qui échoue en base ne bloque pas le lot, et le journal ne recopie pas les réponses", async () => {
    const pack = await trial.pack(session)
    const refused = copyOf(pack, { answers: { "109": { response_text: "réponse secrète" } } })
    await sql`ALTER TABLE copies ADD CONSTRAINT panne CHECK (client_copy_id <> ${sql.lit(refused.client_copy_id)}::uuid)`.execute(db)
    try {
      const results = await trial.send(session, [copyOf(pack), refused, copyOf(pack)])
      expect(results).toEqual([
        expect.objectContaining({ status: "synced" }),
        rejected("error"),
        expect.objectContaining({ status: "synced" }),
      ])
    } finally {
      await sql`ALTER TABLE copies DROP CONSTRAINT panne`.execute(db)
    }
    expect(trial.logs).toContainEqual(expect.objectContaining({ event: "copy_error", constraint: "panne" }))
    expect(JSON.stringify(trial.logs)).not.toContain("réponse secrète")
    expect(await trial.send(session, [refused])).toMatchObject([{ status: "synced" }])
  })

  it("range l'octet nul et l'emoji coupé au lieu de les refuser sans fin", async () => {
    const pack = await trial.pack(session)
    const copy = copyOf(pack, { answers: { "109": { response_text: "a\u0000b \ud83d" } } })
    expect(await trial.send(session, [copy])).toMatchObject([{ status: "synced" }])
  })

  it("ramène les heures entre l'émission du paquet et la réception, sans finir avant d'avoir commencé", async () => {
    const pack = await trial.pack(session)
    const issued = trial.time.now
    trial.advance(DAY)
    const copies = [
      copyOf(pack, { started_at: "2020-01-01T00:00:00Z", submitted_at: "2040-01-01T00:00:00Z" }),
      copyOf(pack, { started_at: "2027-01-10T20:00:00Z", submitted_at: "2027-01-10T09:00:00Z" }),
    ]
    await trial.send(session, copies)
    const rows = new Map((await stored()).map((row) => [row.client_copy_id, row]))
    const [wide, reversed] = copies.map((copy) => rows.get(copy.client_copy_id))
    expect([wide?.started_at, wide?.submitted_at]).toEqual([issued, trial.time.now])
    const nine = new Date("2027-01-10T09:00:00Z")
    expect([reversed?.started_at, reversed?.submitted_at]).toEqual([nine, nine])
  })

  it("refuse 21 copies, un corps illisible ou trop gros, et trop d'envois", async () => {
    const copy = copyOf(await trial.pack(session))
    const body = (copies: unknown) => ({ student_public_id: "eleve-1", copies })
    expect((await trial.post("/offline_copies", body(Array(21).fill(copy)), session)).status).toBe(422)
    expect((await trial.post("/offline_copies", { copies: [copy] }, session)).status).toBe(422)
    expect((await trial.post("/offline_copies", "{", session)).status).toBe(422)
    expect((await trial.post("/offline_copies", `"${"x".repeat(256 * 1024)}"`, session)).status).toBe(413)
    const slow = trialApp(db, { sendsPerMinute: 2 })
    const statuses: number[] = []
    for (let n = 0; n < 3; n++) statuses.push((await slow.post("/offline_copies", body([]), await slow.signIn())).status)
    // Les refus ci-dessus comptent aussi : la limite est par élève, pas par session.
    expect(statuses.at(-1)).toBe(429)
    slow.advance(60_000)
    expect((await slow.post("/offline_copies", body([]), await slow.signIn())).status).toBe(200)
  })

  it("n'applique pas la pause des 3 copies de Rails", async () => {
    const pack = await trial.pack(session)
    const results: SyncResult[] = await trial.send(
      session,
      Array.from({ length: 20 }, () => copyOf(pack)),
    )
    expect(results.every((result) => result.status === "synced")).toBe(true)
  })
})
