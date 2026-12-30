// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    cockpit: {
      activities: {
        shared: {
          hour: "%{hour} h",
          custom_range: "du %{from} au %{to}",
          periods: {
            today: "Aujourd'hui",
            yesterday: "Hier",
            "7d": "7 derniers jours",
            "30d": "30 derniers jours",
            "90d": "90 derniers jours",
          },
          curve_label: {
            dau: "DAU sur %{count} jours, de %{first} à %{last}",
            wau: "WAU de %{first} à %{last}",
            mau: "MAU de %{first} à %{last}",
          },
          retention_populations: { students: "élèves", teachers: "enseignants" },
          retention_label: {
            reached: "Rétention des %{population} inscrits du %{from} au %{to} : %{values}",
            none: "Rétention des %{population} inscrits du %{from} au %{to} : aucun jour atteint pour l'instant",
          },
        },
        show: {
          page_title: "Activité · Cockpit",
          title: "Activité",
          subtitle: "Aujourd'hui, %{day} à %{time} · Chiffres arrêtés au %{rolled}",
          subtitle_no_rollup: "Aujourd'hui, %{day} à %{time} · Pas encore de cumul",
          decision:
            "Décision permise : juger le jour même l'effet d'une action (annonce, tournée, campagne) et comparer deux périodes ; la décision de la semaine reste dans l'onglet Cockpit.",
        },
        filters: {
          period: "Période",
          periods: {
            today: "Aujourd'hui",
            yesterday: "Hier",
            "7d": "7 jours",
            "30d": "30 jours",
            "90d": "90 jours",
            custom: "Plage libre",
          },
          from: "Du",
          to: "Au",
          role: "Rôle",
          roles: { all: "Tous", student: "Élèves", teacher: "Enseignants", school_admin: "Directions" },
          school: "Établissement",
          all_schools: "Tous les établissements",
          apply: "Appliquer",
        },
        today: {
          title: "Aujourd'hui",
          tiles: {
            students: "Élèves actifs",
            teachers: "Enseignants actifs",
            school_admins: "Directions actives",
            signups: "Inscriptions",
            exercises: "Exercices terminés",
          },
          yesterday: "Hier à %{hour} : %{value}",
          last_week: "J-7 à %{hour} : %{value}",
        },
        period: {
          title: "Actifs · %{period}",
          since: "Mesuré depuis le %{date}",
          empty: "Pas encore de données sur cette période",
          tiles: { dau: "DAU moyen", wau: "WAU au %{date}", mau: "MAU au %{date}", ratio: "DAU / MAU" },
          definitions: {
            dau: "actifs par jour, en moyenne",
            wau: "actifs sur 7 jours glissants",
            mau: "actifs sur 30 jours glissants",
            ratio: "part des actifs du mois qui viennent chaque jour",
          },
        },
        curve: {
          legend: { dau: "— DAU", wau: "- - WAU", mau: "··· MAU" },
          live: "en cours",
          details: "Voir les chiffres",
          caption: "Actifs par jour : DAU, WAU et MAU",
          day: "Jour",
          more: "Voir plus (%{count})",
        },
        retention: {
          title: "Rétention à J+n",
          population: { label: "Population", students: "Élèves", teachers: "Enseignants" },
          cohort_from: "Inscrits du",
          cohort_to: "au",
          apply: "Afficher",
          size: { one: "%{size} inscrit du %{from} au %{to}", other: "%{size} inscrits du %{from} au %{to}" },
          empty: "Aucun inscrit sur cette période",
          step: "J%{step}",
          definition: {
            students: "Actif : au moins une lecture ou une réponse ce jour-là.",
            teachers: "Actif : devoir donné, suivi consulté ou relance envoyée ce jour-là.",
          },
        },
      },
    },
  },
}
