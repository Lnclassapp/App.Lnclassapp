import { createFileRoute } from "@tanstack/react-router"
import type { CoursesModel } from "#contracts/catalog/courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { CoursesIndex } from "#web/screens/catalog/courses/index.tsx"
import { withCoursesView } from "#web/screens/catalog/courses/views.ts"

export const Route = createFileRoute("/courses/")({
  loader: async ({ location }) => withCoursesView(await loadScreen<CoursesModel>(pathOf(location))),
  component: () => <CoursesIndex courses={Route.useLoaderData()} />,
})
