import { createFileRoute } from "@tanstack/react-router"
import type { RevisionCampaignModel } from "#contracts/catalog/revision-campaigns.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { RevisionCampaign } from "#web/screens/catalog/revision-campaigns/show.tsx"

export const Route = createFileRoute("/r/$short_path/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<RevisionCampaignModel>(pathOf(location)),
  component: () => <RevisionCampaign {...Route.useLoaderData()} />,
})
