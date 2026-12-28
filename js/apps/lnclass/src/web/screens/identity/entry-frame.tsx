import type { ReactNode } from "react"
import { AuthHelp, AuthWelcome } from "#web/components/auth.tsx"
import { Application } from "#web/layouts/application.tsx"
import { useForm } from "#web/lib/forms.ts"

export const ENTRY_LINK =
  "inline-flex min-h-tap items-center font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"

/** Le cadre de la connexion et de l'entrée des élèves : l'accueil bleu, « Besoin d'aide ? » et la carte. */
export const EntryFrame = ({ title, welcome, children }: { title: string; welcome: string; children: ReactNode }) => (
  <Application title={title}>
    <div className="grid min-h-dvh grid-cols-1 bg-paper lg:grid-cols-2">
      <AuthWelcome variant="panel" title={welcome} />
      <div className="flex min-w-0 flex-col">
        <AuthHelp />
        <main className="flex flex-1 flex-col items-center px-gutter pt-2 pb-10 lg:justify-center lg:pb-16">
          <div className="w-full max-w-110 space-y-4">
            <AuthWelcome variant="card" title={welcome} />
            {children}
          </div>
        </main>
      </div>
    </div>
  </Application>
)

/** Le numéro tapé, par paires de chiffres. */
export const EntryNumber = ({ id, label, contact }: { id: string; label: string; contact: string | null }) => (
  <div id={id} className="rounded-ln bg-paper px-4 py-3">
    <p className="text-sm text-mute">{label}</p>
    <p className="mt-1 font-mono text-xl font-medium tracking-wider text-ink">{(contact?.match(/\d{2}/g) ?? []).join(" ")}</p>
  </div>
)

/** Pour les gestionnaires de mots de passe : le numéro, sans nom, n'est pas envoyé (le serveur le garde). */
export const HiddenUsername = ({ contact }: { contact: string | null }) => (
  <input type="text" autoComplete="username" value={contact ?? ""} readOnly hidden aria-hidden="true" tabIndex={-1} />
)

/** `data-turbo-submits-with` : le texte du bouton pendant l'envoi. */
export const SubmitText = ({ idle, busy }: { idle: string; busy: string }) => (useForm().pending ? busy : idle)
