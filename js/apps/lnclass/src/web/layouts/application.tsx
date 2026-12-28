import type { ReactNode } from "react"
import { Title } from "./title.tsx"

/** `layouts/application` : une page sans le cadre des espaces connectés (pages publiques, connexion, inscription). */
export const Application = ({ title, children }: { title: string | null; children: ReactNode }) => (
  <>
    <Title>{title}</Title>
    {children}
  </>
)

/** `layouts/print` : une page A4 à imprimer, sans navigation ; jamais indexée. */
export const Print = ({ title, children }: { title: string | null; children: ReactNode }) => (
  <>
    <Title>{title}</Title>
    <meta name="robots" content="noindex" />
    <div className="print-sheet min-h-dvh bg-white p-4 text-ink print:min-h-0 print:p-0">{children}</div>
  </>
)
