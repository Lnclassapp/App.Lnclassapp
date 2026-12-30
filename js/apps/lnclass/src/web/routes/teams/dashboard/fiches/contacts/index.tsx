import { createFileRoute } from "@tanstack/react-router"
import type { RevisionContactsModel } from "#contracts/teams/revision-reports.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { RevisionContacts } from "#web/screens/teams/revision-reports/contacts.tsx"

export const Route = createFileRoute("/teams/dashboard/fiches/contacts/")({
  loaderDeps: ({ search }) => search,
  // Des numéros de téléphone : la page ne reste pas en mémoire (« turbo-cache-control: no-cache » de Rails).
  gcTime: 0,
  loader: ({ location }) => loadScreen<RevisionContactsModel>(pathOf(location)),
  component: () => <RevisionContacts {...Route.useLoaderData()} />,
})
