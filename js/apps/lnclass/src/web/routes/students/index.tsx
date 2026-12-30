import { createFileRoute } from "@tanstack/react-router"
import type { StudentHomeModel } from "#contracts/classroom/student-homes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudentHomePage } from "#web/screens/classroom/student-homes/show.tsx"
import { withHomeParts } from "#web/screens/classroom/student-homes/views.ts"

export const Route = createFileRoute("/students/")({
  loader: async ({ location }) => withHomeParts(await loadScreen<StudentHomeModel>(pathOf(location))),
  component: () => <StudentHomePage model={Route.useLoaderData()} />,
})
