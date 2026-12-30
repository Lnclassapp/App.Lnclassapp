// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    errors: {
      models: {
        "dtos/identity/deletion_request_input": {
          attributes: { base: { already_pending: "Une demande de suppression est déjà en attente pour ce compte." } },
        },
      },
    },
  },
  teams: {
    deletion_requests: {
      due: { before: "À traiter avant le %{date}", late: "En retard · à traiter avant le %{date}" },
      account_block: {
        record: "Enregistrer une demande de suppression",
        received: "Demande reçue le %{date}",
        cancel: "Annuler la demande",
      },
      show: { page_title: "Demande de suppression de %{name}" },
      "new": { title: "Demande de suppression de %{name}", requested_on: "Date de réception", cancel: "Annuler", submit: "Enregistrer" },
      create: { done: "Demande de suppression de %{name} enregistrée.", notice: "Demande de suppression enregistrée." },
      destroy: { done: "Demande de suppression de %{name} annulée.", notice: "Demande de suppression annulée." },
      index: {
        page_title: "Demandes de suppression",
        title: "Demandes de suppression",
        back: "Accueil",
        received: "Reçue le %{date}",
        empty_title: "Aucune demande en attente",
        empty_description: "Une demande enregistrée depuis la fiche d'un compte apparaîtra ici jusqu'à son traitement.",
      },
    },
  },
}
