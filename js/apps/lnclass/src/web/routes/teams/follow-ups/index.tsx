import { createFileRoute } from "@tanstack/react-router"
import type { FollowUpsModel } from "#contracts/teams/crm/follow-ups.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { FollowUps } from "#web/screens/teams/crm/follow-ups/index.tsx"

export const Route = createFileRoute("/teams/follow-ups/")({
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadScreen<FollowUpsModel>(pathOf(location)),
  component: () => <FollowUps {...Route.useLoaderData()} />,
})
