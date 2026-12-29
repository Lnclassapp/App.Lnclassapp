import { createFileRoute } from "@tanstack/react-router"
import type { NewAssignmentModel } from "#contracts/classroom/assignments.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { New } from "#web/screens/classroom/assignments/new.tsx"

export const Route = createFileRoute("/classrooms/$classroom_public_id/assignments/new/")({
  loader: async ({ location }) => ({
    ...(await loadScreen<NewAssignmentModel>(pathOf(location))),
    fromCard: new URLSearchParams(location.searchStr).get("card") === "1",
  }),
  component: () => <New {...Route.useLoaderData()} />,
})
