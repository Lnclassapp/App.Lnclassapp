import { createFileRoute } from "@tanstack/react-router"
import type { SecondFactorEnrollmentModel } from "#contracts/identity/second-factor-enrollments.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewSecondFactorEnrollment } from "#web/screens/identity/second-factor-enrollments/new.tsx"

export const Route = createFileRoute("/identity/second-factor/enrollment/new/")({
  loader: ({ location }) => loadScreen<SecondFactorEnrollmentModel>(pathOf(location)),
  // Le secret ne reste pas dans la mémoire du routeur une fois l'écran quitté.
  gcTime: 0,
  component: () => <NewSecondFactorEnrollment {...Route.useLoaderData()} />,
})
