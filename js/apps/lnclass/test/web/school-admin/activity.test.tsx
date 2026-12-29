// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest"
import type { ActivityModel } from "#contracts/school-admin/activities.ts"
import { Activity } from "#web/screens/school-admin/activities/activity.tsx"
import { one, render, texts } from "../communication/support.tsx"

vi.setSystemTime("2027-01-15T08:00:00Z") // l'horloge du téléphone ne décide pas d'« Aujourd'hui »

const classroom = (name: string) => ({ publicId: name.replaceAll(" ", "-"), name })
const model: ActivityModel = {
  today: "2026-10-04" as ActivityModel["today"],
  events: [
    {
      ...{ kind: "assignment", at: "2026-10-04T10:42:00.000Z", teacher: { gender: "male", lastName: "Kouassi" } },
      ...{ exerciseTitle: "Les <b>fractions</b>", classroom: classroom("3ème 2") },
    },
    { kind: "student_joined", at: "2026-10-03T16:05:00.000Z", firstName: "Moussa", lastInitial: "B", classroom: classroom("6ème 1") },
    { kind: "student_joined", at: "2026-10-03T08:00:00.000Z", firstName: "Awa", lastInitial: "K", classroom: classroom("6ème 1") },
    { kind: "teacher_joined", at: "2026-09-29T09:30:00.000Z", teacher: { gender: "female", lastName: "Traoré" } },
  ],
}
const at = { role: "school_admin", path: "/school-admin/school" } as const

describe("« Activité récente »", () => {
  it("groupée par jour, une phrase par événement ; un titre reste du texte ; la classe est un lien, pas l'arrivée d'un enseignant", async () => {
    const html = await render(<Activity {...model} />, at)
    expect(texts(html, "h3")).toEqual(["Aujourd'hui", "Hier", "Mardi 29 sept."])
    expect(texts(html, "ul:nth-of-type(1) li, ul:nth-of-type(2) li, ul:nth-of-type(3) li").map((row) => row.slice(0, -5))).toEqual([
      "M. Kouassi a donné « Les <b>fractions</b> » à 3ème 2",
      "Moussa B. a rejoint 6ème 1",
      "Awa K. a rejoint 6ème 1",
      "Mme Traoré a rejoint l'établissement",
    ])
    const times = [...html.querySelectorAll("time")].map((time) => [time.getAttribute("datetime"), time.textContent])
    expect(times.filter((_, index) => index !== 2)).toEqual([
      ["2026-10-04T10:42:00Z", "10:42"],
      ["2026-10-03T16:05:00Z", "16:05"],
      ["2026-09-29T09:30:00Z", "09:30"],
    ])
    expect([...html.querySelectorAll("li a")].map((link) => link.getAttribute("href"))).toEqual(
      ["3ème-2", "6ème-1", "6ème-1"].map((id) => `/school-admin/classrooms/${id}`),
    )
    // Seul le premier jour perd sa marge du haut : les titres et les listes sont frères.
    expect(html.querySelectorAll("h3:first-child")).toHaveLength(1)
  })

  it("un enseignant anonymisé est dit par sa fonction ; sans événement, l'état vide", async () => {
    const gone = { ...model, events: [{ kind: "teacher_joined", at: "2026-10-04T10:42:00.000Z", teacher: null }] } as ActivityModel
    expect(one(await render(<Activity {...gone} />, at), "li p").textContent).toBe("Un enseignant a rejoint l'établissement")
    const empty = await render(<Activity {...model} events={[]} />, at)
    expect(empty.textContent).toBe("Rien de nouveau ces 30 derniers jours")
  })
})
