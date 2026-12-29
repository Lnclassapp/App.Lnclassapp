import { createFileRoute } from "@tanstack/react-router"
import type { RevisionCampaignsModel } from "#contracts/teams/revision-campaigns.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { RevisionCampaigns } from "#web/screens/teams/revision-campaigns/index.tsx"

export const Route = createFileRoute("/teams/revision-campaigns/")({
  loader: ({ location }) => loadScreen<RevisionCampaignsModel>(pathOf(location)),
  component: () => <RevisionCampaigns {...Route.useLoaderData()} />,
})
