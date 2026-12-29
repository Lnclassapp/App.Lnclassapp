import { createFileRoute } from "@tanstack/react-router"
import type { CoursesModel } from "#contracts/catalog/courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { CoursesIndex } from "#web/screens/catalog/courses/index.tsx"

export const Route = createFileRoute("/courses/")({
  loader: ({ location }) => loadScreen<CoursesModel>(pathOf(location)),
  component: () => <CoursesIndex courses={Route.useLoaderData()} />,
})
