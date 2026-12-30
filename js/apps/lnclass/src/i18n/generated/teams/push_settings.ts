// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    push_settings: {
      show: { title: "Notifications", subtitle: "Ce qui part vers les élèves et les enseignants, motif par motif." },
      banner: {
        switch_off: "L'envoi est coupé sur cet environnement : rien ne part, même coché.",
        not_configured: "L'envoi n'est pas configuré sur cet environnement : rien ne part.",
        nothing_checked: "Aucune notification ne part tant que rien n'est coché.",
      },
      modes: {
        title: "Réglages",
        subtitle: "Cochée, le motif part ; décochée, rien ne part.",
        automatic: "Automatique",
        automatic_label: "%{motive} : automatique",
        save: "Enregistrer",
        state_on: "Automatique depuis le %{date}, par %{name}",
        state_off: "Décoché : rien ne part.",
        admin_only: "Seul un admin peut changer ce réglage.",
        hints: {
          event: "Part dès l'événement, à toute heure.",
          reminder: "Part entre 6 h et 21 h.",
          teacher: "Part à 10 h, 14 h et 19 h, les jours de cours.",
        },
      },
      motives: {
        quiz_prep: "Interro demain",
        assignment_due: "Devoir à rendre demain",
        assignment_new: "Exercice assigné",
        announcement: "Annonce de l'équipe",
        unfinished: "Exercice commencé",
        result: "Résultat ou médaille",
        inactive: "Élève inactif (3, 7, 14 jours)",
        teacher_assignment: "Enseignant : exercice à donner",
      },
      history: {
        title: "Historique",
        subtitle: "14 derniers jours",
        more: "Voir plus (%{count})",
        empty: { title: "Aucun réglage ni envoi validé ces 14 derniers jours" },
        approval: {
          one: "%{at} · %{name} a validé %{motive} — %{count} élève",
          other: "%{at} · %{name} a validé %{motive} — %{count} élèves",
        },
        setting_on: "%{at} · %{name} a rendu %{motive} automatique",
        setting_off: "%{at} · %{name} a décoché %{motive}",
      },
    },
    push_motive_settings: { update: { saved: "Réglage enregistré.", failed: "Ce réglage n'a pas été enregistré." } },
  },
}
