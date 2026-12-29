import { createFileRoute } from "@tanstack/react-router"
import type { StudentSearchModel } from "#contracts/school-admin/student-searches.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudentSearch } from "#web/screens/school-admin/student-searches/show.tsx"

export const Route = createFileRoute("/school-admin/students/search/")({
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadScreen<StudentSearchModel>(pathOf(location)),
  component: () => <StudentSearch {...Route.useLoaderData()} />,
})
