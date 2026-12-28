import type { FormEvent } from "react"
import { Button, type ButtonVariant } from "#web/components/button.tsx"
import { useVisit } from "#web/lib/navigation-hooks.ts"

const PATH = "/teams/cartes/annuler"

type Props = { id: string; label: string; placeholder: string; submit: string; variant?: ButtonVariant }

/** Chercher une carte par son numéro : un formulaire GET, qui marche aussi sans JavaScript. */
export function CardLookup({ id, label, placeholder, submit, variant }: Props) {
  const visit = useVisit()
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const serial = String(new FormData(event.currentTarget).get("serial") ?? "")
    // La page suivante peut être celle-ci : Rails y rend un champ vide.
    event.currentTarget.reset()
    void visit(`${PATH}?serial=${encodeURIComponent(serial)}`)
  }
  return (
    <form action={PATH} method="get" onSubmit={search} className="flex flex-wrap items-end gap-3">
      <div className="min-w-48 flex-1">
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
          {label}
        </label>
        <input
          type="text"
          name="serial"
          id={id}
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder}
          className="block min-h-tap w-full rounded-ln border border-line-strong bg-white px-4 text-base text-ink focus:outline-none focus:ring-4"
        />
      </div>
      <Button type="submit" variant={variant} icon="magnifying-glass">
        {submit}
      </Button>
    </form>
  )
}
