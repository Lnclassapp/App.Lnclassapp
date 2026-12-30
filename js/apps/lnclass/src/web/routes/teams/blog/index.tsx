import { createFileRoute } from "@tanstack/react-router"
import type { TeamArticlesModel } from "#contracts/teams/articles.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeamArticles } from "#web/screens/teams/articles/index.tsx"

export const Route = createFileRoute("/teams/blog/")({
  loader: ({ location }) => loadScreen<TeamArticlesModel>(pathOf(location)),
  component: () => <TeamArticles model={Route.useLoaderData()} />,
})
