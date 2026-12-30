import { createFileRoute } from "@tanstack/react-router"
import type { TeachersModel } from "#contracts/school-admin/teachers.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Teachers } from "#web/screens/school-admin/teachers/index.tsx"

export const Route = createFileRoute("/school-admin/teachers/")({
  loader: ({ location }) => loadScreen<TeachersModel>(pathOf(location)),
  component: () => <Teachers {...Route.useLoaderData()} />,
})
