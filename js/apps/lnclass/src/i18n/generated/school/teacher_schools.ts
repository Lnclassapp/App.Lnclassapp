// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    errors: {
      models: {
        "dtos/school/school_join_input": {
          attributes: {
            base: { already_attached: "Vous êtes déjà dans cet établissement.", schools_limit: "Vous avez atteint 3 établissements." },
          },
        },
      },
    },
  },
  school: {
    teacher_schools: {
      index: {
        page_title: "Mes établissements",
        title: "Mes établissements",
        back: "Mon compte",
        count: "%{count} sur %{max}.",
        full: "Retirez-en un pour en ajouter un autre.",
        current: "En cours",
        archived_note: "Vos classes et devoirs en cours dans l'établissement retiré sont archivés.",
        leave: "Retirer",
        leave_title: "Retirer %{school} ?",
        leave_warning:
          "Vous ne verrez plus cet établissement ni ses classes. Vos devoirs encore actifs dans ses classes seront archivés : les élèves ne les verront plus à faire. Les classes, les élèves et leurs résultats restent. Vous pourrez le rejoindre de nouveau.",
        leave_confirm: "Retirer",
        cancel: "Annuler",
        add_title: "Ajouter un établissement",
        add_description: "Cherchez votre établissement en tapant quelques lettres. Vous y serez rattaché tout de suite.",
        join: "Rejoindre l'établissement",
      },
      create: { joined: "Vous avez rejoint %{school}. Sélectionnez vos classes." },
      destroy: { left: "Vous avez quitté %{school}.", last_school: "Vous ne pouvez pas quitter votre seul établissement." },
    },
  },
}
