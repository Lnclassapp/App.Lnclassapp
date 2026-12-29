import { createFileRoute } from "@tanstack/react-router"
import type { NewContactModel } from "#contracts/teams/crm/contacts.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewContact } from "#web/screens/teams/crm/contacts/new.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/contacts/new/")({
  loader: ({ location }) => loadScreen<NewContactModel>(pathOf(location)),
  component: () => <NewContact {...Route.useLoaderData()} />,
})
