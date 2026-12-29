import { createFileRoute } from "@tanstack/react-router"
import type { TeacherRegistrationModel } from "#contracts/identity/teacher-registrations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewTeacherRegistration } from "#web/screens/identity/teacher-registrations/new.tsx"

export const Route = createFileRoute("/i/$token/")({
  loader: ({ location }) => loadScreen<TeacherRegistrationModel>(pathOf(location), { keepRefusals: true }),
  component: () => <NewTeacherRegistration model={Route.useLoaderData()} />,
})
