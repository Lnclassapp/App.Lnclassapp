import { createFileRoute, notFound } from "@tanstack/react-router"
import { devOnly } from "#web/components/design.tsx"
import { ROLES } from "#web/lib/shell.ts"
import { DesignShell } from "#web/screens/shared/design/shell.tsx"

export const Route = createFileRoute("/design/shell/$role")({
  beforeLoad: devOnly,
  loader({ params }) {
    const role = ROLES.find((known) => known === params.role)
    if (!role) throw notFound()
    return role
  },
  component: () => <DesignShell role={Route.useLoaderData()} />,
})
