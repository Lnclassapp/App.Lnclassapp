import { createFileRoute } from "@tanstack/react-router"
import type { DirectionSchoolModel } from "#contracts/school-admin/schools.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { School } from "#web/screens/school-admin/schools/show.tsx"

export const Route = createFileRoute("/school-admin/school/")({
  loader: ({ location }) => loadScreen<DirectionSchoolModel>(pathOf(location)),
  component: () => <School school={Route.useLoaderData()} />,
})
