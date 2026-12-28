// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    errors: {
      models: {
        "dtos/identity/number_entry_input": {
          attributes: {
            contact: {
              blank: "Saisissez votre numéro de téléphone.",
              invalid: "Le numéro compte 10 chiffres et commence par 01, 05 ou 07.",
            },
            pin: {
              blank: "Saisissez votre code secret.",
              invalid: "Le code secret compte 4 chiffres.",
              wrong_pin: "Code secret incorrect.",
            },
          },
        },
      },
    },
  },
  identity: {
    sessions: {
      "new": {
        page_title: "Connexion",
        welcome: "Heureux de vous revoir",
        title: "Connexion",
        contact_placeholder: "07 00 00 00 00",
        contact_hint: "10 chiffres, par ex. 0701020304.",
        continue: "Continuer",
        continuing: "Un instant…",
        number_label: "Votre numéro",
        not_my_number: "Ce n'est pas mon numéro",
        no_account_title: "Ce numéro n'a pas encore de compte",
        no_account_lead: "Créez votre compte : vous êtes…",
        new_student: "Élève",
        new_teacher: "Enseignant(e)",
        pin_info_message: "code secret à 4 chiffres",
        pin_info_tip: "Code secret de 4 chiffres, choisi à l'inscription.",
        submit: "Se connecter",
        submitting: "Connexion…",
        forgot_pin: "Code secret oublié ?",
        wrong_app_for: {
          android_student: {
            android_teacher: {
              title: "Utilisez Lnclass Teacher",
              body: "Cette app est réservée aux élèves. Les enseignants ont leur app, Lnclass Teacher.",
              link: "Ouvrir Lnclass Teacher",
            },
            web: {
              title: "Cette app est réservée aux élèves",
              body: "Direction et équipe : continuez sur le site.",
              link: "Ouvrir lnclass.com",
            },
          },
          android_teacher: {
            android_student: {
              title: "Utilisez l'app Lnclass",
              body: "Cette app est réservée aux enseignants. Les élèves ont leur app, Lnclass.",
              link: "Ouvrir Lnclass",
            },
            web: {
              title: "Cette app est réservée aux enseignants",
              body: "Direction et équipe : continuez sur le site.",
              link: "Ouvrir lnclass.com",
            },
          },
        },
      },
      create: { signed_in: "Connexion réussie", expired: "Votre connexion a expiré. Saisissez de nouveau votre numéro." },
      destroy: { signed_out: "Vous êtes déconnecté" },
    },
  },
}
