// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: { "dtos/identity/team_invitation_input": { contact: "Numéro de la personne invitée", team_role: "Rôle dans l'équipe" } },
    errors: {
      models: {
        "dtos/identity/team_invitation_input": {
          attributes: {
            contact: {
              blank: "Saisissez le numéro de la personne invitée.",
              invalid: "Saisissez un numéro ivoirien à 10 chiffres, par exemple 01 02 03 04 05.",
              taken: "Ce numéro a déjà un compte Lnclass.",
              already_invited: "Une invitation attend déjà ce numéro.",
            },
            team_role: { inclusion: "Choisissez le rôle de la personne invitée." },
          },
        },
      },
    },
  },
  teams: {
    invitations: {
      team_roles: { admin: "Administration", content: "Contenu", field: "Terrain" },
      team_role_hints: {
        admin: "Tout l'espace équipe, y compris inviter de nouveaux membres.",
        content: "Fiches de cours, fiches de révision, exercices et référentiel.",
        field: "DRENA, établissements, classes et codes de récupération.",
      },
      "new": {
        title: "Inviter un membre de l'équipe",
        intro:
          "Un lien personnel est créé pour ce numéro. La personne l'ouvre pour créer son compte, puis active la vérification en deux étapes.",
        contact_placeholder: "01 00 00 00 00",
        contact_hint: "10 chiffres. Ce numéro lui servira à se connecter.",
        submit: "Créer l'invitation",
        cancel: "Annuler",
      },
      create: { created: "Invitation créée" },
      created: {
        title: "Invitation créée",
        summary: "Invitation pour le %{contact}, rôle %{team_role}.",
        link: "Lien d'invitation",
        instructions: "Transmettez ce lien à la personne invitée ; il expire dans 72 h.",
        copy: "Copier le lien",
        copy_label: "Copier le lien d'invitation",
        once: "Ce lien ne s'affiche qu'une fois. Copiez-le avant de fermer cette fenêtre.",
        close: "Fermer",
      },
    },
  },
}
