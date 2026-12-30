import { createFileRoute } from "@tanstack/react-router"
import type { ProfileModel } from "#contracts/identity/profiles.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Profile } from "#web/screens/identity/profiles/show.tsx"

export const Route = createFileRoute("/profile/")({
  loader: ({ location }) => loadScreen<ProfileModel>(pathOf(location)),
  component: () => <Profile {...Route.useLoaderData()} />,
})
