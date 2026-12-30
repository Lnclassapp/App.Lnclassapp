// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: { "dtos/school/school_join_input": { drena_public_id: "DRENA", school_public_id: "Établissement" } },
    errors: {
      models: {
        "dtos/school/school_join_input": {
          attributes: {
            drena_public_id: { blank: "Cet établissement ne peut pas être rejoint." },
            school_public_id: { blank: "Choisissez votre établissement.", inclusion: "Cet établissement ne peut pas être rejoint." },
          },
        },
      },
    },
  },
  identity: { pending_school_joins: { create: { welcome: "Bienvenue à %{school}." } } },
}
