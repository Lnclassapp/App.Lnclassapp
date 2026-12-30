// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: { "dtos/communication/illustration_input": { name: "Nom", file: "Dessin" } },
    errors: {
      models: {
        "dtos/communication/illustration_input": {
          attributes: {
            name: { blank: "Saisissez un nom.", too_long: "Le nom compte %{count} caractères au plus." },
            file: {
              blank: "Choisissez un dessin SVG.",
              too_heavy: "Ce fichier est trop lourd (%{count} Ko au plus).",
              unsafe: "Ce dessin n'est pas accepté : il contient autre chose que des formes.",
              not_svg: "Ce fichier n'est pas un dessin SVG.",
              empty: "Ce dessin est vide.",
              library_full: "La bibliothèque compte déjà %{count} illustrations : retirez-en une avant d'en ajouter.",
            },
          },
        },
      },
    },
  },
  teams: {
    announcement_illustrations: {
      formats: { day: "%-d %b", first_day: "1ᵉʳ %b" },
      index: {
        page_title: "Illustrations d'annonce",
        title: "Illustrations d'annonce",
        subtitle: "Les auteurs les choisissent pour leurs annonces.",
        back: "Référentiel",
        add_title: "Ajouter une illustration",
        name_hint: "30 caractères au plus. Les auteurs le lisent dans le choix.",
        file_hint: "SVG d'une seule couleur, 50 Ko au plus. Il prend la couleur du thème de l'annonce.",
        submit: "Ajouter",
        submitting: "Envoi…",
        team_title: "Ajoutées par l'équipe",
        empty: "Aucune illustration ajoutée pour l'instant.",
        base_title: "Fournies par Lnclass",
      },
      illustration: {
        added_on: "Ajoutée le %{date}",
        retired: "Retirée",
        actions: "Actions pour « %{name} »",
        rename: "Renommer",
        retire: "Retirer",
        retire_title: "Retirer cette illustration ?",
        retire_body: "Elle ne sera plus proposée. Les annonces qui l'utilisent la gardent jusqu'à leur fin.",
        cancel: "Annuler",
        confirm: "Retirer",
      },
      edit: {
        page_title: "Renommer l'illustration",
        title: "Renommer l'illustration",
        back: "Illustrations d'annonce",
        submit: "Renommer",
        cancel: "Annuler",
      },
      create: { added: "Illustration ajoutée." },
      update: { renamed: "Illustration renommée." },
    },
    announcement_illustration_retirements: { create: { retired: "Illustration retirée." } },
  },
}
