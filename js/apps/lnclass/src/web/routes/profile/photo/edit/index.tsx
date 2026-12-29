import { createFileRoute } from "@tanstack/react-router"
import type { EditProfilePhotoModel } from "#contracts/identity/profile-photos.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditProfilePhoto } from "#web/screens/identity/profile-photos/edit.tsx"

export const Route = createFileRoute("/profile/photo/edit/")({
  loader: ({ location }) => loadScreen<EditProfilePhotoModel>(pathOf(location)),
  component: () => <EditProfilePhoto {...Route.useLoaderData()} />,
})
