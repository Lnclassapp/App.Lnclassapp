import type { ReactNode } from "react"
import { Application } from "#web/layouts/application.tsx"
import { PublicFooter } from "./footer.tsx"
import { PublicHead, type PublicHeadProps } from "./head.tsx"
import { PublicHeader } from "./header.tsx"

/** Le cadre commun des pages publiques du catalogue. */
export const PublicPage = ({ children, ...head }: PublicHeadProps & { children: ReactNode }) => (
  <Application title={head.title}>
    <PublicHead {...head} />
    <div className="flex min-h-screen flex-col bg-paper">
      <PublicHeader />
      <main id="public_catalog" className="mx-auto w-full max-w-page flex-1 px-gutter py-8">
        {children}
      </main>
      <PublicFooter />
    </div>
  </Application>
)

export const PublicTitle = ({ children }: { children: ReactNode }) => (
  <h1 className="font-display text-3xl leading-tight font-medium text-balance">{children}</h1>
)
