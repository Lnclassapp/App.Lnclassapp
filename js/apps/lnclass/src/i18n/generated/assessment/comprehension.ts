// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  assessment: {
    comprehension: {
      categories: { struggling: "En difficulté", fragile: "Fragile", acquired: "Acquis", unreadable: "Pas encore lisible" },
      trends: { progress: "En progrès", decline: "En baisse", stable: "Stable", stagnant: "Stagne", single: "1 session" },
      done_ratio: "%{done}/%{present}",
      badges_label: "Médailles de la classe",
      badge_count: "%{count} %{level}",
      medal_part: "%{count} en %{level}",
      badge_none: "À refaire",
      progress: {
        label: "Élèves qui ont fait l'exercice",
        done: { one: "%{count} / %{total} fait", other: "%{count} / %{total} faits" },
        late: "%{count} en retard",
      },
      student: { done_on: "Fait le %{date}", done_format: "%-d %b", pending: "Pas encore fait", late: "En retard" },
      remind: {
        action: "Relancer sur WhatsApp",
        message: "%{classroom} : pensez au devoir « %{exercise} », à rendre le %{due}. Ouvrez-le ici : %{link}",
        message_no_due: "%{classroom} : pensez au devoir « %{exercise} ». Ouvrez-le ici : %{link}",
      },
      next_step: {
        label: "Prochain geste",
        remind: {
          one: "Relancez l'élève qui ne l'a pas encore fait : les médailles de la classe se liront à partir de %{min} élèves.",
          other:
            "Relancez les %{count} élèves qui ne l'ont pas encore fait : les médailles de la classe se liront à partir de %{min} élèves.",
        },
        look_at_each: "Tous les élèves l'ont fait. La classe est trop petite pour comparer les médailles : regardez chaque élève.",
        revisit_notion: {
          one: "%{count} élève n'a pas encore l'Argent. Reprenez %{target} en classe, puis relancez-le.",
          other: "%{count} élèves n'ont pas encore l'Argent. Reprenez %{target} en classe, puis relancez-les.",
        },
        revisit_questions: "La plupart des élèves en sont au Bronze : reprenez en classe %{target}, puis avancez.",
        target: { question: "la question %{number}", notion: "la notion", questions: "les questions les moins réussies" },
        watch_decline: {
          one: "La classe a atteint l'Argent ou mieux. Un élève est en baisse : consultez sa fiche.",
          other: "La classe a atteint l'Argent ou mieux. %{count} élèves sont en baisse : consultez leurs fiches.",
        },
        move_on: "La classe a atteint l'Argent ou mieux : vous pouvez avancer.",
      },
      empty: { title: "Personne n'a encore fait cet exercice.", description: "La compréhension s'affiche dès le premier exercice rendu." },
      empty_category: "Aucun élève n'a cette médaille.",
    },
  },
}
