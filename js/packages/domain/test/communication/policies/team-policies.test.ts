import { describe, expect, test } from "vitest"
import { ApprovePushPolicy } from "../../../src/communication/policies/approve-push-policy.ts"
import { ManageArticlesPolicy } from "../../../src/communication/policies/manage-articles-policy.ts"
import { ManageIllustrationsPolicy } from "../../../src/communication/policies/manage-illustrations-policy.ts"
import { ManagePushSettingsPolicy } from "../../../src/communication/policies/manage-push-settings-policy.ts"
import { ReadArticlePolicy } from "../../../src/communication/policies/read-article-policy.ts"
import { ViewPushSettingsPolicy } from "../../../src/communication/policies/view-push-settings-policy.ts"
import { actor, outcome } from "../builders.ts"

const team = (teamRole: "admin" | "content" | "field") => actor("team", { teamRole })
const OTHERS = [
  ["un enseignant", actor("teacher")],
  ["une direction", actor("school_admin")],
  ["un élève", actor("student")],
  ["un visiteur", null],
] as const

describe.each([
  ["valider le plan du jour", new ApprovePushPolicy(), ["admin", "content", "field"]],
  ["voir les réglages", new ViewPushSettingsPolicy(), ["admin", "content", "field"]],
  ["écrire la bibliothèque d'illustrations (AV-11)", new ManageIllustrationsPolicy(), ["admin", "content", "field"]],
  ["changer un réglage", new ManagePushSettingsPolicy(), ["admin"]],
  ["gérer le blog (BL-07, BL-08)", new ManageArticlesPolicy(), ["admin", "content"]],
])("%s", (_, policy, allowed) => {
  test.each(["admin", "content", "field"] as const)("équipe %s", (teamRole) => {
    expect(outcome(policy.call({ actor: team(teamRole) }))).toBe(allowed.includes(teamRole) ? "ok" : "forbidden")
  })
  test.each(OTHERS)("%s est refusé", (_, someone) => {
    expect(outcome(policy.call({ actor: someone }))).toBe("forbidden")
  })
})

describe("lire un article", () => {
  const read = (someone: Parameters<ReadArticlePolicy["call"]>[0]["actor"], status: string) =>
    outcome(new ReadArticlePolicy().call({ actor: someone, article: { status } }))

  test.each([...OTHERS, ["le Terrain", team("field")] as const])("BL-04, BL-05 — %s : publié seulement", (_, someone) => {
    expect(["published", "draft", "archived"].map((status) => read(someone, status))).toEqual(["ok", "not_found", "expired"])
  })
  test.each(["admin", "content"] as const)("l'équipe %s lit tout état", (teamRole) => {
    expect(["published", "draft", "archived"].map((status) => read(team(teamRole), status))).toEqual(["ok", "ok", "ok"])
  })
})
