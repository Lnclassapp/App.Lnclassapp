// @vitest-environment happy-dom
import { act, useState } from "react"
import { expect, it } from "vitest"
import type { EditRevisionCampaignModel } from "#contracts/teams/revision-campaigns.ts"
import { EditRevisionCampaign } from "#web/screens/teams/revision-campaigns/edit.tsx"
import { mount, one, press, stubApi } from "../communication/support.tsx"

const PUBLISHED = "La campagne a été publiée : son adresse ne change plus."
const campaign: EditRevisionCampaignModel = {
  publicId: "c1",
  shortPath: "r1",
  status: "draft",
  notionName: "Les fractions",
  courseName: null,
  levelName: null,
  host: "lnclass.test",
  url: "https://lnclass.test/r1",
  isPathEditable: true,
  destinationUrl: null,
}

/** La page relue après le refus : la campagne est publiée. */
function Reread() {
  const [isPathEditable, setEditable] = useState(true)
  return (
    <>
      <button type="button" id="reread" onClick={() => setEditable(false)} />
      <EditRevisionCampaign {...campaign} isPathEditable={isPathEditable} />
    </>
  )
}

it("publiée pendant la saisie, l'adresse se fige et la raison du refus reste affichée", async () => {
  const calls = stubApi({
    "PATCH /api/teams/revision-campaigns/c1": { status: 422, body: { errors: { short_path: [PUBLISHED] }, refresh: true } },
  })
  const root = await mount(<Reread />, { role: "team" })
  await press(one(root, "#revision_campaign_short_address button[type=submit]"))
  await act(async () => {})
  expect(calls).toEqual(["PATCH /api/teams/revision-campaigns/c1"])
  await press(one(root, "#reread"))
  expect(root.querySelector("#revision_campaign_short_address input")).toBeNull()
  expect(one(root, "#revision_campaign_short_path_error").textContent).toBe(PUBLISHED)
})
