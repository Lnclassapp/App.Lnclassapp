import { createFileRoute } from "@tanstack/react-router"
import type { ActivityModel } from "#contracts/teams/cockpit/activities.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowActivity } from "#web/screens/teams/cockpit/activities/show.tsx"

export const Route = createFileRoute("/teams/dashboard/activity/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<ActivityModel>(pathOf(location), { keepRefusals: true }),
  component: () => <ShowActivity {...Route.useLoaderData()} />,
})
