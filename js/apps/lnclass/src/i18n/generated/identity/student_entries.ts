// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  identity: {
    student_entries: {
      "new": {
        page_title: "Je suis élève",
        welcome: "Bienvenue sur Lnclass",
        title: "Je suis élève",
        classroom_label: "Tu rejoins",
        contact_placeholder: "07 00 00 00 00",
        contact_hint: "10 chiffres, par ex. 0701020304.",
        pin_hint: "4 chiffres.",
        submit: "Continuer",
        submitting: "Un instant…",
        forgot_pin: "Code secret oublié ?",
        pin_title: "Entre ton code secret",
        number_label: "Ton numéro",
        confirm_title: "Nouveau sur Lnclass",
        confirm_lead: "Ce numéro n'a pas encore de compte :",
        confirm_hint: "Choisis ton code secret : 4 chiffres faciles à retenir. Tu le taperas à chaque connexion.",
        confirm_submit: "Créer mon compte",
        not_my_number: "Ce n'est pas mon numéro",
        pin_pad: { match: "Code secret choisi.", offline: "Pas de connexion. Réessaie." },
      },
      create: {
        expired: "Ton entrée a expiré. Tape de nouveau ton numéro.",
        wrong_app: "Ce compte n'est pas un compte élève : ouvre lnclass.com dans le navigateur pour te connecter.",
      },
    },
  },
  activemodel: {
    attributes: { "dtos/identity/student_entry_input": { contact: "Numéro de téléphone", pin: "Code secret" } },
    errors: {
      models: {
        "dtos/identity/student_entry_input": {
          attributes: {
            contact: { blank: "Tape ton numéro de téléphone.", invalid: "Le numéro compte 10 chiffres et commence par 01, 05 ou 07." },
            pin: { blank: "Tape ton code secret.", invalid: "Le code secret compte 4 chiffres.", wrong_pin: "Code secret incorrect." },
          },
        },
      },
    },
  },
}
