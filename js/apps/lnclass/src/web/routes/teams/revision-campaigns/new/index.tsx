import { createFileRoute } from "@tanstack/react-router"
import type { NewRevisionCampaignModel } from "#contracts/teams/revision-campaigns.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewRevisionCampaign } from "#web/screens/teams/revision-campaigns/new.tsx"

export const Route = createFileRoute("/teams/revision-campaigns/new/")({
  loader: ({ location }) => loadScreen<NewRevisionCampaignModel>(pathOf(location)),
  component: () => <NewRevisionCampaign {...Route.useLoaderData()} />,
})
