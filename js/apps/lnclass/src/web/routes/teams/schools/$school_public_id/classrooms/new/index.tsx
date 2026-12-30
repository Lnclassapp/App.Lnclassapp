import { createFileRoute } from "@tanstack/react-router"
import type { NewSchoolClassroomModel } from "#contracts/teams/school-classrooms.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewSchoolClassroom } from "#web/screens/teams/school-classrooms/new.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/classrooms/new/")({
  loader: ({ location }) => loadScreen<NewSchoolClassroomModel>(pathOf(location)),
  component: () => <NewSchoolClassroom {...Route.useLoaderData()} />,
})
