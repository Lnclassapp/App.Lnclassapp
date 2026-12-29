import { createFileRoute } from "@tanstack/react-router"
import type { EditFollowUpAssigneeModel } from "#contracts/teams/crm/follow-up-assignees.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditFollowUpAssignee } from "#web/screens/teams/crm/follow-ups/edit.tsx"

export const Route = createFileRoute("/teams/follow-ups/$follow_up_public_id/assignee/edit/")({
  loader: ({ location }) => loadScreen<EditFollowUpAssigneeModel>(pathOf(location)),
  component: () => <EditFollowUpAssignee {...Route.useLoaderData()} />,
})
