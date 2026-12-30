import { createFileRoute } from "@tanstack/react-router"
import type { TeacherSchoolsModel } from "#contracts/school/teacher-schools.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeacherSchools } from "#web/screens/school/teacher-schools/index.tsx"

export const Route = createFileRoute("/teachers/schools/")({
  loader: ({ location }) => loadScreen<TeacherSchoolsModel>(pathOf(location)),
  component: () => <TeacherSchools model={Route.useLoaderData()} />,
})
