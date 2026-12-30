import { createFileRoute } from "@tanstack/react-router"
import type { StudentRegistrationModel } from "#contracts/classroom/student-registrations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewStudentRegistration } from "#web/screens/classroom/student-registrations/new.tsx"

export const Route = createFileRoute("/student-signup/")({
  loader: ({ location }) => loadScreen<StudentRegistrationModel>(pathOf(location)),
  component: () => <NewStudentRegistration model={Route.useLoaderData()} />,
})
