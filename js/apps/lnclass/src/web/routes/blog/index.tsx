import { createFileRoute } from "@tanstack/react-router"
import type { ArticlesModel } from "#contracts/communication/articles.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Articles } from "#web/screens/communication/articles/index.tsx"

export const Route = createFileRoute("/blog/")({
  loader: ({ location }) => loadScreen<ArticlesModel>(pathOf(location)),
  component: () => <Articles model={Route.useLoaderData()} />,
})
