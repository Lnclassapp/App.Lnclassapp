import { RevisionShortPath } from "@lnclass/domain/catalog/entities/revision-short-path"
import { createFileRoute } from "@tanstack/react-router"
import type { RevisionCampaignModel } from "#contracts/catalog/revision-campaigns.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { RevisionCampaign } from "#web/screens/catalog/revision-campaigns/show.tsx"

/**
 * L'alias de `/r/<adresse>` à la racine. Une adresse réservée ou mal formée ne lui appartient pas : le routeur continue.
 * La fiche se lit sous `/r/` : `/api/shell`, propre à cette application, masquerait une campagne nommée « shell ».
 */
export const Route = createFileRoute("/$short_path/")({
  params: { parse: ({ short_path }) => (RevisionShortPath.ROUTE.test(short_path) ? { short_path } : false) },
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<RevisionCampaignModel>(`/r${pathOf(location)}`),
  component: () => <RevisionCampaign {...Route.useLoaderData()} />,
})
