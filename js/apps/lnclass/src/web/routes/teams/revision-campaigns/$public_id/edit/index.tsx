import { createFileRoute } from "@tanstack/react-router"
import type { EditRevisionCampaignModel } from "#contracts/teams/revision-campaigns.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditRevisionCampaign } from "#web/screens/teams/revision-campaigns/edit.tsx"

export const Route = createFileRoute("/teams/revision-campaigns/$public_id/edit/")({
  loader: ({ location }) => loadScreen<EditRevisionCampaignModel>(pathOf(location)),
  component: () => <EditRevisionCampaign {...Route.useLoaderData()} />,
})
