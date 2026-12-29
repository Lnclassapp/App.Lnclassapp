import { createFileRoute } from "@tanstack/react-router"
import type { AssignmentFollowUpModel } from "#contracts/classroom/assignment-follow-ups.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Show } from "#web/screens/classroom/assignment-follow-ups/show.tsx"

export const Route = createFileRoute("/classrooms/$classroom_public_id/assignments/$public_id/")({
  loader: ({ location }) => loadScreen<AssignmentFollowUpModel>(pathOf(location)),
  component: () => <Show followUp={Route.useLoaderData()} />,
})
