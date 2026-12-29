import { createFileRoute } from "@tanstack/react-router"
import type { CourseModel } from "#contracts/catalog/courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { CourseShow } from "#web/screens/catalog/courses/show.tsx"

export const Route = createFileRoute("/courses/$slug/")({
  loader: ({ location }) => loadScreen<CourseModel>(pathOf(location)),
  component: () => <CourseShow course={Route.useLoaderData()} />,
})
