import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest"
import type { Report } from "../src/report.ts"
import {
  addCard,
  addSession,
  addTotp,
  addUser,
  cardWithRandomIv,
  createDatabase,
  DAY,
  type Database,
  deterministic,
  dryRun,
  encryption,
  HOUR,
  leaks,
  type Outcome,
  PIN,
  rails,
  randomized,
  urlOf,
} from "./support.ts"

type Full = Exclude<Report, { status: "error" }>
const { card, totp, binary, long } = rails.active_record
const CLEAR = [card.clear, totp.clear, "ZZZZ2222YYYY", "PETITTEXTE", "CLAIR-PLANTÉ"]

let copy: Database
beforeAll(async () => {
  copy = await createDatabase("essai_a_blanc_compat_test")
})
afterAll(() => copy.drop())
beforeEach(async () => {
  await copy.query("truncate users, sessions, totp_credentials, billing_activation_cards")
  const student = await addUser(copy)
  await addSession(copy, student)
  await addCard(copy, card.stored)
  await addCard(copy, deterministic.encrypt("ZZZZ2222YYYY"))
  await addTotp(copy, totp.stored)
  await addTotp(copy, binary.stored)
})

const runOnCopy = (env: Record<string, string> = {}): Promise<Outcome> =>
  dryRun({ DATABASE_URL: copy.url, LNCLASS_ENCRYPTION: encryption, ...env })
const full = ({ report }: Outcome): Full => {
  if (report.status === "error") throw new Error(JSON.stringify(report))
  return report
}
const expectSilent = (outcome: Outcome): void => {
  expect(outcome.stderr).toBe("")
  expect(outcome.stdout.trimEnd().split("\n")).toHaveLength(1)
  expect(leaks(outcome, CLEAR)).toEqual([])
}
const noneUnreadable = { format: 0, key: 0, tag: 0, text: 0 }

describe("copie saine", () => {
  test("tout est lu, sortie 0, et rien que des nombres", async () => {
    const outcome = await runOnCopy()
    expect(full(outcome)).toMatchObject({
      status: "ok",
      cards: { total: 2, readable: 2, expected_shape: 2, same_ciphertext: 2, unreadable: noneUnreadable },
      totp: { total: 2, readable: 2, expected_shape: 2, unreadable: noneUnreadable },
      sessions: { total: 1, live: 1, expected_shape: 1 },
      pins: { total: 1, expected_shape: 1, other_cost: 0 },
    })
    expect(outcome.code).toBe(0)
    expectSilent(outcome)
  })

  test("sessions mortes à part, par inactivité ou par rôle ; un PIN d'un autre coût reste lisible", async () => {
    const team = await addUser(copy, { role: "team", pin: PIN.replace("$12$", "$10$") })
    await addSession(copy, team, { seen: 0, created: 13 * HOUR })
    await addSession(copy, team, { seen: 0, created: 11 * HOUR })
    const student = await addUser(copy)
    await addSession(copy, student, { seen: 30 * DAY - HOUR })
    await addSession(copy, student, { seen: 30 * DAY + HOUR, digest: "vieille" })
    const outcome = await runOnCopy()
    expect(full(outcome)).toMatchObject({
      status: "ok",
      sessions: { total: 5, live: 3, expected_shape: 3 },
      pins: { total: 3, expected_shape: 2, other_cost: 1 },
    })
  })
})

describe("copie abîmée : sortie 1, chaque cause comptée, rien de montré", () => {
  test("cartes", async () => {
    const altered = card.stored.replace(/"p":"./, (start) => `${start.slice(0, -1)}${start.endsWith("A") ? "B" : "A"}`)
    const withReference = JSON.stringify({ ...JSON.parse(card.stored), h: { ...JSON.parse(card.stored).h, i: "AAAAAA==" } })
    for (const stored of ["CLAIR-PLANTÉ", altered, withReference, deterministic.encrypt("PETITTEXTE")]) await addCard(copy, stored)
    await addCard(copy, cardWithRandomIv.encrypt("ZZZZ2222YYYY"))
    const outcome = await runOnCopy()
    expect(full(outcome)).toMatchObject({
      status: "unreadable",
      cards: { total: 7, readable: 4, expected_shape: 3, same_ciphertext: 2, unreadable: { format: 1, key: 1, tag: 1, text: 0 } },
    })
    expect(outcome.code).toBe(1)
    expectSilent(outcome)
  })

  test("une carte lisible mais chiffrée autrement suffit à échouer", async () => {
    await addCard(copy, cardWithRandomIv.encrypt("ZZZZ2222YYYY"))
    const outcome = await runOnCopy()
    expect(full(outcome)).toMatchObject({ status: "unreadable", cards: { total: 3, expected_shape: 3, same_ciphertext: 2 } })
    expect(outcome.code).toBe(1)
  })

  test("double facteur", async () => {
    const wrong = JSON.parse(totp.stored)
    wrong.h.c = true // annoncé compressé, mais ne l'est pas
    for (const stored of [
      "CLAIR-PLANTÉ",
      JSON.stringify(wrong),
      deterministic.encrypt("ZZZZ2222YYYY"),
      long.stored,
      randomized.encrypt("é"),
    ])
      await addTotp(copy, stored)
    const outcome = await runOnCopy()
    expect(full(outcome)).toMatchObject({
      status: "unreadable",
      totp: { total: 7, readable: 4, expected_shape: 2, unreadable: { format: 1, key: 0, tag: 1, text: 1 } },
    })
    expect(outcome.code).toBe(1)
    expectSilent(outcome)
  })

  test("empreinte de session d'une autre forme", async () => {
    await addSession(copy, await addUser(copy), { digest: "jeton-en-clair" })
    const outcome = await runOnCopy()
    expect(full(outcome)).toMatchObject({ status: "unreadable", sessions: { live: 2, expected_shape: 1 }, pins: { expected_shape: 2 } })
    expect(outcome.code).toBe(1)
    expectSilent(outcome)
  })

  test("PIN qui n'est pas du bcrypt", async () => {
    await addUser(copy, { pin: "2580-en-clair" })
    const outcome = await runOnCopy()
    expect(full(outcome)).toMatchObject({ status: "unreadable", pins: { total: 2, expected_shape: 1, other_cost: 0 } })
    expect(outcome.code).toBe(1)
    expectSilent(outcome)
  })

  test("mauvaises clés : tout est illisible", async () => {
    const outcome = await runOnCopy({
      LNCLASS_ENCRYPTION: JSON.stringify({ primary_key: ["CLAIR-PLANTÉ"], deterministic_key: "x", key_derivation_salt: "y" }),
    })
    expect(full(outcome)).toMatchObject({
      status: "unreadable",
      cards: { readable: 0, unreadable: { tag: 2 } },
      totp: { unreadable: { tag: 2 } },
    })
    expect(outcome.code).toBe(1)
    expectSilent(outcome)
  })

  test("plusieurs clés : l'ancienne lit encore", async () => {
    const all = JSON.parse(encryption)
    const outcome = await runOnCopy({ LNCLASS_ENCRYPTION: JSON.stringify({ ...all, primary_key: [...all.primary_key, "nouvelle"] }) })
    expect(outcome.report.status).toBe("ok")
  })

  test("copie vide : ce n'est pas un succès", async () => {
    await copy.query("truncate totp_credentials, billing_activation_cards")
    expect(await runOnCopy()).toMatchObject({ code: 1, report: { status: "nothing_to_check" } })
  })
})

describe("panne : un code, jamais un message", () => {
  const failsWith = async (outcome: Outcome, step: string, code: string): Promise<void> => {
    expect(outcome.report).toEqual({ status: "error", step, code })
    expect(outcome.code).toBe(1)
    expectSilent(outcome)
  }

  test("réglages absents ou mal écrits", async () => {
    await failsWith(await dryRun({}), "settings", "DATABASE_URL_MISSING")
    await failsWith(await dryRun({ DATABASE_URL: copy.url }), "settings", "LNCLASS_ENCRYPTION_MISSING")
    const bad = [
      "CLAIR-PLANTÉ",
      "null",
      "[]",
      '"CLAIR-PLANTÉ"',
      '{"primary_key":"CLAIR-PLANTÉ"}',
      encryption.replace(/"key_derivation_salt":"[^"]*"/, '"key_derivation_salt":""'),
      JSON.stringify({ ...JSON.parse(encryption), primary_key: [] }),
    ]
    for (const LNCLASS_ENCRYPTION of bad) await failsWith(await runOnCopy({ LNCLASS_ENCRYPTION }), "settings", "LNCLASS_ENCRYPTION_INVALID")
  })

  test("base injoignable ou adresse mal écrite, mot de passe compris", async () => {
    await failsWith(await runOnCopy({ DATABASE_URL: "postgres://a:CLAIR-PLANTÉ@127.0.0.1:1/essai_a_blanc" }), "connection", "ECONNREFUSED")
    await failsWith(await runOnCopy({ DATABASE_URL: "postgres://a:CLAIR-PLANTÉ@127.0.0.1:99999999/x" }), "connection", "UNKNOWN")
  })

  test("une base qui ne porte pas le nom de la copie jetable est refusée", async () => {
    await failsWith(await runOnCopy({ DATABASE_URL: urlOf("postgres") }), "connection", "NOT_A_COPY")
  })

  /** Remplace la table des cartes par une vue, le temps d'un essai. */
  const withCardsView = async (query: string, run: () => Promise<void>): Promise<void> => {
    await copy.query(`alter table billing_activation_cards rename to real_cards; create view billing_activation_cards as ${query}`)
    try {
      await run()
    } finally {
      await copy.query("drop view billing_activation_cards; alter table real_cards rename to billing_activation_cards")
    }
  }

  test("une erreur de PostgreSQL qui cite une donnée ne sort pas", () =>
    withCardsView("select public_id::int::text as code from real_cards", async () => {
      await expect(copy.query("select code from billing_activation_cards")).rejects.toThrow(/invalid input syntax.*"C0{3}/)
      await failsWith(await runOnCopy(), "cards", "22P02")
    }))

  test("aucune écriture n'est possible, même par une vue piégée", async () => {
    await copy.query(`
      create table written (at timestamptz);
      create function write_then_read() returns text language sql volatile as 'insert into written values (now()) returning ''x'''`)
    await withCardsView("select write_then_read() as code", async () => {
      await copy.query("select code from billing_activation_cards") // témoin : hors du programme, la vue écrit bien
      await failsWith(await runOnCopy(), "cards", "25006")
      expect((await copy.query("select from written")).rowCount).toBe(1)
    })
  })
})
