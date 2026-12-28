// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    imports: {
      kinds: {
        schools: {
          title: "Format du fichier",
          intro_html:
            'Un fichier JSON au format <code class="font-mono text-xs text-ink">lnclass.schools</code>, version 1. La DRENA se cite par son slug : dans l\'enveloppe pour tout le fichier, ou sur une école pour elle seule.',
          keys: {
            name: "Nom de l'établissement. Obligatoire, 150 caractères au plus.",
            sigle: "Sigle. Facultatif, 20 caractères au plus.",
            status: "draft, active ou inactive. active par défaut.",
            type: "public, privée ou mixte. Obligatoire.",
            cycle: "first ou both. Facultatif : un nom qui contient « collège » donne first, sinon both.",
            national_code:
              "Code national à 6 chiffres (résultats du BEPC). Facultatif, unique : sert à l'inscription des enseignants sans code.",
            drena: "Slug de la DRENA de cette école. Facultatif : remplace celle de l'enveloppe.",
          },
          example: "Exemple minimal",
          classrooms:
            "Les classes sont générées selon le type et le cycle de chaque établissement, d'après le plan des classes du référentiel. Aucun établissement existant n'est modifié : un doublon est ignoré et compté.",
          drenas: { one: "Slug de la DRENA (%{count})", other: "Slugs des DRENA (%{count})" },
          no_drenas: "Aucune DRENA pour l'instant : créez-les avant d'importer leurs établissements.",
          no_drenas_link: "Ouvrir les DRENA",
        },
      },
      status: {
        details: {
          classrooms_created: "Classes générées",
          skipped_levels: "Niveaux sautés (non définis au plan, ou sans série liée)",
          skipped_series: "Séries sautées (couple niveau × série non défini au plan)",
        },
      },
    },
  },
}
