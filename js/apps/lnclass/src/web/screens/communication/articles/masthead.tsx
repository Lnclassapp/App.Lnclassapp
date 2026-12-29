import type { ReactNode } from "react"
import texts from "#i18n/generated/communication/articles.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"

const t = scope(texts, "communication.articles.masthead")

/** Le cadre d'une page du blog, sans celui des espaces connectés. */
export const BlogPage = ({ children }: { children: ReactNode }) => (
  <main className="flex min-h-dvh flex-col items-center bg-paper px-gutter py-10">
    <div className="w-full max-w-prose">{children}</div>
  </main>
)

/** Le logo, puis le lien de retour. */
export const Masthead = ({ back }: { back?: { label: string; href: string } }) => (
  <>
    <div className="mb-6 text-center">
      <A
        href="/"
        aria-label={t(".logo_home")}
        className="mx-auto flex w-fit min-h-tap items-center rounded-card focus-visible:outline-2 focus-visible:outline-brand"
      >
        <img src={asset(useBrandLogo())} alt="" className="size-14 rounded-card object-cover shadow-card" />
      </A>
    </div>
    {back && <BackLink {...back} />}
  </>
)
