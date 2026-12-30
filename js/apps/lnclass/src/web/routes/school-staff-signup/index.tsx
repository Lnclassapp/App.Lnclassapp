import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewSchoolStaffRegistration } from "#web/screens/identity/school-staff-registrations/new.tsx"

export const Route = createFileRoute("/school-staff-signup/")({
  loader: ({ location }) => loadScreen(pathOf(location)),
  component: NewSchoolStaffRegistration,
})
