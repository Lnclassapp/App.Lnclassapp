import type { ReactNode } from "react"
import { A } from "#web/components/a.tsx"
import { Application } from "#web/layouts/application.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { cx } from "#web/lib/cx.ts"

/** Le logo des pages publiques d'un compte, lien vers l'accueil. */
export const HomeLogo = ({ label, size, className }: { label: string; size: "size-14" | "size-16"; className?: string }) => (
  <A
    href="/"
    aria-label={label}
    className={cx("mx-auto flex w-fit min-h-tap items-center rounded-card focus-visible:outline-2 focus-visible:outline-brand", className)}
  >
    <img src={asset(useBrandLogo())} alt="" className={`${size} rounded-card object-cover shadow-card`} />
  </A>
)

type Props = {
  title: string
  logoLabel: string
  welcome: string
  hint: string
  /** Le fond de la colonne d'accueil. */
  tone: "bg-brand-soft" | "bg-school/10"
  children: ReactNode
}

/** Une inscription d'adulte : l'accueil à gauche sur ordinateur, au-dessus au téléphone, et la carte. */
export const WelcomeFrame = ({ title, logoLabel, welcome, hint, tone, children }: Props) => (
  <Application title={title}>
    <main className="grid min-h-dvh bg-paper md:grid-cols-2">
      <section className={`hidden items-center justify-center ${tone} p-10 md:flex`}>
        <div className="max-w-sm text-center">
          <HomeLogo label={logoLabel} size="size-16" className="mb-6" />
          <h1 className="mb-3 font-display text-2xl font-medium text-ink">{welcome}</h1>
          <p className="text-sm leading-relaxed text-mute">{hint}</p>
        </div>
      </section>
      <section className="flex flex-col items-center justify-center px-gutter py-10">
        <div className="mb-8 text-center md:hidden">
          <HomeLogo label={logoLabel} size="size-14" className="mb-3" />
          {/* Le h1 de la colonne gauche est masqué au téléphone : celui-ci le remplace (UDR-0054). */}
          <h1 className="mb-2 font-display text-xl font-medium text-ink">{welcome}</h1>
          <p className="text-sm text-mute">{hint}</p>
        </div>
        <div className="w-full max-w-md">{children}</div>
      </section>
    </main>
  </Application>
)

/** Un groupe de champs, sous son titre en petites capitales. */
export const FormSection = ({ legend, children }: { legend: string; children: ReactNode }) => (
  <fieldset className="space-y-4">
    <legend className="mb-3 text-xs font-medium tracking-wider text-mute uppercase">{legend}</legend>
    {children}
  </fieldset>
)
