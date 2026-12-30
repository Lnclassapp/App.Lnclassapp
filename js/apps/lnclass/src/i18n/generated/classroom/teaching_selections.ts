// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  classroom: {
    teaching_selections: {
      index: {
        page_title: "Mes classes",
        title: "Quelles classes enseignez-vous ?",
        at_school: "Au %{school}",
        hint: "Vous pourrez en ajouter plus tard.",
        empty_title: "Aucune classe ouverte cette année",
        empty_description:
          "Les classes de votre établissement ne sont pas encore créées pour cette année scolaire. Revenez un peu plus tard.",
        finish: "Terminer",
        back_home: "Accueil",
      },
    },
    teachings: {
      counter: { count: { zero: "Aucune classe cochée", one: "%{count} classe cochée", other: "%{count} classes cochées" } },
      create: { declared: "%{name} fait partie de vos classes." },
      destroy: { withdrawn: "%{name} ne fait plus partie de vos classes." },
    },
    teacher_onboardings: {
      create: {
        completed: "Vos classes sont enregistrées. Bienvenue dans votre espace !",
        no_classroom: "Sélectionnez au moins une classe.",
      },
    },
  },
}
