import { createFileRoute } from "@tanstack/react-router"
import type { AssignedSheetModel } from "#contracts/classroom/student-assigned-sheets.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { AssignedSheetShow } from "#web/screens/classroom/student-assigned-sheets/show.tsx"

export const Route = createFileRoute("/students/classroom/devoirs/$sheet/")({
  loader: ({ location }) => loadScreen<AssignedSheetModel>(pathOf(location)),
  component: () => <AssignedSheetShow model={Route.useLoaderData()} />,
})
