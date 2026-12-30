import { createFileRoute } from "@tanstack/react-router"
import type { StudentSchoolModel } from "#contracts/school/student-schools.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudentSchool } from "#web/screens/school/student-schools/show.tsx"

export const Route = createFileRoute("/students/school/")({
  loader: ({ location }) => loadScreen<StudentSchoolModel>(pathOf(location)),
  component: () => <StudentSchool {...Route.useLoaderData()} />,
})
