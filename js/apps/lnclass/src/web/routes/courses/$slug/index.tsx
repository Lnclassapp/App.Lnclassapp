import { createFileRoute } from "@tanstack/react-router"
import type { CourseModel } from "#contracts/catalog/courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { CourseShow } from "#web/screens/catalog/courses/show.tsx"
import { withCourseView } from "#web/screens/catalog/courses/views.ts"

export const Route = createFileRoute("/courses/$slug/")({
  loader: async ({ location }) => withCourseView(await loadScreen<CourseModel>(pathOf(location))),
  component: () => <CourseShow course={Route.useLoaderData()} />,
})
