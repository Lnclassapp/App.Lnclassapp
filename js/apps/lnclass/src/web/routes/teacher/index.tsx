import { createFileRoute } from "@tanstack/react-router"
import type { SignInModel } from "#contracts/identity/sessions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SignIn } from "#web/screens/identity/sessions/new.tsx"

export const Route = createFileRoute("/teacher/")({
  loader: ({ location }) => loadScreen<SignInModel>(pathOf(location)),
  component: () => <SignIn model={Route.useLoaderData()} teacher />,
})
