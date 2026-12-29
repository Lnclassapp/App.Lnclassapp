import type { Plugin } from "vite"

/** L'écran d'une route, mis à part, ne lit que ses données : sans cela, la table des routes exporte ses 250 routes. */
const readData = (code: string) =>
  code.includes("Route.useLoaderData()")
    ? `import { useLoaderData as routeData } from "@tanstack/react-router";${code.replaceAll("Route.useLoaderData()", "routeData({ strict: false })")}`
    : code

/**
 * La table des routes part avec chaque page. Le routeur retrouve seul l'identifiant (le chemin), le nom des enfants
 * et l'argument de `createFileRoute` : 4 Ko de moins sur le téléphone.
 */
export const trimRoutes = (): Plugin => ({
  name: "lnclass:trim-routes",
  apply: "build",
  enforce: "post",
  applyToEnvironment: ({ name }) => name === "client",
  transform: {
    filter: { id: /\/src\/web\/(routeTree\.gen|routes\/.*)\.tsx?/ },
    handler: (code) => ({
      code: readData(code)
        .replace(/\bid: (['"][^'"]*['"]),(\s*path: \1,)/g, "$2")
        .replace(/\bcreateFileRoute\((['"])[^'"]*\1\)/g, "createFileRoute()")
        .replace(/(rootRouteChildren\s*=\s*)\{([^}]*)\}/, (_, start, body: string) => `${start}[${body.replace(/\w+:\s*/g, "")}]`),
      map: null,
    }),
  },
})
