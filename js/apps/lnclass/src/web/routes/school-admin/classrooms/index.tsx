import { createFileRoute } from "@tanstack/react-router"
import type { DirectionClassroomsModel } from "#contracts/school-admin/classrooms.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { withCarousel } from "#web/screens/communication/messages/views.ts"
import { Index } from "#web/screens/school-admin/classrooms/index.tsx"

export const Route = createFileRoute("/school-admin/classrooms/")({
  loader: async ({ location }) => withCarousel(await loadScreen<DirectionClassroomsModel>(pathOf(location))),
  component: () => <Index {...Route.useLoaderData()} />,
})
