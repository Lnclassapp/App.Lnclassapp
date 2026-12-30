import { SessionDays } from "@lnclass/domain/classroom/entities/session-days"
import { type FormEvent, useState } from "react"
import { useHydrated } from "#web/lib/shell-context.tsx"

const DAY = 86_400_000
const FORMAT = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" })

/**
 * La première date après aujourd'hui qui tombe un jour coché (1 = lundi … 5 = vendredi) ; null sans jour. `today` est la date
 * du serveur, lue en UTC : le fuseau et l'horloge du téléphone ne la déplacent pas.
 */
export function nextSessionAfter(today: string, weekdays: readonly number[]): Date | null {
  for (let step = 1; step <= 7; step++) {
    const date = new Date(Date.parse(`${today}T00:00:00Z`) + step * DAY)
    const weekday = ((date.getUTCDay() + 6) % 7) + 1
    if (SessionDays.WEEKDAYS.includes(weekday) && weekdays.includes(weekday)) return date
  }
  return null
}

/** Le contrôleur `classroom--next-session` : à poser sur le `fieldset` des jours (`onChange`). */
export function useNextSession(today: string, checked: readonly number[] = []) {
  const [weekdays, setWeekdays] = useState(checked)
  const hydrated = useHydrated()
  const next = hydrated && nextSessionAfter(today, weekdays)
  return {
    /** « lundi 26 oct. » ; null : la ligne reste cachée, comme avant l'hydratation. */
    next: next ? FORMAT.format(next) : null,
    /** Un jour coché efface l'erreur ; tout décocher la rétablit. */
    picked: weekdays.length > 0,
    change({ currentTarget }: FormEvent<HTMLFieldSetElement>) {
      const boxes = [...currentTarget.querySelectorAll<HTMLInputElement>("input[type=checkbox]")]
      setWeekdays(boxes.filter((box) => box.checked).map((box) => Number(box.value)))
    },
  }
}
