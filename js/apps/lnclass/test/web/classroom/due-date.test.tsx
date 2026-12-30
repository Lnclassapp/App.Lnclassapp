import { afterEach, describe, expect, it, vi } from "vitest"
import { l } from "#i18n/index.ts"
import { DueBadge } from "#web/components/badge.tsx"
import { dueBadge, dueClosing, dueForTeacher, dueText } from "#web/lib/due-date.ts"
import { render } from "../shared/render.tsx"

// Lundi 5 octobre 2026, à Abidjan.
const on = "2026-10-05"

afterEach(() => {
  vi.useRealTimers()
})

describe("l'étiquette de l'élève", () => {
  it("sans échéance, ou exercice terminé : rien", () => {
    expect([dueBadge(null, { on }), dueBadge("2026-10-06", { on, done: true }), dueBadge("2026-10-02", { on, done: true })]).toEqual([
      null,
      null,
      null,
    ])
  })

  it.each([
    ["2026-10-05", "À rendre aujourd'hui", "warning", "clock"],
    ["2026-10-06", "À rendre demain", "warning", "clock"],
    ["2026-10-07", "À rendre mercredi", "neutral", "clock"],
    ["2026-10-10", "À rendre samedi", "neutral", "clock"],
    ["2026-10-12", "À rendre lundi", "neutral", "clock"],
    ["2026-10-13", "À rendre mar. 13 oct.", "neutral", "clock"],
    ["2026-10-04", "En retard · prévu hier", "warning", "exclamation-circle"],
    ["2026-09-29", "En retard · prévu mardi 29 sept.", "warning", "exclamation-circle"],
  ])("%s : « %s »", (dueOn, label, tone, icon) => {
    expect(dueBadge(dueOn, { on })).toEqual({ label, tone, icon })
  })

  it("petite par défaut, sa taille se choisit ; l'icône est décorative", () => {
    const small = render(<DueBadge dueOn={on} on={on} />)
    expect(small).toContain("ui-badge-sm")
    expect(small).toMatch(/<svg[^>]*aria-hidden="true"/)
    expect(render(<DueBadge dueOn={on} on={on} size="md" />)).toContain("ui-badge-md")
  })

  it("aujourd'hui est la date reçue du serveur : un téléphone mal réglé n'y change rien", () => {
    vi.useFakeTimers({ now: Date.UTC(2030, 0, 1) })
    expect(dueBadge(on, { on })?.label).toBe("À rendre aujourd'hui")
    expect(render(<DueBadge dueOn={on} on={on} />)).toContain("À rendre aujourd")
  })
})

it("chez l'enseignant : la date absolue, ou « Sans date limite »", () => {
  expect(["2026-10-08", "2026-10-12", null].map(dueForTeacher)).toEqual(["Pour jeu. 8 oct.", "Pour lun. 12 oct.", "Sans date limite"])
})

it("en fin de phrase : la date longue avec un seul point final", () => {
  expect(["2026-10-08", "2027-05-06", "2027-03-02"].map(dueClosing)).toEqual(["jeudi 8 oct.", "jeudi 6 mai.", "mardi 2 mars."])
})

it("les formats de la charte sont ceux de la locale", () => {
  expect([l("2026-10-08", "due_short"), l("2026-09-29", "due_long")]).toEqual(["jeu. 8 oct.", "mardi 29 sept."])
})

it("le texte seul de l'échéance, rien sans date", () => {
  expect([null, "2026-10-06", "2026-10-25"].map((dueOn) => dueText(dueOn, on))).toEqual([null, "À rendre demain", "À rendre dim. 25 oct."])
})
