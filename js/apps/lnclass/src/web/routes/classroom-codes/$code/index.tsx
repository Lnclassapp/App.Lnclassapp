import { createFileRoute } from "@tanstack/react-router"
import type { ClassroomCodeModel } from "#contracts/classroom/classroom-codes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ClassroomCode } from "#web/screens/classroom/classroom-codes/show.tsx"

export const Route = createFileRoute("/classroom-codes/$code/")({
  loader: ({ location }) => loadScreen<ClassroomCodeModel>(pathOf(location), { keepRefusals: true }),
  component: () => <ClassroomCode {...Route.useLoaderData()} />,
})
