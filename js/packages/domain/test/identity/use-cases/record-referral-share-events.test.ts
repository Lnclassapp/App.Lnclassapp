import { expect, test } from "vitest"
import { InviteColleaguePolicy } from "../../../src/identity/policies/invite-colleague-policy.ts"
import type { ReferralRepositoryPort } from "../../../src/identity/ports/referral-repository-port.ts"
import { RecordReferralShare } from "../../../src/identity/use-cases/record-referral-share.ts"
import { School } from "../../../src/school/entities/school.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, codeOf, FakeEventLog, fake } from "../fakes.ts"

const NOW = new Date("2026-09-28T10:00:00Z")

function setup({ token = "0a1b2c3d4e5f", refused = false }: { token?: string | null; refused?: boolean } = {}) {
  const log = new FakeEventLog()
  const referrals = fake<ReferralRepositoryPort>({
    referralTokenFor: async () => token,
    recordShare: async () => (refused ? failure("invalid") : success()),
  })
  const useCase = new RecordReferralShare({
    referrals,
    schools: fake<SchoolRepositoryPort>({ findById: async ({ id }) => (id === 31 ? new School({ id: 31, status: "active" }) : null) }),
    policy: new InviteColleaguePolicy(),
    clock: fixedClock(NOW),
    eventLog: log,
  })
  const share = (channel = "whatsapp", schoolId: number | null = 31) => useCase.call({ actor: actor("teacher", 7, { schoolId }), channel })
  return { log, referrals, share }
}

test("chaque clic écrit share_clicked avec son canal, sans clé d'unicité", async () => {
  const { log, share } = setup()
  for (const channel of ["whatsapp", "whatsapp", "copy"]) await share(channel)
  const fact = { name: "share_clicked", userId: 7, role: "teacher", schoolId: 31, dedupKey: null, occurredAt: NOW }
  expect(log.events).toMatchObject([
    { ...fact, properties: { channel: "whatsapp" } },
    { ...fact, properties: { channel: "whatsapp" } },
    { ...fact, properties: { channel: "copy" } },
  ])
})

test("un canal inconnu, un enseignant sans jeton ou sans établissement actif n'écrit rien", async () => {
  const [known, without] = [setup(), setup({ token: null })]
  expect(codeOf(await known.share("telegram"))).toBe("invalid")
  expect(codeOf(await known.share("whatsapp", null))).toBe("forbidden")
  expect(codeOf(await without.share())).toBe("forbidden")
  expect([...known.log.events, ...without.log.events]).toEqual([])
})

test("un partage que le dépôt refuse n'écrit rien dans le journal", async () => {
  const { log, share } = setup({ refused: true })
  expect(codeOf(await share())).toBe("invalid")
  expect(log.events).toEqual([])
})

test("un journal qui échoue ne fait pas échouer le partage", async () => {
  const { log, referrals, share } = setup()
  log.failNext = true
  expect(codeOf(await share())).toBe("ok")
  expect(referrals.received("recordShare")).toHaveLength(1)
})
