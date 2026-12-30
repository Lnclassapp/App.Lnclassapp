import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { EraseAuditIpsPolicy } from "../../../src/identity/policies/erase-audit-ips-policy.ts"
import type { AuditLogPort } from "../../../src/identity/ports/audit-log-port.ts"
import { EraseAuditIps } from "../../../src/identity/use-cases/erase-audit-ips.ts"
import { actor, codeOf, fake, granted } from "../fakes.ts"

const AT = new Date("2024-10-05T04:30:00Z")

async function erase(by: Actor | null = null) {
  const auditLog = fake<AuditLogPort>({ eraseIpsBefore: async () => 3 })
  return { result: await new EraseAuditIps({ auditLog, policy: new EraseAuditIpsPolicy() }).call({ at: AT, actor: by }), auditLog }
}

test("les adresses IP d'avant la date s'effacent par lots de 1 000, et le nombre est rendu", async () => {
  const { result, auditLog } = await erase()
  expect(granted(result)).toBe(3)
  expect(auditLog.received("eraseIpsBefore")).toEqual([{ at: AT, batchSize: 1000 }])
})

test("une personne connectée est refusée et rien n'est effacé", async () => {
  const { result, auditLog } = await erase(actor("team", 7, { teamRole: "admin" }))
  expect(codeOf(result)).toBe("forbidden")
  expect(auditLog.called).toEqual([])
})
