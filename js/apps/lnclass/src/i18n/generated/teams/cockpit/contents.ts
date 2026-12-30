// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    cockpit: {
      contents: {
        show: {
          page_title: "Contenus",
          title: "Contenus",
          period: "30 derniers jours, du %{from} au %{to}",
          kpis: {
            enough: { label: "Exercices faits au moins 20 fois", note: "exercices publiés, séances terminées ou abandonnées" },
            abandonment: { label: "Abandon moyen", note: "séances abandonnées sur l'ensemble des séances closes" },
            lessons: {
              label: "Fiches de cours sans exercice fait",
              note: "fiches de cours publiées, aucun exercice terminé sur la période",
            },
          },
          points: {
            zero: "%{value} pt vs 30 j précédents",
            one: "%{arrow}%{sign}%{value} pt vs 30 j précédents",
            other: "%{arrow}%{sign}%{value} pts vs 30 j précédents",
          },
          weak: {
            title: "À corriger en premier",
            rule: "Au moins 20 séances sur la période et moins de 30 % de bonnes réponses, ou plus de 30 % d'abandon. Triés par séances perdues.",
            none: "Aucun exercice à corriger sur ces 30 jours.",
            correct: "%{rate} de bonnes réponses sur %{count} séances",
            abandonment: "%{rate} d'abandon sur %{count} séances",
            lost: { one: "1 séance perdue", other: "%{count} séances perdues" },
            badge_correct: "Bonnes réponses : %{rate}",
            badge_abandonment: "Abandon : %{rate}",
            open: "Ouvrir",
            open_label: "Ouvrir « %{title} » pour le corriger",
            more: "Voir plus (%{count})",
            capped: "Les %{count} premiers exercices sur %{total}.",
          },
          coverage: {
            title: "Couverture du programme",
            caption: "Fiches de cours publiées ayant au moins un exercice terminé sur 30 jours, par niveau et par matière",
            level: "Niveau",
            note: "« x / y » : fiches de cours ayant au moins un exercice terminé sur les 30 derniers jours, sur les fiches de cours publiées du niveau et de la matière. « — » : matière absente du niveau.",
            cell: "%{done} / %{published}",
          },
          decision:
            "Décision permise : quoi écrire (trous du programme là où les élèves sont) et quoi corriger (questions qui échouent pour une raison de saisie, exercices trop longs).",
        },
      },
    },
  },
}
