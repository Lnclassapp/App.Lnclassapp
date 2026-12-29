import { createFileRoute } from "@tanstack/react-router"
import type { NewCourseModel } from "#contracts/teams/courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewCourse } from "#web/screens/teams/courses/new.tsx"

export const Route = createFileRoute("/teams/courses/new/")({
  loader: ({ location }) => loadScreen<NewCourseModel>(pathOf(location)),
  component: () => <NewCourse {...Route.useLoaderData()} />,
})
