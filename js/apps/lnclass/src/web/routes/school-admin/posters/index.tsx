import { createFileRoute } from "@tanstack/react-router"
import type { SchoolPostersModel } from "#contracts/classroom/school-posters.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Show } from "#web/screens/classroom/school-posters/show.tsx"

export const Route = createFileRoute("/school-admin/posters/")({
  loader: ({ location }) => loadScreen<SchoolPostersModel>(pathOf(location)),
  component: () => <Show {...Route.useLoaderData()} />,
})
