import { describe, expect, it } from "vitest"
import { type FollowUpFacts, FollowUpSignals } from "../../../src/crm/entities/follow-up-signals.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"
import { followUp } from "../fakes.ts"

const TODAY = "2026-11-05"
const ago = (days: number) => addDays(TODAY, -days)
const reasons = (facts: Partial<FollowUpFacts>) =>
  FollowUpSignals.reasons({
    stage: "prospect",
    lastActivityOn: null,
    firstAttachedOn: null,
    lastInteractionOn: null,
    overdue: false,
    deactivated: false,
    today: TODAY,
    ...facts,
  })

describe("FollowUpSignals", () => {
  it.each<[string, Partial<FollowUpFacts>, string[]]>([
    ["rien à dire", {}, []],
    ["CA-15 : relance en retard", { overdue: true }, ["overdue"]],
    ["CA-16 : activité il y a 15 jours", { stage: "registered", lastActivityOn: ago(15) }, ["usage_lost"]],
    ["CA-16 : il y a 20 jours", { stage: "registered", lastActivityOn: ago(20) }, ["usage_lost"]],
    ["CA-16 : il y a 60 jours", { stage: "registered", lastActivityOn: ago(60) }, ["usage_lost"]],
    ["activité récente", { stage: "active", lastActivityOn: ago(14) }, []],
    ["activité de plus de 60 jours", { stage: "registered", lastActivityOn: ago(61) }, []],
    ["CA-17 : démo, silence de 8 jours", { stage: "demo_done", lastInteractionOn: ago(8) }, ["demo_stalled"]],
    ["CA-17 : démo, silence de 7 jours", { stage: "demo_done", lastInteractionOn: ago(7) }, ["demo_stalled"]],
    ["CA-17 : démo, aucun échange", { stage: "demo_done" }, ["demo_stalled"]],
    ["démo, silence de 6 jours", { stage: "demo_done", lastInteractionOn: ago(6) }, []],
    ["silence sans démo", { stage: "prospect", lastInteractionOn: ago(30) }, []],
    ["CA-18 : rattachée depuis 15 jours, jamais active", { stage: "registered", firstAttachedOn: ago(15) }, ["registered_idle"]],
    ["rattachée depuis 14 jours", { stage: "registered", firstAttachedOn: ago(14) }, []],
    ["rattachée et active", { stage: "active", firstAttachedOn: ago(40), lastActivityOn: ago(2) }, []],
    ["CA-19 : école désactivée", { overdue: true, deactivated: true, stage: "registered", firstAttachedOn: ago(40) }, []],
    ["CA-19 : école perdue", { stage: "lost", overdue: true, lastActivityOn: ago(30) }, []],
    [
      "les raisons s'ajoutent, dans l'ordre de la page",
      { stage: "registered", overdue: true, lastActivityOn: ago(20) },
      ["overdue", "usage_lost"],
    ],
  ])("%s", (_title, facts, expected) => {
    expect(reasons(facts)).toEqual(expected)
  })

  it("les quatre raisons de l'ADR, dans l'ordre de la page", () => {
    expect(FollowUpSignals.REASONS).toEqual(["overdue", "usage_lost", "demo_stalled", "registered_idle"])
  })

  it("une relance ouverte est due le jour prévu, pas la veille ; faite, elle ne l'est plus", () => {
    const row = followUp({ dueOn: TODAY })
    expect([row.isDue(ago(1)), row.isDue(TODAY), row.with({ status: "done" }).isDue(TODAY)]).toEqual([false, true, false])
  })
})
