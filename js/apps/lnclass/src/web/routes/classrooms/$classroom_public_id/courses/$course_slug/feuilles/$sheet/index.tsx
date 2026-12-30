import { createFileRoute } from "@tanstack/react-router"
import type { ClassroomPrepareSheetModel } from "#contracts/classroom/classroom-prepare-sheets.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ClassroomPrepareSheet } from "#web/screens/classroom/classroom-prepare-sheets/show.tsx"

export const Route = createFileRoute("/classrooms/$classroom_public_id/courses/$course_slug/feuilles/$sheet/")({
  loader: ({ location }) => loadScreen<ClassroomPrepareSheetModel>(pathOf(location)),
  component: () => <ClassroomPrepareSheet model={Route.useLoaderData()} />,
})
