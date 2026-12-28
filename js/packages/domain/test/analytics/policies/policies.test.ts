import { expect, test } from "vitest"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import { RecordBehaviorPolicy } from "../../../src/analytics/policies/record-behavior-policy.ts"
import { RecordOwnUsagePolicy } from "../../../src/analytics/policies/record-own-usage-policy.ts"
import { RecordPresencePolicy } from "../../../src/analytics/policies/record-presence-policy.ts"
import { RecordUsagePolicy } from "../../../src/analytics/policies/record-usage-policy.ts"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { director, student, teacher, team } from "../fakes.ts"

const field = new Actor({ userId: 1, role: "team", teamRole: "field" })
const content = new Actor({ userId: 1, role: "team", teamRole: "content" })
const actors = { student, teacher, school_admin: director, team, content, field, visiteur: null }
type Name = keyof typeof actors

test.each<[string, { call(input: { actor: Actor | null }): { ok: boolean } }, Name[]]>([
  ["le Cockpit : l'équipe seule, quel que soit son rôle", new ReadCockpitPolicy(), ["team", "content", "field"]],
  [
    "un fait de comportement : toute personne connectée",
    new RecordBehaviorPolicy(),
    ["student", "teacher", "school_admin", "team", "content", "field"],
  ],
  [
    "son propre usage : tout compte, élève compris",
    new RecordOwnUsagePolicy(),
    ["student", "teacher", "school_admin", "team", "content", "field"],
  ],
  ["le temps passé : tous sauf l'équipe", new RecordPresencePolicy(), ["student", "teacher", "school_admin"]],
  ["une consultation, un partage : enseignant et direction", new RecordUsagePolicy(), ["teacher", "school_admin"]],
])("%s", (_title, policy, allowed) => {
  for (const name of Object.keys(actors) as Name[]) {
    const expected = allowed.includes(name) ? { ok: true } : { ok: false, code: "forbidden" }
    expect(policy.call({ actor: actors[name] }), name).toMatchObject(expected)
  }
})
