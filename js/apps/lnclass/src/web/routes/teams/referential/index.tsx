import { createFileRoute } from "@tanstack/react-router"
import type { ReferentialModel } from "#contracts/teams/referentials.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Referential } from "#web/screens/teams/referentials/show.tsx"

export const Route = createFileRoute("/teams/referential/")({
  loader: ({ location }) => loadScreen<ReferentialModel>(pathOf(location)),
  component: () => <Referential {...Route.useLoaderData()} />,
})
