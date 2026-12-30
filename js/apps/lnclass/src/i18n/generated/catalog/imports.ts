// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: { "dtos/catalog/import_upload_input": { kind: "Type d'import", files: "Fichiers" } },
    errors: {
      models: {
        "dtos/catalog/import_upload_input": {
          attributes: {
            kind: { already_running: "Un import de ce type est déjà en cours." },
            files: {
              blank: "Choisissez au moins un fichier .json.",
              too_many: "Vous avez choisi %{value} fichiers : %{count} au plus.",
              not_json: "« %{filename} » n'est pas un fichier .json.",
              too_large: "« %{filename} » dépasse %{count} Mo.",
              total_too_large: "Les fichiers font %{value} Mo au total : %{count} Mo au plus.",
            },
          },
        },
      },
    },
  },
}
