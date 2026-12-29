// Le programme que le serveur lance avant l'application : node deploy/prepare/main.ts [--renew], depuis apps/lnclass.
// Premier passage : base prête et accès affichés, une seule fois. Passages suivants : rien ne change, et il réussit.
// --renew : de nouveaux codes pour les mêmes comptes, affichés à leur tour. Les codes ne vont que sur la sortie standard.
import { config, keys } from "#server/config.ts"
import { type Access, accessTable } from "./accesses.ts"
import { prepare } from "./prepare.ts"

const show = (accesses: readonly Access[]): void =>
  console.log(`
ACCÈS DU TEST : recopiez-les maintenant, ils ne s'afficheront plus (--renew en tire de nouveaux).

${accessTable(accesses)}

Comptes de l'équipe : après le code, l'écran demande d'ajouter une application de double facteur. Faites-le tout de suite.
Toutes les personnes sont fictives.
`)

async function main(): Promise<void> {
  // Un argument vide est une option absente : c'est ce que donne une variable non remplie dans compose.yaml.
  const [option, ...others] = process.argv.slice(2).filter(Boolean)
  if ((option !== undefined && option !== "--renew") || others.length > 0) throw new Error("seule option connue : --renew")
  const settings = config()
  // Hors production, l'application prend des clés publiques : les cartes et les images signées seraient à refaire.
  if (settings.environment !== "production") throw new Error("NODE_ENV=production attendu")
  if (process.env.RAILWAY_ENVIRONMENT_NAME?.trim().toLowerCase() === "production")
    throw new Error("données fictives refusées en production")
  keys()

  const renew = option === "--renew"
  const done = await prepare(settings.database.url, { renew })
  if (done.status === "ready") {
    console.log("PREPARATION OK : base déjà prête, rien n'a changé")
    if (!done.isSchemaCurrent) console.warn("ATTENTION : schema.sql a changé depuis la préparation ; cette base garde l'ancien schéma")
    return
  }
  if (done.status === "prepared") {
    const seconds = Math.round(process.uptime() * 10) / 10
    const megabytes = Math.round(process.resourceUsage().maxRSS / 1024)
    console.log(
      `PREPARATION OK : ${done.rows} lignes, ${done.files} fichiers, dates décalées de ${done.days} jours (${seconds} s, ${megabytes} Mo)`,
    )
  }
  show(done.accesses)
}

main().catch((error: unknown) => {
  // Le message seul : le détail d'une erreur de PostgreSQL peut citer une ligne entière.
  console.error(`PREPARATION ECHEC : ${error instanceof Error ? error.message : "erreur inconnue"}`)
  process.exitCode = 1
})
