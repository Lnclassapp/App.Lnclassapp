import { createFileRoute } from "@tanstack/react-router"
import type { StudentClassroomChangeModel } from "#contracts/classroom/student-classroom-changes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewStudentClassroomChange } from "#web/screens/classroom/student-classroom-changes/new.tsx"

export const Route = createFileRoute("/students/classroom/change/")({
  loader: ({ location }) => loadScreen<StudentClassroomChangeModel>(pathOf(location)),
  component: () => <NewStudentClassroomChange {...Route.useLoaderData()} />,
})
