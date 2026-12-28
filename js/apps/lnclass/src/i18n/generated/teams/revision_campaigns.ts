// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: {
      "dtos/catalog/revision_campaign_input": {
        notion: "Notion",
        short_path: "Adresse courte de la fiche",
        whatsapp_url: "Lien d'invitation WhatsApp",
      },
    },
    errors: {
      models: {
        "dtos/catalog/revision_campaign_input": {
          attributes: {
            notion: { unavailable: "Choisissez une notion publiée d'une fiche de cours publiée." },
            short_path: {
              blank: "Saisissez l'adresse courte.",
              invalid: "Utilisez des lettres sans accent, des chiffres et des tirets (40 caractères au plus).",
              reserved: "Cette adresse est réservée par Lnclass. Choisissez-en une autre.",
              taken: "Cette adresse est déjà prise par une autre campagne.",
              published: "La campagne a été publiée : son adresse ne change plus.",
            },
            whatsapp_url: {
              blank: "Collez le lien d'invitation du groupe WhatsApp.",
              invalid: "Collez un lien d'invitation WhatsApp qui commence par https://chat.whatsapp.com/.",
            },
          },
        },
      },
    },
  },
  teams: {
    revision_campaigns: {
      statuses: { draft: "En préparation", active: "Publiée", closed: "Fermée" },
      short_path_field: {
        label: "Adresse courte de la fiche",
        hint_auto: "Laissez vide pour prendre %{path}, ou saisissez une adresse libre (lettres, chiffres, tirets).",
        hint: "Lettres sans accent, chiffres et tirets. Elle ne change plus après la publication.",
      },
      index: {
        page_title: "Fiches invitées",
        title: "Fiches invitées",
        subtitle: "Une campagne ouvre une notion sans compte, depuis une vidéo, et mène au groupe WhatsApp.",
        "new": "Nouvelle campagne",
        notion_deleted: "Notion supprimée",
        empty_title: "Aucune campagne pour l'instant",
        empty_description: "Préparez une campagne : une notion publiée, son adresse courte et le groupe WhatsApp.",
      },
      "new": {
        page_title: "Nouvelle campagne",
        title: "Nouvelle campagne",
        subtitle: "La campagne reste en préparation jusqu'à sa publication.",
        back: "Fiches invitées",
        notion_prompt: "Choisir une notion",
        notion_none: "Aucune notion publiée pour l'instant.",
        whatsapp_placeholder: "https://chat.whatsapp.com/…",
        whatsapp_hint: "Le lien d'invitation du groupe de révision. Vous pourrez le remplacer quand le groupe sera plein.",
        submit: "Préparer la campagne",
      },
      create: { done: "Campagne préparée. Publiez-la quand la vidéo est prête." },
      edit: {
        back: "Fiches invitées",
        notion_deleted: "Notion supprimée",
        short_address: "Adresse courte de la fiche",
        save_path: "Enregistrer l'adresse",
        path_frozen: "Adresse publiée : elle reste celle de cette campagne, même fermée.",
        copy_link: "Copier le lien de la fiche",
        copied: "Lien de la fiche copié.",
        whatsapp: "Lien d'invitation WhatsApp",
        active_group: "Groupe actif",
        new_invite: "Nouveau lien d'invitation",
        whatsapp_placeholder: "https://chat.whatsapp.com/…",
        replace_hint: "Dès l'enregistrement, la fiche, le corrigé et les liens déjà partagés ouvrent ce groupe.",
        replace: "Remplacer le lien",
        publication: "Publication",
        publication_draft: "En préparation : l'adresse courte affiche une page introuvable.",
        publication_active: "Publiée : la fiche s'ouvre sans compte à son adresse courte.",
        publication_closed: "Fermée : l'adresse courte affiche une page introuvable. Elle reste réservée à cette campagne.",
        publish: "Publier la campagne",
        reopen: "Rouvrir la campagne",
        close: "Fermer la campagne",
      },
      update: { done: "Adresse courte enregistrée." },
      publish: {
        done: "Campagne publiée.",
        unavailable: "La notion ou sa fiche de cours n'est plus publiée : la campagne ne peut pas être publiée.",
      },
      close: { done: "Campagne fermée.", unavailable: "La campagne n'a pas pu être fermée." },
    },
    revision_campaign_destinations: { update: { done: "Lien WhatsApp mis à jour" } },
  },
}
