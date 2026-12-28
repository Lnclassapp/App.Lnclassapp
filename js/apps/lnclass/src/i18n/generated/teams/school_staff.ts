// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    schools: {
      archived_staff: {
        title: "Directions retirées",
        line: { male: "Retiré le %{date} par %{author}", female: "Retirée le %{date} par %{author}" },
        due: { male: "Supprimé le %{date}", female: "Supprimée le %{date}" },
        restore: "Restaurer",
        restore_label: "Restaurer %{name}",
      },
    },
    school_staff_restorations: {
      create: {
        done: "%{name} est de nouveau dans la direction.",
        cap_reached: "Les 3 places de direction par le code sont prises : retirez d'abord un compte.",
        head_taken: "Cet établissement a déjà un chef d'établissement actif. Changez d'abord une fonction.",
      },
    },
    school_staff_positions: {
      edit: {
        title: "Fonction de %{name}",
        legend: "Fonction",
        cancel: "Annuler",
        submit: "Enregistrer",
        submitting: "Enregistrement…",
        back: "Retour à l'établissement",
      },
      update: { done: "La fonction de %{name} est enregistrée." },
    },
  },
  activemodel: {
    attributes: { "dtos/school/staff_position_input": { position: "Fonction" } },
    errors: {
      models: {
        "dtos/school/staff_position_input": {
          attributes: {
            position: { blank: "Choisissez une fonction.", head_taken: "Cet établissement a déjà un chef d'établissement actif." },
          },
        },
      },
    },
  },
}
