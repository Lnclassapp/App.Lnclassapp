// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  time: { formats: { hour_minute: "%H h %M" } },
  errors: {
    codes: {
      forbidden: "Accès interdit.",
      not_found: "Page introuvable.",
      invalid: "Vérifiez les informations saisies.",
      conflict: "Cette opération n'a pas pu aboutir. Réessayez.",
      locked: "Trop de tentatives. Réessayez plus tard.",
      expired: "Ce code a expiré. Demandez-en un nouveau.",
      unavailable: "Service momentanément indisponible. Réessayez dans un instant.",
      rate_limited: "Trop de tentatives en une minute. Patientez un instant, puis réessayez.",
      other_school: "Cette classe n'est pas dans l'établissement où vous êtes. Changez d'établissement depuis votre compte.",
    },
    session_expired: "Votre connexion a expiré. Connectez-vous de nouveau.",
    locked: {
      until: "Trop de tentatives. Réessayez à %{time}.",
      until_recovery: "Trop de tentatives. Demandez un code de récupération à votre enseignant ou à l'équipe.",
    },
  },
  activemodel: {
    attributes: {
      "dtos/identity/credentials_input": { contact: "Numéro de téléphone", pin: "Code secret" },
      "dtos/identity/second_factor_code_input": { code: "Code de vérification" },
      "dtos/identity/pin_reset_input": {
        contact: "Numéro de téléphone",
        code: "Code de récupération",
        pin: "Nouveau code secret",
        pin_confirmation: "Confirmation du code secret",
      },
      "dtos/identity/person_name_input": { last_name: "Nom", first_name: "Prénom(s)" },
    },
    errors: {
      messages: { write_failed: "L'enregistrement n'a pas abouti. Réessayez." },
      models: {
        "dtos/identity/credentials_input": {
          attributes: {
            base: { invalid_credentials: "Numéro ou code secret incorrect." },
            pin: { invalid: "Le code secret compte 4 chiffres." },
          },
        },
        "dtos/identity/second_factor_code_input": { attributes: { code: { invalid: "Code incorrect." } } },
        "dtos/identity/pin_reset_input": {
          attributes: {
            base: { invalid_recovery: "Numéro ou code de récupération incorrect." },
            code: { invalid: "Le code de récupération compte 8 chiffres." },
            pin: { invalid: "Le code secret compte 4 chiffres." },
            pin_confirmation: { confirmation: "Les deux codes secrets ne sont pas identiques." },
          },
        },
      },
    },
  },
  content_status: { draft: "Brouillon", published: "Publié", archived: "Archivé" },
  badges: { bronze: "Bronze", silver: "Argent", gold: "Or", diamond: "Diamant", none: "Pas encore" },
  mastery: { acquired: "Acquis", fragile: "Fragile", struggling: "En difficulté" },
  materials: { categories: { literature: "Lettres", science: "Sciences", other: "Autres" } },
  genders: { male: "Masculin", female: "Féminin" },
  school_types: { public: "Public", private: "Privé", mixed: "Mixte" },
  school_statuses: { draft: "Brouillon", active: "Active", inactive: "Inactive" },
  import_kinds: {
    schools: "Établissements",
    course_tree: "Fiches de cours complètes",
    exercises: "Exercices",
    classrooms: "Génération des classes",
    drenas: "DRENA",
    school_codes: "Régénération des codes",
    classroom_links: "Régénération des liens des classes",
  },
  shared: { subjects: { short: { mathematiques: "Maths", "physique-chimie": "PC", "histoire-geographie": "HG", philosophie: "Philo" } } },
}
