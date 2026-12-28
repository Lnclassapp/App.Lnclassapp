// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    cockpit: {
      cockpit: {
        show: { page_title: "Cockpit", title: "Cockpit", decision: "Décision permise : choisir le levier de la semaine suivante." },
        north_star: {
          title: "North Star · élèves apprenants de la semaine",
          empty: "Aucun exercice terminé cette semaine.",
          goal: "objectif %{target} · manque %{missing}",
          goal_reached: "objectif %{target} · atteint",
          goal_pending: "objectif après 4 semaines de mesure",
          growth: "Croissance moyenne sur 8 semaines : %{value} (repère YC : 5 à 7 %/semaine).",
          growth_value: "%{sign}%{value}%{nbsp}%/semaine",
          growth_none: "Croissance moyenne sur 8 semaines : — (pas assez de semaines mesurées).",
        },
        levers: {
          title: "Les 4 leviers",
          activated: { label: "Élèves activés", note: "1er exercice sous 7 jours", share: "%{share}%{nbsp}% des inscrits" },
          retention: { label: "Rétention S+1", note: "inscrits de la semaine d'avant, actifs cette semaine" },
          teachers: { label: "Enseignants actifs", note: "devoir donné, suivi ou relance" },
          classes: { label: "Classes actives", note: "5 élèves apprenants ou plus" },
          percent: "%{value}%{nbsp}%",
          points: "%{arrow}%{sign}%{value} pts",
        },
        moved: {
          title: "Ce qui a bougé",
          see: "Voir",
          up: "%{lever} en hausse de %{value}%{nbsp}% vs S-1",
          down: "%{lever} en baisse de %{value}%{nbsp}% vs S-1",
          up_points: "%{lever} en hausse de %{value} pts vs S-1",
          down_points: "%{lever} en baisse de %{value} pts vs S-1",
        },
        acquisition: {
          title: "Acquisition",
          note: "Inscrits de la semaine, par source",
          empty: "Pas encore de données sur cette semaine",
          more: "Voir plus (%{count})",
        },
        revenue: { title: "Revenu", note: "Bêta : vente fermée.", cards: "Cartes activées" },
      },
    },
  },
}
