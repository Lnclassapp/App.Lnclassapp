import { createFileRoute } from "@tanstack/react-router"
import type { EditCourseModel } from "#contracts/teams/courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditCourse } from "#web/screens/teams/courses/edit.tsx"

export const Route = createFileRoute("/teams/courses/$slug/edit/")({
  loader: ({ location }) => loadScreen<EditCourseModel>(pathOf(location)),
  component: () => <EditCourse {...Route.useLoaderData()} />,
})
