// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: { "dtos/identity/profile_photo_input": { photo: "Photo" } },
    errors: {
      models: {
        "dtos/identity/profile_photo_input": {
          attributes: {
            photo: {
              blank: "Aucune photo n'est choisie.",
              unsupported: "La photo est en JPEG, PNG ou WebP.",
              too_large: "La photo pèse %{count} Mo au plus.",
              too_wide: "La photo mesure %{count} pixels de côté au plus.",
            },
          },
        },
      },
    },
  },
  identity: {
    profiles: {
      information: {
        photo: "Photo",
        photo_present: "Votre photo remplace vos initiales.",
        photo_absent: "Aucune photo : vos initiales s'affichent.",
        add_photo: "Ajouter une photo",
        change_photo: "Changer ma photo",
      },
    },
    profile_photos: {
      edit: {
        title: "Ma photo",
        hint: "JPEG, PNG ou WebP. Elle est recadrée en carré et allégée sur votre téléphone avant l'envoi.",
        hint_student: "JPEG, PNG ou WebP. Elle est recadrée en carré et allégée sur ton téléphone avant l'envoi.",
        preview: "Aperçu de votre nouvelle photo",
        preview_student: "Aperçu de ta nouvelle photo",
        unreadable: "Cette image est illisible ou abîmée. Choisissez-en une autre.",
        unreadable_student: "Cette image est illisible ou abîmée. Choisis-en une autre.",
        submit: "Enregistrer",
        cancel: "Annuler",
        remove: "Retirer ma photo",
      },
      update: { changed: "Votre photo est enregistrée.", changed_student: "Ta photo est enregistrée." },
      destroy: {
        removed: "Votre photo est retirée.",
        removed_student: "Ta photo est retirée.",
        nothing_to_remove: "Tu n'as pas de photo à retirer.",
      },
    },
  },
}
