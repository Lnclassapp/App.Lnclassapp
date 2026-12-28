import type { ReactNode } from "react"
import links from "#i18n/generated/communication/public_pages.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { Application } from "#web/layouts/application.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { cx } from "#web/lib/cx.ts"

const t = scope(links, "communication.pages.page")
const TOC_FROM = 6

type Section = { title: string; paragraphs?: readonly string[]; items?: readonly string[] }
export type PageText = { page_title: string; title: string; updated_on?: string; sections: Readonly<Record<string, Section>> }

/** Une page lue sans compte : le logo, « Accueil », puis une carte. Aussi celle de /aide pour un visiteur. */
export const EntryPage = ({ title, width, children }: { title: string; width: string; children: ReactNode }) => (
  <main className="flex min-h-dvh flex-col items-center bg-paper px-gutter py-10">
    <div className={cx("w-full", width)}>
      <div className="mb-6 text-center">
        <A
          href="/"
          aria-label={t(".logo_home")}
          className="mx-auto flex w-fit min-h-tap items-center rounded-card focus-visible:outline-2 focus-visible:outline-brand"
        >
          <img src={asset(useBrandLogo())} alt="" className="size-14 rounded-card object-cover shadow-card" />
        </A>
      </div>
      <BackLink label={t(".back")} href="/" />
      <Card title={title} heading="h1" padding="lg">
        {children}
      </Card>
    </div>
  </main>
)

/** Le gabarit des pages publiques : date, sommaire au-delà de cinq sections, puis les sections. */
export function TextPage({ text }: { text: PageText }) {
  const sections = Object.entries(text.sections)
  return (
    <Application title={text.page_title}>
      <EntryPage title={text.title} width="max-w-prose">
        <div className="space-y-6 text-base leading-relaxed">
          {text.updated_on !== undefined && <p className="-mt-2 text-sm text-mute">{t(".updated_on", { date: text.updated_on })}</p>}
          {sections.length >= TOC_FROM && (
            <nav aria-label={t(".toc")}>
              <ol className="list-decimal pl-6">
                {sections.map(([id, { title }]) => (
                  <li key={id}>
                    <A
                      href={`#${id}`}
                      className="inline-flex min-h-tap items-center text-brand-strong underline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
                    >
                      {title}
                    </A>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {sections.map(([id, { title, paragraphs = [], items = [] }]) => (
            <section key={id} aria-labelledby={id} className="space-y-3">
              <h2 id={id} className="font-display text-base leading-tight font-medium">
                {title}
              </h2>
              {paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {items.length > 0 && (
                <ul className="list-disc space-y-1 pl-6">
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </EntryPage>
    </Application>
  )
}
