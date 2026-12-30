// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: {
      "dtos/identity/invitation_acceptance_input": {
        last_name: "Nom",
        first_name: "Prénom(s)",
        gender: "Genre",
        pin: "Code secret",
        pin_confirmation: "Confirmation du code secret",
      },
    },
    errors: {
      models: {
        "dtos/identity/invitation_acceptance_input": {
          attributes: {
            base: {
              contact_taken:
                "Ce numéro a déjà un compte Lnclass. Connectez-vous, ou demandez une nouvelle invitation pour un autre numéro.",
              head_taken:
                "Votre établissement a déjà un chef d'établissement sur Lnclass. Demandez à l'équipe Lnclass une nouvelle invitation.",
            },
            last_name: {
              blank: "Saisissez votre nom.",
              too_long: "Le nom compte %{count} caractères au plus.",
              invalid: "Le nom ne contient que des lettres, des espaces, des apostrophes et des tirets.",
            },
            first_name: {
              blank: "Saisissez votre ou vos prénoms.",
              too_long: "Les prénoms comptent %{count} caractères au plus.",
              invalid: "Les prénoms ne contiennent que des lettres, des espaces, des apostrophes et des tirets.",
            },
            gender: { inclusion: "Choisissez votre genre." },
            pin: { blank: "Choisissez un code secret à 4 chiffres.", invalid: "Le code secret compte 4 chiffres." },
            pin_confirmation: { confirmation: "Les deux codes secrets ne sont pas identiques." },
          },
        },
      },
    },
  },
  identity: {
    invitations: {
      show: {
        page_title: "Créer mon compte",
        logo_home: "Lnclass, accueil",
        team: {
          welcome: "Bienvenue dans l'équipe Lnclass",
          welcome_hint: "Vous avez été invité à rejoindre l'équipe. Créez votre accès pour gérer les contenus et suivre la plateforme.",
          title: "Créer votre compte équipe",
          second_factor:
            "À votre première connexion, vous activerez la vérification en deux étapes avec une application d'authentification.",
        },
        school_staff: {
          welcome: "Bienvenue sur Lnclass",
          welcome_hint:
            "Vous avez été invité comme direction de votre établissement. Créez votre accès pour suivre ses enseignants et le travail de ses élèves.",
          title: "Créer votre compte de direction",
          joining: "Vous rejoignez %{school} comme direction.",
        },
        subtitle: "Votre numéro est celui qui a reçu l'invitation.",
        identity: "Identité",
        last_name_placeholder: "Ex. : Kouassi",
        first_name_placeholder: "Ex. : Aya Marie",
        security: "Sécurité",
        pin_hint: "4 chiffres, que vous seul connaissez.",
        submit: "Créer mon compte",
        submitting: "Création…",
        expired_title: "Ce lien d'invitation n'est plus valable",
        expired_description: "Il a expiré, a déjà servi ou a été annulé. Demandez une nouvelle invitation à un administrateur de l'équipe.",
        sign_in: "Se connecter",
      },
      accept: {
        accepted: "Votre compte est créé. Connectez-vous : la vérification en deux étapes vous sera demandée.",
        accepted_school_admin: "Votre compte est créé. Connectez-vous avec votre numéro et votre code secret.",
      },
    },
  },
}
