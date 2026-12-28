import { createFileRoute } from "@tanstack/react-router"
import type { StudentFileModel } from "#contracts/classroom/classroom-students.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Show } from "#web/screens/classroom/classroom-students/show.tsx"

export const Route = createFileRoute("/classrooms/$classroom_public_id/students/$student_public_id/")({
  loader: ({ location }) => loadScreen<StudentFileModel>(pathOf(location)),
  component: () => <Show file={Route.useLoaderData()} />,
})
