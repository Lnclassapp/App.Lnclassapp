// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import type { ActivityModel } from "#contracts/teams/cockpit/activities.ts"
import { DateField } from "#web/screens/teams/cockpit/activities/date-field.tsx"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)

it("une date saisie que le serveur écarte s'efface à sa réponse, pas avant", async () => {
  const place = document.createElement("div")
  const root = createRoot(place)
  const show = (query: ActivityModel["query"]) =>
    act(async () => root.render(<DateField id="activity_from" name="from" label="Du" query={query} value={null} max="2026-12-16" />))
  const input = () => place.querySelector("input")

  await show({ period: "yesterday" })
  const typed = input()
  if (typed !== null) typed.value = "2026-12-01"
  await show({ period: "yesterday" })
  expect(input()?.value).toBe("2026-12-01")
  await show({ period: "yesterday", from: "2026-12-01", to: "2026-12-10" })
  expect(input()?.value).toBe("")
  await act(async () => root.unmount())
})
