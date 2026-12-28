import { createFileRoute } from "@tanstack/react-router"
import type { ClassroomPlanModel } from "#contracts/teams/classroom-plans.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ClassroomPlanScreen } from "#web/screens/teams/classroom-plans/show.tsx"

export const Route = createFileRoute("/teams/classroom-plan/")({
  loader: ({ location }) => loadScreen<ClassroomPlanModel>(pathOf(location)),
  component: () => <ClassroomPlanScreen {...Route.useLoaderData()} />,
})
