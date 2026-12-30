import { createFileRoute } from "@tanstack/react-router"
import type { NewArticleModel } from "#contracts/teams/articles.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewArticle } from "#web/screens/teams/articles/new.tsx"

export const Route = createFileRoute("/teams/blog/new/")({
  loader: ({ location }) => loadScreen<NewArticleModel>(pathOf(location)),
  component: NewArticle,
})
