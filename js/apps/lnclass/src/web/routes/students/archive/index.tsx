import { createFileRoute } from "@tanstack/react-router"
import type { StudentArchiveModel } from "#contracts/classroom/student-archives.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudentArchive } from "#web/screens/classroom/student-archives/show.tsx"

export const Route = createFileRoute("/students/archive/")({
  loader: ({ location }) => loadScreen<StudentArchiveModel>(pathOf(location)),
  component: () => <StudentArchive model={Route.useLoaderData()} />,
})
