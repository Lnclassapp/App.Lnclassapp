import { createFileRoute } from "@tanstack/react-router"
import type { StudentEntryModel } from "#contracts/identity/student-entries.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudentEntry } from "#web/screens/identity/student-entries/new.tsx"

export const Route = createFileRoute("/student/")({
  loader: ({ location }) => loadScreen<StudentEntryModel>(pathOf(location)),
  component: () => <StudentEntry model={Route.useLoaderData()} />,
})
