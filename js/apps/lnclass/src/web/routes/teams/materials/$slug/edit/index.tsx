import { createFileRoute } from "@tanstack/react-router"
import type { EditMaterialModel } from "#contracts/teams/materials.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditMaterial } from "#web/screens/teams/materials/edit.tsx"

export const Route = createFileRoute("/teams/materials/$slug/edit/")({
  loader: ({ location }) => loadScreen<EditMaterialModel>(pathOf(location)),
  component: () => <EditMaterial {...Route.useLoaderData()} />,
})
