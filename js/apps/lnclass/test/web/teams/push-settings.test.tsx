// @vitest-environment happy-dom
import { PushMotive } from "@lnclass/domain/communication/entities/push-motive"
import { expect, it, vi } from "vitest"
import type { PushHistoryModel, PushModeModel, PushSettingsModel } from "#contracts/teams/push-settings.ts"
import { Toasts } from "#web/components/toasts.tsx"
import { PushSettings } from "#web/screens/teams/push-settings/show.tsx"
import { mount, one, press, render, stubApi, texts } from "../communication/support.tsx"

const PATH = "/teams/notifications"
const TEAM = { role: "team", path: PATH } as const
const mode = (motive: PushModeModel["motive"], attributes: Partial<PushModeModel> = {}): PushModeModel => ({
  motive,
  example: "Ton prof t'a donné 3 exercices.",
  automatic: false,
  byName: null,
  at: null,
  ...attributes,
})
const due = mode("assignment_due", { automatic: true, byName: "Awa K.", at: "2026-11-20T09:00:00.000Z" })
const entry = (attributes: Partial<PushHistoryModel> = {}): PushHistoryModel => ({
  kind: "setting_on",
  at: "2026-11-25T09:12:00.000Z",
  byName: "Awa K.",
  motive: "assignment_due",
  count: null,
  ...attributes,
})
const page = (changes: Partial<PushSettingsModel> = {}) => (
  <>
    <PushSettings
      model={{
        modes: PushMotive.PRIORITY.map((motive) => mode(motive)),
        history: [],
        switchOn: true,
        configured: true,
        canManage: true,
        ...changes,
      }}
    />
    <Toasts flash={[]} />
  </>
)
const checkbox = (root: ParentNode, motive: string) =>
  one<HTMLInputElement>(root, `#push_motive_${motive} input[type=checkbox][role=switch]`)
const stateOf = (root: ParentNode, motive: string) => one(root, `#push_motive_${motive}_state`).textContent

it("les huit motifs, chacun avec sa case ouverte, son exemple et son aide", async () => {
  const root = await render(page(), TEAM)
  expect(texts(root, "h1")).toEqual(["Notifications"])
  expect([...root.querySelectorAll("#push_settings_modes li")].map(({ id }) => id)).toEqual(
    PushMotive.PRIORITY.map((motive) => `push_motive_${motive}`),
  )
  for (const motive of PushMotive.PRIORITY) {
    expect(checkbox(root, motive).disabled, motive).toBe(false)
    const reminder = motive === "teacher_assignment" ? "Part à 10 h, 14 h et 19 h, les jours de cours." : "Part entre 6 h et 21 h."
    const hint = PushMotive.isEvent(motive) ? "Part dès l'événement, à toute heure." : reminder
    expect(stateOf(root, motive)).toBe(`${hint} Décoché : rien ne part.`)
  }
  expect(one(root, "#push_motive_assignment_new").textContent).toContain("Exercice assigné")
  expect(one(root, "#push_motive_teacher_assignment").textContent).toContain("Enseignant : exercice à donner")
  expect(one(root, "#push_motive_assignment_new").textContent).toContain("t'a donné 3 exercices")
})

it("coché : par qui et depuis quand ; hors admin, la case est fermée et dit pourquoi", async () => {
  const root = await render(page({ modes: [due, mode("quiz_prep")], canManage: false }), TEAM)
  expect(stateOf(root, "assignment_due")).toContain("Automatique depuis le 20 nov., par Awa K.")
  expect([checkbox(root, "assignment_due").checked, checkbox(root, "quiz_prep").checked]).toEqual([true, false])
  one(root, "#push_motive_quiz_prep input[type=checkbox][disabled][aria-disabled=true]")
  expect(stateOf(root, "quiz_prep")).toContain("Seul un admin peut changer ce réglage.")
})

it.each([
  [{ modes: [due, mode("quiz_prep")] }, []],
  [{}, ["push_settings_nothing_checked"]],
  [{ configured: false }, ["push_settings_not_configured"]],
  [{ configured: false, switchOn: false }, ["push_settings_switch_off"]],
])("le bandeau ne dit que le premier cas : %o", async (changes, ids) => {
  const root = await render(page(changes), TEAM)
  expect([...root.querySelectorAll("[id^=push_settings_][role=status]")].map(({ id }) => id)).toEqual(ids)
})

it("l'historique : vide, puis à l'heure d'Abidjan, vingt lignes et « Voir plus »", async () => {
  expect((await render(page(), TEAM)).querySelector("#push_history")?.textContent).toContain("Aucun réglage ni envoi validé")
  const history = [
    entry(),
    entry({ kind: "approval", motive: "inactive", count: 1 }),
    entry({ kind: "approval", motive: "inactive", count: 42, at: "2026-11-24T09:12:00.000Z" }),
    entry({ kind: "setting_off", motive: "quiz_prep" }),
    ...Array.from({ length: 18 }, (_, index) => entry({ at: `2026-11-${20 - index}T08:00:00.000Z`.replace(/-(\d)T/, "-0$1T") })),
  ]
  const root = await render(page({ history }), TEAM)
  const lines = texts(root, "#push_history_list li")
  expect(lines).toHaveLength(20)
  expect(lines.slice(0, 4)).toEqual([
    "25 nov. 9 h 12 · Awa K. a rendu Devoir à rendre demain automatique",
    "25 nov. 9 h 12 · Awa K. a validé Élève inactif (3, 7, 14 jours) — 1 élève",
    "24 nov. 9 h 12 · Awa K. a validé Élève inactif (3, 7, 14 jours) — 42 élèves",
    "25 nov. 9 h 12 · Awa K. a décoché Interro demain",
  ])
  expect(texts(root, "#push_history details summary")).toEqual(["Voir plus (2)"])
  expect(root.querySelectorAll("#push_history details li")).toHaveLength(2)
})

// happy-dom donne le formulaire lui-même comme bouton d'envoi ; un navigateur n'en donne aucun.
vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(function (this: HTMLFormElement) {
  this.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }))
})
const PATCH = `PATCH /api${PATH}/motives/assignment_due`

it("cocher : la ligne et l'historique changent sur place, avec un message ; le reste ne bouge pas", async () => {
  const flash = { kind: "notice", message: "Réglage enregistré." }
  const calls = stubApi({ [PATCH]: { body: { mode: due, history: [entry()], flash } } })
  const root = await mount(page(), TEAM)
  const box = checkbox(root, "assignment_due")
  await press(box)
  expect(calls).toEqual([PATCH])
  expect(checkbox(root, "assignment_due"), "la case garde le focus").toBe(box)
  expect([box.checked, stateOf(root, "assignment_due")]).toEqual([
    true,
    "Part entre 6 h et 21 h. Automatique depuis le 20 nov., par Awa K.",
  ])
  expect(texts(root, "#push_history_list li")).toEqual(["25 nov. 9 h 12 · Awa K. a rendu Devoir à rendre demain automatique"])
  expect(checkbox(root, "quiz_prep").checked).toBe(false)
  expect(texts(root, "#toasts p")).toContain("Réglage enregistré.")
})

it("rien de coché : la page dit que rien ne part ; la première case cochée retire le message sur place", async () => {
  stubApi({ [PATCH]: { body: { mode: due, history: [entry()], flash: { kind: "notice", message: "Réglage enregistré." } } } })
  const root = await mount(page(), TEAM)
  expect(texts(root, "#push_settings_nothing_checked p")).toEqual(["Aucune notification ne part tant que rien n'est coché."])
  await press(checkbox(root, "assignment_due"))
  expect(root.querySelector("#push_settings_nothing_checked")).toBeNull()
})

it.each([403, 422])("refusé (%i) : la case revient à l'état du serveur, l'historique reste, une alerte le dit", async (status) => {
  const flash = { kind: "alert", message: "Ce réglage n'a pas été enregistré." }
  stubApi({ [PATCH]: { status, body: { mode: mode("assignment_due"), flash } } })
  const root = await mount(page({ history: [entry({ motive: "quiz_prep" })] }), TEAM)
  await press(checkbox(root, "assignment_due"))
  expect(checkbox(root, "assignment_due").checked).toBe(false)
  expect(texts(root, "#push_history_list li")).toHaveLength(1)
  expect(texts(root, "#toasts [role=alert] p")).toContain("Ce réglage n'a pas été enregistré.")
})
