import { createFileRoute } from "@tanstack/react-router"
import type { UsersModel } from "#contracts/teams/cockpit/users.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { UsersIndex } from "#web/screens/teams/cockpit/users/index.tsx"

export const Route = createFileRoute("/teams/dashboard/users/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<UsersModel>(pathOf(location), { keepRefusals: true }),
  component: () => <UsersIndex {...Route.useLoaderData()} />,
})
