// Remplit le site de test avec les vraies leçons du dépôt et des données d'essai (fill-site.ts), pendant que le site tourne :
// node deploy/prepare/load-lessons.ts [dossier], depuis apps/lnclass. Coupé, il reprend : une leçon inchangée est sautée.
// Une panne s'écrit au journal. Le code de sortie 1 ne sert qu'à faire réessayer Docker ; le site n'attend pas ce programme.
import { closeDatabase, configureDatabase } from "@lnclass/db"
import { config, configure } from "#server/config.ts"
import { fillSite } from "./fill-site.ts"

configure({ ...config(), logLevel: "warn" })

const root = process.argv[2]
configureDatabase(config().database.url, { max: 2, onLost: () => {} })
try {
  if ((await fillSite(root === undefined ? {} : { root })) > 0) process.exitCode = 1
} catch (error) {
  console.error(`LECONS ECHEC : ${error instanceof Error ? error.message : "erreur inconnue"}`)
  process.exitCode = 1
} finally {
  await closeDatabase()
}
