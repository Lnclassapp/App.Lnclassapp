// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  school_admin: {
    classroom_archivals: {
      archive: { done: "Classe « %{name} » archivée.", undo: "Annuler" },
      restore: { done: "Classe « %{name} » restaurée." },
      errors: { already_archived: "Cette classe est déjà archivée.", not_archived: "Cette classe n'est pas archivée." },
    },
    level_archivals: {
      create: { done: { one: "%{count} classe de %{name} archivée.", other: "%{count} classes de %{name} archivées." } },
      errors: { nothing_to_archive: "Ce niveau n'a aucune classe active à archiver." },
    },
    levels: { show: { empty: "Aucune classe à afficher pour ce niveau." }, classroom_card: { archived: "Archivée" } },
  },
}
