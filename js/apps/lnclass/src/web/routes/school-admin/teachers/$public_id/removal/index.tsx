import { createFileRoute } from "@tanstack/react-router"
import type { TeacherRemovalModel } from "#contracts/school-admin/teachers.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeacherRemoval } from "#web/screens/school-admin/teachers/removal.tsx"

export const Route = createFileRoute("/school-admin/teachers/$public_id/removal/")({
  loader: ({ location }) => loadScreen<TeacherRemovalModel>(pathOf(location)),
  component: () => <TeacherRemoval {...Route.useLoaderData()} />,
})
