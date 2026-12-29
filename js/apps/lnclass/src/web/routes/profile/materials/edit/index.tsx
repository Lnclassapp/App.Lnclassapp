import { createFileRoute } from "@tanstack/react-router"
import type { EditProfileMaterialsModel } from "#contracts/identity/profile-materials.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditProfileMaterials } from "#web/screens/identity/profile-materials/edit.tsx"

export const Route = createFileRoute("/profile/materials/edit/")({
  loader: ({ location }) => loadScreen<EditProfileMaterialsModel>(pathOf(location)),
  component: () => <EditProfileMaterials {...Route.useLoaderData()} />,
})
