import { createFileRoute } from "@tanstack/react-router"
import type { EditProfileNameModel } from "#contracts/identity/profile-names.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditProfileName } from "#web/screens/identity/profile-names/edit.tsx"

export const Route = createFileRoute("/profile/name/edit/")({
  loader: ({ location }) => loadScreen<EditProfileNameModel>(pathOf(location)),
  component: () => <EditProfileName {...Route.useLoaderData()} />,
})
