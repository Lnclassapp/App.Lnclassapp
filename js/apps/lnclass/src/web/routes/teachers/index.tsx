import { createFileRoute } from "@tanstack/react-router"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeacherHome } from "#web/screens/classroom/teacher-homes/show.tsx"
import { withCarousel } from "#web/screens/communication/messages/views.ts"

export const Route = createFileRoute("/teachers/")({
  loader: async ({ location }) => withCarousel(await loadScreen<TeacherHomeModel>(pathOf(location))),
  component: () => <TeacherHome {...Route.useLoaderData()} />,
})
