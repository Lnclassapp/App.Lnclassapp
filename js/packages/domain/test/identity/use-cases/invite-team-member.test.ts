import { expect, test } from "vitest"
import { TeamInvitationInput } from "../../../src/identity/dtos/team-invitation-input.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { InviteTeamPolicy } from "../../../src/identity/policies/invite-team-policy.ts"
import { InviteTeamMember } from "../../../src/identity/use-cases/invite-team-member.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actor,
  codeOf,
  digest,
  FakeTransaction,
  fakeAudit,
  fakeInvitations,
  fakeUsers,
  granted,
  HOUR,
  later,
  refusal,
  SECOND,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const KEY = "k".repeat(32)

type Options = { contact?: string; teamRole?: string | null; by?: Actor | null; pendingUntil?: Date; hasAccount?: boolean }
async function invite(options: Options = {}) {
  const { contact = "07 00 00 00 09", teamRole = "content", by = actor("team", 7, { teamRole: "admin" }) } = options
  const { invitations, created } = fakeInvitations(options.pendingUntil)
  const users = fakeUsers(options.hasAccount ? [user("teacher", 3, { contact: "0700000009" })] : [])
  const [auditLog, transaction] = [fakeAudit(), new FakeTransaction()]
  const deps = { invitations, users, auditLog, transaction, policy: new InviteTeamPolicy(), digestKey: KEY, clock: fixedClock(NOW) }
  const result = await new InviteTeamMember(deps).call({ actor: by, dto: new TeamInvitationInput({ contact, teamRole }) })
  return { result, invitations, created, auditLog, transaction }
}

test("un admin invite un numéro : 72 h, seul le haché du jeton gardé, audité, le jeton en clair rendu une fois", async () => {
  const { result, created, auditLog, transaction } = await invite()
  const { invitation, token } = granted(result)
  expect(token).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32}$/)
  expect(created).toEqual([
    {
      kind: "team",
      contact: "0700000009",
      teamRole: "content",
      invitedById: 7,
      tokenDigest: digest(token, KEY),
      expiresAt: later(NOW, 72 * HOUR),
    },
  ])
  expect(invitation.id).toBe(31)
  expect(transaction.calls).toBe(1)
  expect(auditLog.received("record")).toEqual([
    { action: "invitation.sent", actorId: 7, at: NOW, subjectType: "Invitation", subjectId: 31, metadata: { team_role: "content" } },
  ])
})

test("deux invitations n'ont jamais le même jeton", async () => {
  const [one, two] = [await invite({ contact: "0700000001" }), await invite({ contact: "0700000002" })]
  expect(granted(one.result).token).not.toBe(granted(two.result).token)
})

test.each([
  ["un visiteur", null],
  ["l'équipe contenu", actor("team", 8, { teamRole: "content" })],
  ["l'équipe terrain", actor("team", 9, { teamRole: "field" })],
  ["un enseignant", actor("teacher", 3, { schoolId: 1 })],
  ["un élève", actor("student", 4)],
])("%s est refusé, sans écriture", async (_who, by) => {
  const { result, invitations, auditLog } = await invite({ by })
  expect(codeOf(result)).toBe("forbidden")
  expect([...invitations.called, ...auditLog.called]).toEqual([])
})

test.each<[string, Options, object]>([
  ["un numéro vide et un rôle inconnu", { contact: " ", teamRole: "owner" }, { contact: ["blank"], team_role: ["inclusion"] }],
  ["un numéro mal formé", { contact: "0811223344" }, { contact: ["invalid"] }],
  ["un rôle absent", { teamRole: null }, { team_role: ["inclusion"] }],
])("%s : invalide, avant toute écriture", async (_title, options, errors) => {
  const { result, invitations, transaction } = await invite(options)
  expect(refusal(result)).toEqual(["invalid", errors])
  expect(invitations.called).toEqual([])
  expect(transaction.calls).toBe(0)
})

test("un numéro déjà lié à un compte est un conflit sur le numéro", async () => {
  const { result, created } = await invite({ hasAccount: true })
  expect(refusal(result)).toEqual(["conflict", { contact: ["taken"] }])
  expect(created).toEqual([])
})

test("un numéro qui attend déjà une invitation valable est un conflit, sans audit", async () => {
  const { result, auditLog } = await invite({ pendingUntil: later(NOW, SECOND) })
  expect(refusal(result)).toEqual(["conflict", { contact: ["already_invited"] }])
  expect(auditLog.called).toEqual([])
})

test("une invitation périmée jamais acceptée est d'abord révoquée et n'en bloque plus une nouvelle", async () => {
  const { result, invitations, created } = await invite({ pendingUntil: NOW })
  granted(result)
  expect(invitations.received("revokeExpired")).toEqual([{ kind: "team", contact: "0700000009", at: NOW }])
  expect(created).toMatchObject([{ contact: "0700000009" }])
})

test("le numéro tapé est gardé pour le formulaire", () => {
  expect(new TeamInvitationInput({ contact: "07 00 00 00 09" })).toMatchObject({ rawContact: "07 00 00 00 09", contact: "0700000009" })
})
