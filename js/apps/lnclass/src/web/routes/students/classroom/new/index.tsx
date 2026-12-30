import { createFileRoute } from "@tanstack/react-router"
import type { StudentClassroomChoiceModel } from "#contracts/classroom/student-classroom-choices.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewStudentClassroomChoice } from "#web/screens/classroom/student-classroom-choices/new.tsx"

export const Route = createFileRoute("/students/classroom/new/")({
  loader: ({ location }) => loadScreen<StudentClassroomChoiceModel>(pathOf(location)),
  component: () => <NewStudentClassroomChoice {...Route.useLoaderData()} />,
})
