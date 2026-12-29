import { createFileRoute } from "@tanstack/react-router"
import type { FillAssignedSheetModel } from "#contracts/classroom/student-assigned-sheets.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { AssignedSheetFill } from "#web/screens/classroom/student-assigned-sheets/fill.tsx"

export const Route = createFileRoute("/students/classroom/devoirs/$sheet/remplir/")({
  loader: ({ location }) => loadScreen<FillAssignedSheetModel>(pathOf(location)),
  component: () => <AssignedSheetFill model={Route.useLoaderData()} />,
})
