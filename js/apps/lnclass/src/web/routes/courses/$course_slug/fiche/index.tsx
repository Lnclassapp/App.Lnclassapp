import { createFileRoute } from "@tanstack/react-router"
import type { CourseSheetModel } from "#contracts/catalog/courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { CourseSheet } from "#web/screens/catalog/courses/fiche.tsx"

export const Route = createFileRoute("/courses/$course_slug/fiche/")({
  loader: ({ location }) => loadScreen<CourseSheetModel>(pathOf(location)),
  component: () => <CourseSheet sheet={Route.useLoaderData()} />,
})
