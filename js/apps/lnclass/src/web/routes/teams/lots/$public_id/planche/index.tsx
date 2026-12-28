import { createFileRoute } from "@tanstack/react-router"
import type { CardBatchSheetModel } from "#contracts/teams/billing/card-batches.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { CardBatchSheet } from "#web/screens/teams/billing/card-batches/show.tsx"

export const Route = createFileRoute("/teams/lots/$public_id/planche/")({
  loader: ({ location }) => loadScreen<CardBatchSheetModel>(pathOf(location)),
  component: () => <CardBatchSheet {...Route.useLoaderData()} />,
})
