import { createFileRoute } from "@tanstack/react-router"
import type { EditDrenaModel } from "#contracts/teams/drenas.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditDrena } from "#web/screens/teams/drenas/edit.tsx"

export const Route = createFileRoute("/teams/drenas/$public_id/edit/")({
  loader: ({ location }) => loadScreen<EditDrenaModel>(pathOf(location)),
  component: () => <EditDrena {...Route.useLoaderData()} />,
})
