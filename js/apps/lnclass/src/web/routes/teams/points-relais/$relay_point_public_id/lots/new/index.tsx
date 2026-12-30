import { createFileRoute } from "@tanstack/react-router"
import type { NewCardBatchModel } from "#contracts/teams/billing/card-batches.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewCardBatch } from "#web/screens/teams/billing/card-batches/new.tsx"

export const Route = createFileRoute("/teams/points-relais/$relay_point_public_id/lots/new/")({
  loader: ({ location }) => loadScreen<NewCardBatchModel>(pathOf(location)),
  component: () => <NewCardBatch {...Route.useLoaderData()} />,
})
