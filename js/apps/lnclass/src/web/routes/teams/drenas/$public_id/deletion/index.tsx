import { createFileRoute } from "@tanstack/react-router"
import type { DrenaDeletionModel } from "#contracts/teams/drenas.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { DrenaDeletion } from "#web/screens/teams/drenas/deletion.tsx"

export const Route = createFileRoute("/teams/drenas/$public_id/deletion/")({
  loader: ({ location }) => loadScreen<DrenaDeletionModel>(pathOf(location)),
  component: () => <DrenaDeletion {...Route.useLoaderData()} />,
})
