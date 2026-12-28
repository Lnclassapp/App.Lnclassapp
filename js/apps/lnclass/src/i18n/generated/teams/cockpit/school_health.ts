// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    cockpit: {
      school_healths: {
        show: {
          page_title: "Établissements",
          title: "Établissements",
          filter_label: "Filtre",
          filter_all: "Tous",
          filter_down: "En baisse",
          by_school: "Par établissement, trié par risque",
          caption: "Santé des établissements, triés par risque",
          status: { growing: "En croissance", stable: "Stable", at_risk: "À risque" },
          status_note: {
            growing: "élèves apprenants +10 % ou plus sur 4 semaines",
            stable: "entre −20 % et +10 %",
            at_risk: "−20 % ou plus sur 4 semaines, ou aucun devoir depuis 14 jours",
          },
          columns: {
            school: "Établissement",
            drena: "DRENA",
            learners: "Élèves apprenants",
            trend: "4 semaines",
            teachers: "Enseignants actifs",
            classes: "Classes actives",
            next_step: "Prochain geste",
          },
          series_label: "Élèves apprenants : %{from} il y a 4 semaines, %{to} cette semaine",
          next_step: { call_director: "Appeler la direction", ask_testimonial: "Demander un témoignage", view_file: "Voir la fiche" },
          more: "Voir plus (%{count})",
          capped: "Les %{count} premiers établissements sur %{total}. Le filtre « En baisse » réduit la liste.",
          note: "« Enseignants actifs » = devoir donné, suivi consulté ou relance dans la semaine, sur les enseignants rattachés. Un enseignant de deux établissements compte dans chacun. Le suivi et la relance sont mesurés depuis le 9 déc. 2026.",
          decision:
            "Décision permise : la tournée terrain de la semaine et la relance des directions. « Prochain geste » ouvre la fiche CRM de l'établissement.",
        },
      },
    },
  },
}
