import { createFileRoute } from "@tanstack/react-router"
import type { MaterialsModel } from "#contracts/teams/materials.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Materials } from "#web/screens/teams/materials/index.tsx"

export const Route = createFileRoute("/teams/materials/")({
  loader: ({ location }) => loadScreen<MaterialsModel>(pathOf(location)),
  component: () => <Materials {...Route.useLoaderData()} />,
})
