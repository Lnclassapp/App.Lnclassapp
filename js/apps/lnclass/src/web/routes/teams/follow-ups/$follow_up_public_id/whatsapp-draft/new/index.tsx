import { createFileRoute } from "@tanstack/react-router"
import type { NewWhatsappDraftModel } from "#contracts/teams/crm/whatsapp-drafts.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewWhatsappDraft } from "#web/screens/teams/crm/whatsapp-drafts/new.tsx"

export const Route = createFileRoute("/teams/follow-ups/$follow_up_public_id/whatsapp-draft/new/")({
  loader: ({ location }) => loadScreen<NewWhatsappDraftModel>(pathOf(location)),
  component: () => <NewWhatsappDraft {...Route.useLoaderData()} />,
})
