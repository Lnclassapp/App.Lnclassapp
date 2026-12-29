import { createFileRoute } from "@tanstack/react-router"
import type { UserModel } from "#contracts/teams/cockpit/users.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowUser } from "#web/screens/teams/cockpit/users/show.tsx"

export const Route = createFileRoute("/teams/dashboard/users/$public_id/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<UserModel>(pathOf(location), { keepRefusals: true }),
  component: () => <ShowUser {...Route.useLoaderData()} />,
})
