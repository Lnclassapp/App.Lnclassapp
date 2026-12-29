import { createFileRoute } from "@tanstack/react-router"
import type { DirectionClassroomModel } from "#contracts/school-admin/classrooms.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Show } from "#web/screens/school-admin/classrooms/show.tsx"

export const Route = createFileRoute("/school-admin/classrooms/$public_id/")({
  loader: ({ location }) => loadScreen<DirectionClassroomModel>(pathOf(location)),
  component: () => <Show classroom={Route.useLoaderData()} />,
})
