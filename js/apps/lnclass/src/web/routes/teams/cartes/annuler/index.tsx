import { createFileRoute } from "@tanstack/react-router"
import type { CardCancellationModel } from "#contracts/teams/billing/card-cancellations.ts"
import { callApi } from "#web/lib/api.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { serverRequest } from "#web/lib/server-request.ts"
import { CardCancellation } from "#web/screens/teams/billing/card-cancellations/show.tsx"

/** Une carte inconnue répond 404 avec la page et son champ : elle s'affiche, au lieu de la page d'erreur. */
async function loadCancellation(path: string): Promise<CardCancellationModel> {
  const { status, body } = await callApi(path)
  if (status !== 404 || typeof body !== "object" || body === null || !("card" in body)) return loadScreen(path)
  const server = serverRequest()
  if (server) server.status = status
  return body as CardCancellationModel
}

export const Route = createFileRoute("/teams/cartes/annuler/")({
  // Sans elles, chercher un autre numéro (?serial=) ne relit pas la page.
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadCancellation(pathOf(location)),
  component: () => <CardCancellation {...Route.useLoaderData()} />,
})
