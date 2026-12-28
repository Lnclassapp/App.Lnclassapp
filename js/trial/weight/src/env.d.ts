/** Les routes de l'étape construite (voir vite.config.ts). */
declare module "@route-tree" {
  export const routeTree: import("@tanstack/react-router").AnyRoute
}
/** Ce que l'étape ajoute autour des écrans ; rien aux deux premières. */
declare module "@common" {
  export const common: import("./common.tsx").Common
}
declare module "@texts" {
  export * from "./texts/pupil.ts"
}
declare module "@push" {
  export * from "./push/push-card.tsx"
}
