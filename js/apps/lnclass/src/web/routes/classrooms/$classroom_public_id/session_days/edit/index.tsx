import { createFileRoute } from "@tanstack/react-router"
import type { EditSessionDaysModel } from "#contracts/classroom/session-days.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Edit } from "#web/screens/classroom/session-days/edit.tsx"

export const Route = createFileRoute("/classrooms/$classroom_public_id/session_days/edit/")({
  loader: ({ location }) => loadScreen<EditSessionDaysModel>(pathOf(location)),
  component: () => <Edit {...Route.useLoaderData()} />,
})
