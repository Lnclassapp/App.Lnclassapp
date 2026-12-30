import { createFileRoute } from "@tanstack/react-router"
import type { EditStaffPositionModel } from "#contracts/teams/school-staff-positions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditStaffPosition } from "#web/screens/teams/school-staff-positions/edit.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/staff/$staff_member_public_id/position/edit/")({
  loader: ({ location }) => loadScreen<EditStaffPositionModel>(pathOf(location)),
  component: () => <EditStaffPosition {...Route.useLoaderData()} />,
})
