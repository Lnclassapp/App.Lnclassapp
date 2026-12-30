import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { InviteColleaguePolicy } from "../../../src/identity/policies/invite-colleague-policy.ts"
import type { ReferralRepositoryPort } from "../../../src/identity/ports/referral-repository-port.ts"
import { RecordReferralShare } from "../../../src/identity/use-cases/record-referral-share.ts"
import { School } from "../../../src/school/entities/school.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, codeOf, FakeEventLog, fake, refusal } from "../fakes.ts"

const NOW = new Date("2026-09-28T10:00:00Z")
const SCHOOLS = [new School({ id: 31, status: "active" }), new School({ id: 32, status: "draft" })]
const TEACHER = actor("teacher", 7, { schoolId: 31 })

function setup({ token = "0a1b2c3d4e5f", refused = false }: { token?: string | null; refused?: boolean } = {}) {
  const referrals = fake<ReferralRepositoryPort>({
    referralTokenFor: async ({ userId }) => (userId === 7 ? token : null),
    recordShare: async () => (refused ? failure("invalid") : success()),
  })
  const schools = fake<SchoolRepositoryPort>({ findById: async ({ id }) => SCHOOLS.find((school) => school.id === id) ?? null })
  const log = new FakeEventLog()
  const deps = { referrals, schools, policy: new InviteColleaguePolicy(), clock: fixedClock(NOW), eventLog: log }
  const share = (channel = "whatsapp", by: Actor | null = TEACHER) => new RecordReferralShare(deps).call({ actor: by, channel })
  return { log, share, shares: () => referrals.received("recordShare") }
}

test("note le partage d'un enseignant d'un établissement actif, avec son canal", async () => {
  const { share, shares } = setup()
  const channels = ["whatsapp", "sms", "copy", "native"]
  for (const channel of channels) expect(codeOf(await share(channel))).toBe("ok")
  expect(shares()).toEqual(channels.map((channel) => ({ userId: 7, channel, at: NOW })))
})

test("un canal inconnu est invalide, rien n'est noté", async () => {
  const { share, shares, log } = setup()
  expect(refusal(await share("email"))).toEqual(["invalid", { channel: ["inclusion"] }])
  expect(shares()).toEqual([])
  expect(log.events).toEqual([])
})

test.each([
  ["un enseignant d'un établissement en brouillon", actor("teacher", 7, { schoolId: 32 })],
  ["un enseignant sans établissement", actor("teacher", 7)],
  ["un élève", actor("student", 8)],
  ["un visiteur", null],
])("%s est refusé, rien n'est noté", async (_who, by) => {
  const { share, shares, log } = setup()
  expect(codeOf(await share("whatsapp", by))).toBe("forbidden")
  expect(shares()).toEqual([])
  expect(log.events).toEqual([])
})

test("m6 : un enseignant sans jeton de parrainage (sans profil) n'a rien à partager : refus, rien n'est noté", async () => {
  const { share, shares, log } = setup({ token: null })
  expect(codeOf(await share())).toBe("forbidden")
  expect(shares()).toEqual([])
  expect(log.events).toEqual([])
})
