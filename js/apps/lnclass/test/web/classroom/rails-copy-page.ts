import { readFileSync } from "node:fs"
import { join } from "node:path"

/** Ce que le test appelle dans study_room_copy_controller.js. */
type RailsScript = { connect(): void; disconnect(): void; changed(): void }

const RAILS = join(import.meta.dirname, "../../../../../../app/javascript")
const source = (path: string): string => readFileSync(join(RAILS, path), "utf8")
const load = (code: string): Promise<Record<string, unknown>> => import(`data:text/javascript,${encodeURIComponent(code)}`)

/** Le vrai script de Rails, sans Stimulus : ses cibles et ses valeurs sont posées à la main. */
const script = `${source("classroom/duration.js")}\nclass Controller {}\n${source("controllers/classroom/study_room_copy_controller.js")}`
const { default: Script } = await load(script.replaceAll(/^import .*$/gm, ""))

/** La page de Rails d'une copie de deux questions, sur le même appareil. */
export function railsCopyPage({ storageKey, revision, answer }: { storageKey: string; revision: number; answer: string }) {
  const form = document.createElement("form")
  for (const [name, value] of [
    ["answers[q1]", answer],
    ["answers[q2]", ""],
  ] as const) {
    const field = document.createElement("textarea")
    Object.assign(field, { name, value })
    form.append(field)
  }
  const element = (): HTMLElement => document.createElement("p")
  const values = {
    remaining: 600,
    revision,
    url: "/copie",
    sessionUrl: "/seance",
    storageKey,
    savedText: "enregistrée",
    savingText: "en cours",
    deviceText: "sur l'appareil",
    rejectedText: "refusée",
    progressTemplate: "%{done}/%{total}",
    hours: "%{count} h",
    minutes: "%{count} min",
    secondsLabel: "%{count} s",
  }
  const status = element()
  const page: RailsScript = Object.assign(new (Script as new () => RailsScript)(), {
    formTarget: form,
    statusTarget: status,
    timerTarget: element(),
    progressTarget: element(),
    questionTargets: [],
    ...Object.fromEntries(Object.entries(values).map(([name, value]) => [`${name}Value`, value])),
  })
  page.connect()
  const field = form.querySelector("textarea") as HTMLTextAreaElement
  return {
    text: () => field.value,
    status: () => status.textContent,
    type: (text: string) => {
      field.value = text
      page.changed()
    },
    close: () => page.disconnect(),
  }
}
