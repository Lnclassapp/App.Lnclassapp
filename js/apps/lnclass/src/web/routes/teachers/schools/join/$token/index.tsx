import { createFileRoute } from "@tanstack/react-router"
import type { TeacherSchoolJoinModel } from "#contracts/school/teacher-school-joins.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeacherSchoolJoin } from "#web/screens/school/teacher-school-joins/new.tsx"

export const Route = createFileRoute("/teachers/schools/join/$token/")({
  loader: ({ location }) => loadScreen<TeacherSchoolJoinModel>(pathOf(location)),
  component: () => <TeacherSchoolJoin model={Route.useLoaderData()} />,
})
