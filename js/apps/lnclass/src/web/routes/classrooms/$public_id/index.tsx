import { createFileRoute } from "@tanstack/react-router"
import type { ClassroomModel } from "#contracts/classroom/classrooms.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Show } from "#web/screens/classroom/classrooms/show.tsx"

export const Route = createFileRoute("/classrooms/$public_id/")({
  loader: ({ location }) => loadScreen<ClassroomModel>(pathOf(location)),
  component: () => <Show classroom={Route.useLoaderData()} />,
})
