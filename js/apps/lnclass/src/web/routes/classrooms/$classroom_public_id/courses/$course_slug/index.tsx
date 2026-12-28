import { createFileRoute } from "@tanstack/react-router"
import type { ClassroomCourseModel } from "#contracts/classroom/classroom-courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Show } from "#web/screens/classroom/classroom-courses/show.tsx"

export const Route = createFileRoute("/classrooms/$classroom_public_id/courses/$course_slug/")({
  loader: ({ location }) => loadScreen<ClassroomCourseModel>(pathOf(location)),
  component: () => <Show lesson={Route.useLoaderData()} />,
})
