// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    cockpit: {
      funnels: {
        show: {
          page_title: "Entonnoirs",
          title: "Entonnoirs",
          question_teachers: "De l'enseignant au premier exercice",
          question_students: "De la visite à la carte activée",
          toggle_label: "Population de l'entonnoir",
          population: { teachers: "Enseignants", students: "Élèves" },
          window_teachers: "Enseignants inscrits du %{from} au %{to} · suivis 14 jours chacun",
          window_students: "Élèves de la période du %{from} au %{to}",
          days: { zero: "0 j", one: "1 j", other: "%{count} j" },
          of_previous: "%{percent} de l'étape précédente",
          median: "médiane %{days}",
          bar_label: "%{step} : %{count}, %{percent} du total",
          note_teachers:
            "Chaque marche : part des enseignants de l'étape précédente, et délai médian depuis l'inscription. Un enseignant n'est compté que s'il a franchi la marche d'avant.",
          note_students: "Chaque marche : part de la première marche mesurée et de la marche précédente. « — » : pas encore mesuré.",
          decision_teachers: "Décision permise : quelle étape du démarrage corriger d'abord et quel canal d'arrivée pousser.",
          decision_students: "Décision permise : à quelle marche les élèves décrochent, donc quoi corriger entre la visite et la carte.",
          steps: {
            teachers: {
              signed_up: "Enseignants inscrits",
              school_joined: "Établissement rejoint",
              classes_chosen: "Classes choisies",
              link_shared: "Lien de classe partagé",
              students_joined: "5 élèves inscrits",
              first_assignment: "1er devoir donné",
              active_class: "Classe active (5 élèves apprenants)",
            },
            students: {
              visits: "Visites",
              signups: "Inscrits",
              first_lesson_read: "Premier cours lu",
              first_exercise_completed: "Premier exercice terminé",
              active_week_2: "Actifs de J8 à J14",
              card_activated: "Carte activée",
            },
          },
          drops: {
            title: "Où ils décrochent le plus",
            none: "Aucune chute : tous les enseignants avancent d'une marche à l'autre.",
            pair: "%{from} → %{to}",
            lost: { zero: "Aucun enseignant perdu", one: "1 enseignant s'arrête là", other: "%{count} enseignants s'arrêtent là" },
          },
          channels: {
            title: "Par canal d'arrivée",
            caption: "Enseignants inscrits et part dont une classe est active, par canal d'arrivée",
            channel: "Canal",
            signups: "Inscrits",
            active: "Classe active",
            names: {
              standard: "Recherche de l'école",
              colleague: "Parrainage d'un collègue",
              link: "Lien d'établissement",
              other: "Autre",
            },
          },
        },
      },
    },
  },
}
