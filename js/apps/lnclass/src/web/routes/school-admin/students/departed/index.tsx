import { createFileRoute } from "@tanstack/react-router"
import type { DepartedStudentsModel } from "#contracts/school-admin/departed-students.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { DepartedStudents } from "#web/screens/school-admin/departed-students/index.tsx"

export const Route = createFileRoute("/school-admin/students/departed/")({
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadScreen<DepartedStudentsModel>(pathOf(location)),
  component: () => <DepartedStudents {...Route.useLoaderData()} />,
})
