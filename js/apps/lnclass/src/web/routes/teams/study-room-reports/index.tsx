import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomReportsModel } from "#contracts/teams/study-room-reports.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRoomReports } from "#web/screens/teams/study-room-reports/index.tsx"

export const Route = createFileRoute("/teams/study-room-reports/")({
  loader: ({ location }) => loadScreen<StudyRoomReportsModel>(pathOf(location)),
  component: () => <StudyRoomReports {...Route.useLoaderData()} />,
})
