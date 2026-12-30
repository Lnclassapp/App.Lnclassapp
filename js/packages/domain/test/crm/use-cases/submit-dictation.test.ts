import { beforeEach, describe, expect, it } from "vitest"
import { ManageCrmPolicy } from "../../../src/crm/policies/manage-crm-policy.ts"
import { type DictationUpload, SubmitDictation } from "../../../src/crm/use-cases/submit-dictation.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure } from "../../../src/shared/result.ts"
import { granted, refusal } from "../../billing/fakes.ts"
import { CONTENT, FakeGenerations, FIELD } from "../fakes.ts"

const NOW = new Date("2026-11-05T10:00:00Z")
const MEBIBYTE = 1024 * 1024
const TYPES = new Map([
  ["RIFF", "audio/x-wav"],
  ["WEBM", "application/x-matroska"],
  ["OggS", "application/ogg"],
  ["MP4A", "audio/mp4"],
  ["VMP4", "video/mp4"],
])
/** Détecteur simulé : seuls les premiers octets comptent, jamais un nom ni un type annoncé. */
const typeOf = (io: Uint8Array) => TYPES.get(new TextDecoder().decode(io.subarray(0, 4))) ?? null
const audio = (bytes = "WEBM-audio", byteSize: number | null = bytes.length) => ({ io: new TextEncoder().encode(bytes), byteSize })

let generations: FakeGenerations
let enqueued: [string, DictationUpload][]
let accepting: boolean
let logged: string[]
let logger: { error(message: string): void } | null

beforeEach(() => {
  generations = new FakeGenerations()
  enqueued = []
  accepting = true
  logged = []
  logger = { error: (message) => logged.push(message) }
})

const submit = (received = audio(), actor = FIELD, schoolPublicId = "school-pub") =>
  new SubmitDictation({
    generations,
    schools: { findByPublicId: async ({ publicId }) => (publicId === "school-pub" ? { id: 7 } : null) },
    policy: new ManageCrmPolicy(),
    typeOf,
    enqueue: async (publicId, upload) => {
      enqueued.push([publicId, upload])
      return accepting
    },
    logger,
    clock: fixedClock(NOW),
  }).call({ actor, schoolPublicId, audio: received })

describe("SubmitDictation", () => {
  it("un enregistrement valide crée la dictée en attente et part à la file avec ses octets et son vrai type", async () => {
    const received = audio()
    const { generation } = granted(await submit(received))
    expect(generation).toMatchObject({
      kind: "dictation",
      status: "pending",
      requestedById: 7,
      schoolId: 7,
      followUpId: null,
      inputFingerprint: null,
    })
    expect(enqueued).toEqual([["gen-1", { ...received, contentType: "audio/webm" }]])
  })

  it.each([
    ["OggS-x", "audio/ogg"],
    ["MP4A-x", "audio/mp4"],
    ["VMP4-x", "audio/mp4"],
  ])("chaque famille acceptée est gardée sous son type audio : %s", async (bytes, contentType) => {
    await submit(audio(bytes))
    expect(enqueued[0]?.[1].contentType).toBe(contentType)
  })

  it("10 Mo tout juste sont acceptés", async () => {
    expect((await submit(audio("WEBM", 10 * MEBIBYTE))).ok).toBe(true)
  })

  it.each<[string, ReturnType<typeof audio>, string]>([
    ["CA-26 : 12 Mo", audio("WEBM", 12 * MEBIBYTE), "too_large"],
    ["un octet de trop", audio("WEBM", 10 * MEBIBYTE + 1), "too_large"],
    ["CA-26 : un wav, reconnu à ses octets", audio("RIFF....WAVEfmt "), "unsupported_type"],
    ["des octets inconnus", audio("<html>"), "unsupported_type"],
    ["un fichier vide", audio(""), "empty"],
    ["aucun fichier", audio("WEBM", null), "empty"],
  ])("%s : refusé avant toute génération", async (_title, received, reason) => {
    expect(refusal(await submit(received))).toEqual(["invalid", { audio: [reason] }])
    expect([generations.rows, enqueued]).toEqual([[], []])
  })

  it("un rôle hors admin et field est refusé, une école inconnue est introuvable, avant tout contrôle du fichier", async () => {
    expect(refusal(await submit(audio(""), CONTENT))).toEqual(["forbidden", {}])
    expect(refusal(await submit(audio(""), FIELD, "other"))).toEqual(["not_found", {}])
    expect(generations.rows).toEqual([])
  })

  it("une école supprimée au même instant est introuvable, rien ne part à la file", async () => {
    generations.createPending = async () => failure("not_found")
    expect(refusal(await submit())).toEqual(["not_found", {}])
    expect(enqueued).toEqual([])
  })

  it.each([null, new Date("2026-11-05T09:59:00Z")])(
    "une dictée récente en cours est un conflit, rien ne part à la file",
    async (createdAt) => {
      await submit()
      generations.change("gen-1", { createdAt })
      expect(refusal(await submit())).toEqual(["conflict", {}])
      expect(enqueued).toHaveLength(1)
    },
  )

  it("une dictée périmée est fermée et la nouvelle passe", async () => {
    await submit()
    generations.change("gen-1", { createdAt: new Date("2026-11-05T09:50:00Z") })
    expect(granted(await submit()).generation.publicId).toBe("gen-2")
    expect(generations.rows[0]?.errorCode).toBe("timeout")
    expect(enqueued.map(([publicId]) => publicId)).toEqual(["gen-1", "gen-2"])
  })

  it("quand la file refuse, la dictée est marquée en échec", async () => {
    accepting = false
    const { generation } = granted(await submit())
    expect([generation.isFailed, generation.errorCode]).toEqual([true, "provider_error"])
  })

  it("la file refuse et l'échec ne peut pas s'écrire : indisponible, avec ou sans journal", async () => {
    accepting = false
    generations.unwritable = true
    expect(refusal(await submit())).toEqual(["unavailable", { reason: ["provider_error"] }])
    expect(logged).toEqual(["[crm.generation] dictation gen-1 : file refusée, mark_failed impossible (error_code=provider_error)"])
    generations.rows.length = 0
    logger = null
    expect(refusal(await submit())[0]).toBe("unavailable")
  })
})
