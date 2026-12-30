import { createFileRoute } from "@tanstack/react-router"
import type { SchoolHealthsModel } from "#contracts/teams/cockpit/school-healths.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowSchoolHealths } from "#web/screens/teams/cockpit/school-healths/show.tsx"

export const Route = createFileRoute("/teams/dashboard/school_health/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<SchoolHealthsModel>(pathOf(location)),
  component: () => <ShowSchoolHealths {...Route.useLoaderData()} />,
})
