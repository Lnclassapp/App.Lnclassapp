import { createFileRoute } from "@tanstack/react-router"
import type { EditArticleModel } from "#contracts/teams/articles.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditArticle } from "#web/screens/teams/articles/edit.tsx"

export const Route = createFileRoute("/teams/blog/$public_id/edit/")({
  loader: ({ location }) => loadScreen<EditArticleModel>(pathOf(location)),
  component: () => <EditArticle model={Route.useLoaderData()} />,
})
