// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    homes: {
      show: {
        search: { title: "Chercher", accounts: "Un compte", schools: "Un établissement", courses: "Une fiche de cours" },
        inbox: {
          title: "À traiter",
          title_count: "À traiter · %{count}",
          title_count_capped: "À traiter · %{count} et plus",
          more: "Voir plus (%{count})",
          more_capped: "Voir plus (%{count} et plus)",
          age_today: "reçu aujourd'hui",
          age: { one: "en attente depuis %{count} jour", other: "en attente depuis %{count} jours" },
          empty: "Rien à traiter",
          empty_hint: "Aucun signalement, aucun enseignant ni aucune suppression en attente.",
          cockpit: "Voir le Cockpit",
          unknown_account: "Compte inconnu",
          kinds: {
            study_room_report: { title: "Signalement d'un message de la Salle de révision", action: "Traiter" },
            pending_teacher: { title: "Enseignant sans code en attente", action: "Valider" },
            deletion_request: { title: "Demande de suppression de compte", action: "Ouvrir" },
          },
        },
        pulse: {
          title: "Le pouls de la semaine",
          label: "Élèves apprenants · semaine en cours (%{days})",
          days: "%{first}–%{last}",
          day: "%{first}",
          same_day: "au même jour que S-1",
          no_comparison: "pas de données en S-1",
          change: "%{sign}%{value}%{nbsp}%",
          open: "Voir le Cockpit →",
        },
        figures: {
          title: "Les chiffres du jour",
          signups: "Inscrits aujourd'hui",
          teachers: "Enseignants actifs (sem.)",
          at_risk: "Établissements à risque",
        },
        create: { title: "Créer", new_course: "Nouvelle fiche de cours", import: "Importer", announcement: "Nouvelle annonce" },
        more: { title: "Plus d'outils", revision_campaigns: "Fiches invitées", blog: "Blog", invite: "Inviter un membre" },
      },
    },
  },
}
