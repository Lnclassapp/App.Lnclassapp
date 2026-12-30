import { createFileRoute } from "@tanstack/react-router"
import type { DepartedTeachersModel } from "#contracts/school-admin/departed-teachers.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { DepartedTeachers } from "#web/screens/school-admin/departed-teachers/index.tsx"

export const Route = createFileRoute("/school-admin/teachers/departed/")({
  loader: ({ location }) => loadScreen<DepartedTeachersModel>(pathOf(location)),
  component: () => <DepartedTeachers {...Route.useLoaderData()} />,
})
