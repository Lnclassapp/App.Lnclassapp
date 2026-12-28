// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  date: { formats: { arrived: "%-d %b" } },
  classroom: {
    classroom_students: {
      teacher_file: {
        contact_and_arrival: "Numéro %{number} · %{arrival}",
        arrived: "Arrivé·e le %{date}",
        done_of: { one: "%{count} fait sur %{assigned}", other: "%{count} faits sur %{assigned}" },
        medal: "%{count} %{level}",
        overdue: { one: "%{count} en retard", other: "%{count} en retard" },
        self_practice: "Fait seul · 30 derniers jours",
      },
      teacher_assignments: {
        title: "Devoirs de %{subject}",
        done_on: "fait le %{date}",
        best_session: "Voir la meilleure session",
        overdue: "En retard",
        not_done: "Pas encore fait",
      },
      show: { title: "%{name} · %{classroom}" },
      identity: { contact: "Numéro", contact_masked: "Numéro masqué pour protéger les élèves", arrived: "Arrivé·e le %{date}" },
      summary: {
        done_of: { one: "%{count} fait sur %{assigned}", other: "%{count} faits sur %{assigned}" },
        late: "%{count} en retard",
        badges_label: "Médailles obtenues dans cette classe",
      },
      assignments: {
        title: "Exercices de la classe",
        empty: { title: "Aucun exercice assigné à la classe.", description: "Les exercices que vous assignez apparaîtront ici." },
        done_on: "Fait le %{date}",
        late_on: "Rendu en retard le %{date}",
        not_done: "Pas encore fait",
        overdue: "En retard",
        sessions: { one: "%{count} session", other: "%{count} sessions" },
        best_session: "Voir la meilleure session",
      },
      self_practice: {
        title: "Fait seul · %{days} derniers jours",
        hint: "Exercices faits sans qu'on les lui ait assignés.",
        truncated: "Les %{shown} plus récents sur %{total}.",
        empty: "Aucun exercice fait seul ces %{days} derniers jours.",
        see_result: "Voir le résultat",
      },
      manage: {
        title: "Gérer",
        issue_code: "Code de récupération",
        issue_code_hint: "Un élève qui a perdu son code secret le réinitialise avec un code de récupération, valable 15 minutes.",
        remove: "Retirer de la classe",
        remove_title: "Retirer %{name} de la classe ?",
        remove_warning:
          "%{name} quittera cette classe. Son compte et son travail sont gardés. Il pourra revenir avec le lien de la classe.",
        cancel: "Annuler",
        remove_confirm: "Retirer",
      },
    },
  },
}
