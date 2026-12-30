// Ce qui remplit le site de test, une fois qu'il est ouvert : les vraies leçons, le retrait des fictives, les données d'essai, les
// notifications. Chaque étape se rejoue sans rien doubler. L'une en panne est écrite au journal et n'arrête ni les autres, ni le site.
import { db, sql } from "@lnclass/db"
import { loadLessons } from "#server/commands/load-lessons.ts"
import { config } from "#server/config.ts"
import { keepAssignments, restoreAssignments } from "./keep-assignments.ts"
import { retireSamples } from "./retire-samples.ts"
import { screenDecisions } from "./screen-decisions.ts"
import { addTrialData } from "./trial-data.ts"
import { turnOnNotifications } from "./trial-notifications.ts"

// Deux lignes par leçon sans surprise, près de mille, noieraient le journal du panneau : le bilan les compte déjà. Une leçon republiée,
// elle, est une surprise : sa publication avait échoué au passage précédent.
const EXPECTED = / : (created|ignored|replaced|loaded|unchanged)$/

type Options = { root?: string; say?: (message: string) => void }

/** Rend le nombre d'étapes en panne. Refuse la production, et toute base que la préparation n'a pas créée. */
export async function fillSite({ root, say = (message) => console.log(message) }: Options = {}): Promise<number> {
  await refuseForeignSite()
  let failed = 0
  const step = async (name: string, work: () => Promise<string>): Promise<boolean> => {
    try {
      say(`[essai] ${name} : ${await work()}`)
      return true
    } catch (error) {
      failed += 1
      say(`[essai] ${name} EN PANNE, le site continue : ${reasonOf(error)}`)
      return false
    }
  }

  // Sans cette note, un devoir donné sur une leçon remplacée serait perdu : on ne charge alors rien.
  const kept = await step("devoirs notés", async () => {
    await keepAssignments()
    return "oui"
  })
  if (kept) await step("leçons", () => loadRealLessons(root, say))
  await step("devoirs redonnés sur les leçons remplacées", async () => String(await restoreAssignments()))
  await step("leçons fictives", async () => {
    const { archived, redirected, moved, left } = await retireSamples()
    const done = `${archived.length} archivée(s), ${redirected} devoir(s) et ${moved} séance(s) passé(s) sur une vraie leçon`
    return left.length === 0 ? done : `${done} ; gardée(s) faute de vraie leçon : ${left.join(", ")}`
  })
  await step("données d'essai", async () => {
    const done = await addTrialData()
    if (done === "already done") return "déjà là"
    if (done === "no real lessons") return "remises à plus tard, il manque des leçons de 3e"
    if (done === "no classroom") return "aucune, une des deux classes n'est plus active"
    return `${done.students} élèves, ${done.assignments} devoirs, ${done.copies} copies`
  })
  await step("notifications", async () => ((await turnOnNotifications()) ? "allumées" : "déjà réglées, rien n'a changé"))
  return failed
}

/** Lève quand il manque des leçons : l'étape compte alors comme en panne, et le conteneur réessaie. */
async function loadRealLessons(root: string | undefined, say: (message: string) => void): Promise<string> {
  const { guard, kept } = screenDecisions()
  const { outcome, examined, failed } = await loadLessons({
    ...(root === undefined ? {} : { root }),
    // Le mode de Develop, pas celui de Staging : ce dernier écarte la 3e et ne met jamais une leçon à jour.
    environmentName: "Develop",
    prEnvironment: false,
    guard,
    say: (message) => {
      if (!EXPECTED.test(message)) say(`[contenus] ${message}`)
    },
  })
  for (const slug of kept) say(`[contenus] leçon écrite à l'écran et laissée en place : ${slug} (le dépôt en a une du même nom)`)
  if (outcome !== "loaded") throw new Error("rien n'a été chargé, la raison est écrite plus haut")
  if (examined === 0) throw new Error("aucune leçon trouvée dans le dossier")
  if (failed > 0) throw new Error(`${failed} leçon(s) en échec sur ${examined}, nommée(s) plus haut`)
  return `${examined} à jour`
}

async function refuseForeignSite(): Promise<void> {
  const names = [config().deployment, process.env.RAILWAY_ENVIRONMENT_NAME]
  if (names.some((name) => name?.trim().toLowerCase() === "production")) throw new Error("données fictives refusées en production")
  const { rows } = await sql<{ found: boolean }>`SELECT to_regclass('preparation.done') IS NOT NULL AS found`.execute(db())
  if (!rows[0]?.found) throw new Error("cette base n'a pas été préparée par deploy/prepare/main.ts : rien n'est écrit")
}

/** Une erreur de PostgreSQL peut citer une ligne entière : son code seul est dit. */
function reasonOf(error: unknown): string {
  const code = error instanceof Error && "code" in error ? error.code : undefined
  if (typeof code === "string") return `erreur ${code}`
  return error instanceof Error ? error.message : "erreur inconnue"
}
