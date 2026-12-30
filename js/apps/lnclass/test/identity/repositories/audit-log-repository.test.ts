import { db, jsonb } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { AT, after, DAY, person, withDatabase } from "./support.ts"

const repository = new AuditLogRepository()
const events = () => db().selectFrom("audit_events").selectAll().orderBy("id").execute()

withDatabase()

it(
  "record ajoute un événement ; anonyme, il garde les valeurs vides par défaut",
  inRollback(async () => {
    const { id } = await person("team")
    const entry = { action: "totp.enrolled", actorId: id, subjectType: "User", subjectId: id, metadata: { via: "enrollment" }, at: AT }
    expect(await repository.record({ ...entry, ip: "10.0.0.1" })).toBe(true)
    await repository.record({ action: "login.locked", actorId: null, at: AT })
    await repository.record({ action: "login.locked", actorId: null, at: AT, ip: "f".repeat(60) })
    expect(await events()).toMatchObject([
      {
        action: "totp.enrolled",
        actor_id: id,
        subject_type: "User",
        subject_id: id,
        metadata: { via: "enrollment" },
        ip_address: "10.0.0.1",
        created_at: AT,
      },
      { actor_id: null, subject_type: null, metadata: {}, ip_address: null },
      { ip_address: "f".repeat(45) },
    ])
  }),
)

it(
  "une action hors de la liste fermée est refusée",
  inRollback(async () => {
    await expect(repository.record({ action: "login.failed", actorId: null, at: AT })).rejects.toThrow(RangeError)
    expect(await events()).toEqual([])
  }),
)

it(
  "RI-01, RI-02 : eraseIpsBefore vide l'IP des événements échus, par lots, et rien d'autre (ADR-0080)",
  inRollback(async () => {
    const actor = await person("team")
    const event = (created_at: Date, ip_address: string | null, attributes = {}) =>
      create("audit_events", { action: "pin.reset", created_at, ip_address, ...attributes })
    const facts = { action: "invitation.sent", actor_id: actor.id, subject_type: "User", subject_id: 2, metadata: jsonb({ kind: "team" }) }
    const old = await event(after(-1000), "10.0.0.1", facts)
    const recent = await event(AT, "10.0.0.2")
    for (let index = 0; index < 4; index++) await event(after(-DAY), "10.0.0.3")
    await event(after(-DAY), null)
    expect(await repository.eraseIpsBefore({ at: AT, batchSize: 2 })).toBe(5)
    const [first, second] = await events()
    expect(first).toEqual({ ...old, ip_address: null })
    expect(second).toEqual(recent)
    expect(await repository.eraseIpsBefore({ at: AT, batchSize: 2 })).toBe(0)
  }),
)

it(
  "ADR-0096 : recordMany écrit beaucoup d'événements en une requête, et refuse une action hors de la liste",
  inRollback(async () => {
    const { id } = await person("team")
    const entry = (index: number, action = "school.changed") => ({
      action,
      actorId: id,
      at: AT,
      subjectType: "School",
      subjectId: index,
      metadata: { change: "code_regenerated", public_id: `p${index}` },
    })
    expect(await repository.recordMany({ entries: [entry(1), entry(2), entry(3)] })).toBe(3)
    const written = await events()
    expect(written.map((event) => event.subject_id)).toEqual([1, 2, 3])
    expect(written[0]).toMatchObject({
      actor_id: id,
      created_at: AT,
      metadata: { change: "code_regenerated", public_id: "p1" },
      ip_address: null,
    })
    expect(await repository.recordMany({ entries: [] })).toBe(0)
    await expect(repository.recordMany({ entries: [entry(4, "school.hacked")] })).rejects.toThrow(RangeError)
  }),
)
