import { notFound } from "@tanstack/react-router"
import type { ReactNode } from "react"

/** Le guide de style n'existe qu'en développement (`draw(:design) unless production`). */
export function devOnly(): void {
  if (!import.meta.env.DEV) throw notFound()
}

/** `design_section`. */
export const Section = ({ id, title, api, children }: { id: string; title: string; api?: string; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 border-t border-line py-10">
    <h2 id={`${id}-title`} className="font-display text-2xl font-medium tracking-tight">
      {title}
    </h2>
    {api && (
      <p className="mt-2 max-w-2xl text-mute">
        <code className="rounded-sm bg-mist px-1.5 py-0.5 font-mono text-sm wrap-anywhere text-ink">{api}</code>
      </p>
    )}
    <div className="mt-6 space-y-8">{children}</div>
  </section>
)

/** `design_example`. */
export const Example = ({ name, label, children }: { name: string; label: string; children: ReactNode }) => (
  <div data-example={name}>
    <p className="mb-3 text-xs font-medium tracking-widest text-mute uppercase">{label}</p>
    {children}
  </div>
)
