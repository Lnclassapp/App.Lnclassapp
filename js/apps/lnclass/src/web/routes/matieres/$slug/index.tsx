import { createFileRoute } from "@tanstack/react-router"
import type { MaterialPageModel } from "#contracts/catalog/material-pages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { MaterialShow } from "#web/screens/catalog/material-pages/show.tsx"

export const Route = createFileRoute("/matieres/$slug/")({
  // Sans elles, changer de niveau (?niveau=) ne relit pas la page : l'adresse reste la même route.
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadScreen<MaterialPageModel>(pathOf(location)),
  component: () => <MaterialShow model={Route.useLoaderData()} />,
})
