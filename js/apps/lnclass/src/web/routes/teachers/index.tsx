import { createFileRoute } from "@tanstack/react-router"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeacherHome } from "#web/screens/classroom/teacher-homes/show.tsx"

export const Route = createFileRoute("/teachers/")({
  loader: ({ location }) => loadScreen<TeacherHomeModel>(pathOf(location)),
  component: () => <TeacherHome {...Route.useLoaderData()} />,
})
