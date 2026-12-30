import { createFileRoute } from "@tanstack/react-router"
import type { EditClassroomPlanLineModel } from "#contracts/teams/classroom-plans.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditClassroomPlanLine } from "#web/screens/teams/classroom-plans/edit.tsx"

export const Route = createFileRoute("/teams/classroom-plan/$level_slug/{-$series_slug}/edit/")({
  loader: ({ location }) => loadScreen<EditClassroomPlanLineModel>(pathOf(location)),
  component: () => <EditClassroomPlanLine {...Route.useLoaderData()} />,
})
