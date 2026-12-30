import logo from "@images/logo/lnclass.jpeg"
import { createFileRoute } from "@tanstack/react-router"
import { type FormEvent, useEffect, useState } from "react"
import { STORAGE_TEXTS } from "../components/banners.tsx"
import { Button } from "../components/button.tsx"
import { PinPad } from "../components/pin-pad.tsx"
import { ApiFailure } from "../lib/api.ts"
import { useObservable } from "../lib/observable.ts"
import { markReady } from "../measures/ready.ts"
import { useRuntime, useSession } from "../store/context.tsx"

export const Route = createFileRoute("/connexion")({
  component: SignInScreen,
  head: () => ({ meta: [{ title: "Connexion · Lnclass essai" }] }),
})

const CONTACT_LENGTH = 10
const digits = (text: string) => text.replace(/\D/g, "").slice(0, CONTACT_LENGTH)
const inPairs = (contact: string) => contact.replace(/(\d{2})(?=\d)/g, "$1 ")

function messageOf(error: unknown): string {
  if (!(error instanceof ApiFailure)) return "Un problème est survenu. Réessaie."
  if (error.kind === "network") return "Pas de réseau. Il en faut pour te connecter."
  if (error.status === 401) return "Numéro ou code secret incorrect."
  if (error.status === 429) return "Trop de tentatives. Attends quelques minutes, puis réessaie."
  return "Le serveur ne répond pas. Réessaie dans un instant."
}

function SignInScreen() {
  const runtime = useRuntime()
  const session = useSession()
  const storage = useObservable(runtime.storage, null)
  const [contact, setContact] = useState("")
  const [step, setStep] = useState<"contact" | "pin">("contact")
  const [pin, setPin] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const expired = session.status === "signed-in" && session.expired

  useEffect(() => {
    if (session.status !== "loading") markReady("login", false)
  }, [session.status])

  function next(event: FormEvent) {
    event.preventDefault()
    if (contact.length !== CONTACT_LENGTH) return setProblem("Écris les 10 chiffres de ton numéro.")
    setProblem(null)
    setStep("pin")
  }

  async function type(value: string) {
    setPin(value)
    if (value.length < 4) return
    setBusy(true)
    setProblem(null)
    try {
      // La garde de __root ouvre l'accueil dès que la session change.
      await runtime.signIn(contact, value)
    } catch (error) {
      setProblem(messageOf(error))
      setPin("")
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex max-w-110 flex-col gap-4 px-gutter pt-4 pb-10 lg:min-h-dvh lg:justify-center">
      <section aria-label="Lnclass" className="flex items-center gap-4 rounded-card bg-brand p-5 text-on-brand shadow-lift">
        <span className="grid shrink-0 place-items-center rounded-card bg-white p-1.5 shadow-lift">
          <img src={logo} alt="" width="48" height="48" className="size-12 rounded-ln object-cover" />
        </span>
        <p className="font-display text-2xl leading-tight font-medium">Bienvenue sur Lnclass</p>
      </section>
      <section className="space-y-5 rounded-card bg-white p-6">
        <h1 className="text-2xl font-medium text-ink">Connexion</h1>
        {expired && !problem && <p className="text-base text-ink">Ta connexion a expiré. Entre ton code : tes copies sont gardées.</p>}
        {storage && <p className="rounded-ln bg-warning-soft px-4 py-3 text-sm font-medium text-ink">{STORAGE_TEXTS[storage]}</p>}
        {problem && (
          <p id="sign-in-problem" role="alert" className="rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
            {problem}
          </p>
        )}
        {step === "contact" ? (
          <form onSubmit={next} noValidate className="space-y-5">
            <label className="block space-y-2">
              <span className="block text-base font-medium text-ink">Ton numéro de téléphone</span>
              <input
                id="contact"
                type="text"
                inputMode="numeric"
                autoComplete="username"
                value={inPairs(contact)}
                onChange={(event) => setContact(digits(event.target.value))}
                className="h-14 w-full rounded-ln border border-line-strong bg-white px-4 text-xl text-ink tabular-nums focus:border-brand focus:ring-4 focus:ring-brand/20 focus:outline-none"
              />
            </label>
            <Button type="submit" size="lg" full>
              Continuer
            </Button>
          </form>
        ) : (
          <>
            <div className="rounded-ln bg-mist px-4 py-2">
              <p className="text-sm text-mute">Ton numéro</p>
              <p className="text-xl font-medium text-ink tabular-nums">{inPairs(contact)}</p>
            </div>
            <p className="text-center text-base text-ink" role="status">
              {busy ? "Connexion…" : "Entre ton code secret à 4 chiffres."}
            </p>
            <PinPad pin={pin} disabled={busy} onChange={(value) => void type(value)} />
            <Button variant="ghost" full disabled={busy} onClick={() => setStep("contact")}>
              Changer de numéro
            </Button>
          </>
        )}
      </section>
    </main>
  )
}
