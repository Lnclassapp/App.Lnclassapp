import { createFileRoute } from "@tanstack/react-router"
import type { ArchiveContactModel } from "#contracts/teams/crm/contacts.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ArchiveContact } from "#web/screens/teams/crm/contacts/archive.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/contacts/$public_id/archive/")({
  loader: ({ location }) => loadScreen<ArchiveContactModel>(pathOf(location)),
  component: () => <ArchiveContact {...Route.useLoaderData()} />,
})
