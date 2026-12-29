import { createFileRoute } from "@tanstack/react-router"
import type { StudentHomeModel } from "#contracts/classroom/student-homes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudentHomePage } from "#web/screens/classroom/student-homes/show.tsx"

export const Route = createFileRoute("/students/")({
  loader: ({ location }) => loadScreen<StudentHomeModel>(pathOf(location)),
  component: () => <StudentHomePage model={Route.useLoaderData()} />,
})
