import { createFileRoute } from "@tanstack/react-router"
import type { NewMaterialModel } from "#contracts/teams/materials.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewMaterial } from "#web/screens/teams/materials/new.tsx"

export const Route = createFileRoute("/teams/materials/new/")({
  loader: ({ location }) => loadScreen<NewMaterialModel>(pathOf(location)),
  component: () => <NewMaterial {...Route.useLoaderData()} />,
})
