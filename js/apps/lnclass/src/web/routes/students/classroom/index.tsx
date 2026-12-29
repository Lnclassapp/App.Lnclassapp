import { createFileRoute } from "@tanstack/react-router"
import type { StudentClassroomModel } from "#contracts/classroom/student-classrooms.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudentClassroom } from "#web/screens/classroom/student-classrooms/show.tsx"

export const Route = createFileRoute("/students/classroom/")({
  loader: ({ location }) => loadScreen<StudentClassroomModel>(pathOf(location)),
  component: () => <StudentClassroom model={Route.useLoaderData()} />,
})
