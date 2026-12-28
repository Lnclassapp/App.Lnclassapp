// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: {
      "dtos/identity/teacher_registration_input": {
        last_name: "Nom",
        first_name: "Prénom(s)",
        gender: "Genre",
        contact: "Numéro de téléphone",
        pin: "Code secret",
        drena_public_id: "DRENA",
        school_public_id: "Établissement",
        material_slug: "Matière enseignée",
      },
    },
    errors: {
      models: {
        "dtos/identity/teacher_registration_input": {
          attributes: {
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
            contact: {
              blank: "Saisissez votre numéro de téléphone.",
              invalid: "Saisissez un numéro ivoirien à 10 chiffres, par exemple 05 01 02 03 04.",
              taken: "Ce numéro est déjà utilisé.",
            },
            pin: { blank: "Choisissez un code secret à 4 chiffres.", invalid: "Le code secret compte 4 chiffres." },
            drena_public_id: {
              blank: "Cet établissement n'accepte pas d'inscription. Choisissez-en un autre.",
              inclusion: "Cet établissement n'accepte pas d'inscription. Choisissez-en un autre.",
            },
            school_public_id: {
              blank: "Choisissez votre établissement.",
              inclusion: "Cet établissement n'accepte pas d'inscription. Choisissez-en un autre.",
            },
            material_slug: {
              blank: "Choisissez la matière que vous enseignez.",
              inclusion: "Cette matière n'existe pas. Choisissez-en une autre.",
            },
          },
        },
      },
    },
  },
  identity: {
    teacher_registrations: {
      "new": {
        page_title: "Inscription enseignant",
        welcome: "Bienvenue sur Lnclass",
        welcome_hint: "Assignez un exercice, voyez ce que vos élèves ont compris.",
        title: "Créer votre compte enseignant",
        have_account: "Déjà un compte ?",
        sign_in: "Se connecter",
        step_counter: "Étape %{n} sur 3",
        step_announce: "Étape %{n} sur 3 : %{title}",
        back: "Retour",
        rate_limited_title: "Trop de tentatives",
        invite_invalid: "Ce lien n'est plus valable. Choisissez votre établissement.",
      },
      school_preview: { label: "Votre établissement", drena: "DRENA : %{drena}", other_school: "Ce n'est pas votre établissement ?" },
      form: {
        contact_step: "Votre numéro",
        contact_step_hint: "Pour vous connecter, sans mot de passe à retenir.",
        contact_placeholder: "0701020304",
        contact_hint: "10 chiffres, par ex. 0701020304.",
        continue: "Continuer",
        sponsor: "%{name} vous invite sur Lnclass. Vous choisirez votre établissement.",
        security: "Choisissez votre code secret",
        security_hint: "4 chiffres faciles à retenir. Vous le taperez à chaque connexion.",
        number_label: "Votre numéro",
        not_my_number: "Ce n'est pas mon numéro",
        you: "Votre profil",
        you_hint: "Votre établissement, votre matière et votre nom.",
        material_prompt: "Choisissez votre matière",
        material_hint: "Vous pourrez ajouter d'autres matières dans Mon compte.",
        last_name_placeholder: "Ex. : KOUASSI",
        first_name_placeholder: "Ex. : Aya Marie",
        genders: { male: "M.", female: "Mme" },
        submit: "Créer mon compte",
        submitting: "Création…",
        terms_html: "En créant votre compte, vous acceptez les %{terms} et la %{privacy}.",
        terms_link: "conditions d'utilisation",
        privacy_link: "protection des données",
      },
      create: { welcome: "Bienvenue ! Sélectionnez vos classes pour commencer." },
    },
  },
  school: {
    drena_schools: {
      index: {
        label: "Établissement",
        prompt: "Choisissez votre établissement",
        choose_drena_first: "Choisissez d'abord votre DRENA.",
        none: "Aucun établissement actif dans cette DRENA. Vérifiez la DRENA choisie.",
      },
    },
  },
}
