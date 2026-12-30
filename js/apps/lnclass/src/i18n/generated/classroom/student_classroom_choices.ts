// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    errors: {
      models: {
        "dtos/classroom/student_registration_input": {
          attributes: {
            base: {
              removed_from_classroom: "Tu ne peux pas rejoindre cette classe. Demande son lien à ton enseignant.",
              same_classroom: "Tu es déjà dans cette classe.",
              no_active_classroom: "Tu n'as pas de classe à quitter. Choisis ta classe.",
              change_conflict: "Ton changement n'a pas pu se faire. Réessaie.",
            },
            join_code: { unknown: "Ce code ne correspond à aucune classe. Vérifie-le avec ton enseignant." },
          },
        },
      },
    },
  },
  classroom: {
    student_registrations: { class_picker: { current: "Ta classe" } },
    student_classroom_choices: {
      "new": {
        page_title: "Choisis ta classe",
        title: "Choisis ta classe",
        link_invalid: "Ce lien n'est plus valable. Choisis ta classe.",
        submit: "Rejoindre cette classe",
      },
      create: { welcome: "Bienvenue dans ta classe !" },
    },
  },
}
