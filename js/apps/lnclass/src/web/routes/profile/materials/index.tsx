import { createFileRoute } from "@tanstack/react-router"
import type { ProfileMaterialsModel } from "#contracts/identity/profile-materials.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ProfileMaterials } from "#web/screens/identity/profile-materials/show.tsx"

export const Route = createFileRoute("/profile/materials/")({
  loader: ({ location }) => loadScreen<ProfileMaterialsModel>(pathOf(location)),
  component: () => <ProfileMaterials {...Route.useLoaderData()} />,
})
