import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, expect, it, vi } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"
import eraseAuditIps from "#server/jobs/identity/erase-audit-ips.job.ts"
import purgeKnownDevices from "#server/jobs/identity/purge-known-devices.job.ts"
import { InlineQueue } from "#server/jobs/runner.ts"
import { withDatabase } from "../../support/index.ts"

withDatabase()
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const DAY = 86_400_000
const daysAgo = (days: number) => new Date(Date.now() - days * DAY)
function logged(): unknown[] {
  const lines: unknown[] = []
  captureLogs((line) => lines.push(JSON.parse(line)))
  return lines
}

it(
  "l'adresse IP d'un événement de 12 mois et 1 jour s'efface, le reste demeure ; à 11 mois elle reste ; zéro se journalise",
  inRollback(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T04:30:00Z") })
    const event = (ip_address: string, created_at: string) =>
      create("audit_events", {
        action: "login.locked",
        subject_type: "User",
        subject_id: 5,
        metadata: JSON.stringify({ failures: 5 }),
        ip_address,
        created_at: new Date(created_at),
      })
    const old = await event("41.202.1.1", "2025-12-27T04:30:00Z")
    const recent = await event("41.202.1.2", "2026-01-28T04:30:00Z")
    const lines = logged()

    expect(await eraseAuditIps.perform({})).toBe(1)

    expect(await db().selectFrom("audit_events").selectAll().orderBy("id").execute()).toEqual([{ ...old, ip_address: null }, recent])
    expect(await eraseAuditIps.perform({})).toBe(0)
    expect(lines).toMatchObject([
      { event: "audit_ips_erased", count: 1 },
      { event: "audit_ips_erased", count: 0 },
    ])
  }),
)

it(
  "les comptes retenus inutilisés depuis 90 jours partent, avec les appareils vidés, et le nombre se journalise",
  inRollback(async () => {
    const repository = new KnownDeviceRepository()
    const remember = async (tokenDigest: string, at: Date) => {
      const { id } = await create("users")
      await repository.remember({ tokenDigest, userId: id, at, previousDigest: null })
      return id
    }
    await remember("ancien", daysAgo(91))
    const recent = await remember("recent", daysAgo(1))
    const lines = logged()

    expect(await purgeKnownDevices.perform({})).toBe(1)

    expect(await db().selectFrom("known_device_accounts").select("user_id").execute()).toEqual([{ user_id: recent }])
    expect(await db().selectFrom("known_devices").select("token_digest").execute()).toEqual([{ token_digest: "recent" }])
    expect(lines).toMatchObject([{ event: "known_device_accounts_purged", count: 1 }])
  }),
)

it("un échec est relevé et journalisé, jamais avalé", async () => {
  vi.spyOn(KnownDeviceRepository.prototype, "purgeExpired").mockRejectedValue(new Error("panne"))
  const lines = logged()
  await expect(purgeKnownDevices.perform({})).rejects.toThrow("panne")
  await new InlineQueue([purgeKnownDevices]).enqueue(purgeKnownDevices.name).catch(() => false)
  expect(lines).toMatchObject([{ level: "error", event: "job_failed", job: "identity/purge_known_devices", message: "panne" }])
})

it("chaque tâche passe une fois par jour, à l'heure de config/recurring.yml", () => {
  expect([eraseAuditIps, purgeKnownDevices].map(({ name, cron }) => [name, cron])).toEqual([
    ["identity/erase_audit_ips", "30 4 * * *"],
    ["identity/purge_known_devices", "30 5 * * *"],
  ])
})
