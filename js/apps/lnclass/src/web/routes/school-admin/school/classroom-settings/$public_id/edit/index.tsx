import { createFileRoute } from "@tanstack/react-router"
import type { ClassroomSettingsModel } from "#contracts/teams/classroom-settings.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditClassroomSettings } from "#web/screens/school-admin/classroom-settings/edit.tsx"

export const Route = createFileRoute("/school-admin/school/classroom-settings/$public_id/edit/")({
  loader: ({ location }) => loadScreen<ClassroomSettingsModel>(pathOf(location)),
  component: Page,
})

function Page() {
  const { public_id: classroom } = Route.useParams()
  return <EditClassroomSettings {...Route.useLoaderData()} url={`/school-admin/school/classroom-settings/${classroom}`} />
}
