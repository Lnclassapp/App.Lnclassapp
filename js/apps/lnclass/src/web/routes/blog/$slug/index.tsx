import { createFileRoute } from "@tanstack/react-router"
import type { ArticleGoneModel, ArticleModel } from "#contracts/communication/articles.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ArticleScreen } from "#web/screens/communication/articles/show.tsx"

export const Route = createFileRoute("/blog/$slug/")({
  loader: ({ location }) => loadScreen<ArticleModel | ArticleGoneModel>(pathOf(location), { keepRefusals: true }),
  component: () => <ArticleScreen model={Route.useLoaderData()} />,
})
