// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: {
      "dtos/catalog/course_input": {
        name: "Nom",
        subtitle: "Sous-titre",
        level_slug: "Niveau",
        series_slug: "Série",
        material_slug: "Matière",
        content: "Contenu",
      },
    },
    errors: {
      models: {
        "dtos/catalog/course_input": {
          attributes: {
            name: {
              blank: "Indiquez le nom de la fiche de cours.",
              too_long: "Le nom compte %{count} caractères au plus.",
              taken: "Une fiche de cours de ce niveau, de cette série et de cette matière porte déjà ce nom.",
            },
            subtitle: { too_long: "Le sous-titre compte %{count} caractères au plus." },
            level_slug: {
              blank: "Choisissez un niveau.",
              inclusion: "Ce niveau n'existe pas.",
              assigned_elsewhere:
                "Cette fiche de cours est assignée à des classes d'un autre niveau ou d'une autre série. Retirez ces assignations avant de le changer.",
            },
            series_slug: { inclusion: "Cette série n'existe pas.", not_allowed: "Cette série n'est pas ouverte à ce niveau." },
            material_slug: { blank: "Choisissez une matière.", inclusion: "Cette matière n'existe pas." },
          },
        },
      },
    },
  },
  teams: {
    courses: {
      form: {
        name_placeholder: "Ex. : Génétique et évolution",
        subtitle_hint: "Facultatif, 150 caractères au plus. Il s'affiche sous le nom, sur la carte de la fiche de cours.",
        level_prompt: "Choisir un niveau",
        no_series: "Aucune série",
        series_hint: "Seules les séries ouvertes à un niveau sont proposées, rangées sous ce niveau.",
        material_prompt: "Choisir une matière",
        content_placeholder: "Présentez la fiche de cours : ce que l'élève va apprendre, les notions à connaître…",
        content_hint: "Texte seul : gras, italique, titres, listes, citations et liens. Les images et les fichiers ne sont pas acceptés.",
      },
      "new": {
        title: "Nouvelle fiche de cours",
        draft_notice: "La fiche de cours est créée en brouillon ; elle se publie ensuite depuis sa page.",
        submit: "Créer la fiche de cours",
        cancel: "Annuler",
      },
      edit: {
        title: "Modifier la fiche de cours",
        status_notice: "Le statut se change depuis la page de la fiche de cours, jamais dans ce formulaire.",
        import_notice:
          "La fiche de révision, les notions et les exercices ne se modifient pas ici : corrigez le fichier importé, puis réimportez-le.",
        import_link: "Réimporter la fiche de cours",
        submit: "Enregistrer",
        cancel: "Annuler",
      },
      create: { created: "Fiche de cours « %{name} » créée (brouillon)." },
      update: { updated: "Fiche de cours « %{name} » modifiée." },
      transition: {
        published: "Fiche de cours « %{name} » publiée : elle est visible des élèves et des enseignants.",
        archived: "Fiche de cours « %{name} » archivée : elle n'est plus visible des élèves ni des enseignants.",
        refused:
          "La fiche de cours « %{name} » est déjà dans cet état ou ne peut pas prendre ce statut. Rechargez la page pour voir son statut actuel.",
      },
      deletion: {
        title: "Supprimer la fiche de cours « %{name} » ?",
        body: "La fiche de cours, ses fiches de révision, ses exercices, ses sujets et ses images seront supprimés définitivement. Vous pourrez la réimporter depuis Imports.",
        confirm: "Supprimer définitivement",
        cancel: "Annuler",
        back: "Retour à la fiche de cours",
        refused_title: "Cette fiche de cours ne peut pas être supprimée",
        refused_body: "Des élèves se sont déjà servis de « %{name} » (exercices, lectures, devoirs). Pour la corriger, modifiez-la.",
        edit: "Modifier la fiche de cours",
        close: "Fermer",
      },
      destroy: {
        deleted: "Fiche de cours « %{name} » supprimée. Vous pouvez la réimporter depuis Imports.",
        refused: "La fiche de cours « %{name} » a servi à des élèves : elle n'est pas supprimée.",
      },
    },
  },
}
