// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  activemodel: {
    attributes: { "dtos/catalog/level_input": { name: "Nom", position: "Position", cycle: "Cycle" } },
    errors: {
      models: {
        "dtos/catalog/level_input": {
          attributes: { name: { taken: "est déjà pris par un autre niveau" }, position: { taken: "est déjà prise par un autre niveau" } },
        },
      },
    },
  },
  teams: {
    levels: {
      cycles: { first: "Premier cycle", second: "Second cycle" },
      index: {
        page_title: "Niveaux",
        title: "Niveaux",
        back: "Référentiel",
        subtitle: "Les niveaux scolaires, dans l'ordre de leur position. Leur code sert aux imports.",
        "new": "Nouveau niveau",
        generation_help:
          "Le nombre de classes générées pour chaque niveau, à l'import d'un établissement ou par la génération des classes manquantes, se règle dans le plan. Un niveau sans nombre au plan reste utilisable, mais aucune classe n'y est générée.",
        classroom_plan_link: "Ouvrir le plan des classes",
        empty_title: "Aucun niveau pour l'instant",
        empty_description: "Créez les niveaux de la 6ème à la Tle : les classes et les fiches de cours s'y rattachent.",
        columns: {
          name: "Nom",
          code: "Code",
          position: "Position",
          cycle: "Cycle",
          series: "Séries",
          classrooms: "Classes",
          courses: "Fiches de cours",
          actions: "Actions",
        },
      },
      level_row: {
        no_series: "Aucune",
        outside_generation: "Hors plan",
        outside_generation_tip: "Ce niveau n'est pas utilisé pour générer les classes des établissements.",
        edit: "Modifier",
        actions: "Actions pour %{name}",
        delete: "Supprimer",
        delete_title: "Supprimer « %{name} » ?",
        delete_warning:
          "La suppression est définitive. Un niveau lié à une série, ou utilisé par une classe ou une fiche de cours, ne peut pas être supprimé.",
        delete_confirm: "Supprimer le niveau",
        cancel: "Annuler",
      },
      form: { name_placeholder: "Ex. : 6ème, 2nde, Tle", position_hint: "Ordre d'affichage : 1 pour le premier niveau." },
      "new": {
        title: "Nouveau niveau",
        name_hint: "20 caractères au plus. Le code du niveau est tiré du nom à la création, puis ne change plus.",
        submit: "Créer le niveau",
        cancel: "Annuler",
      },
      edit: {
        title: "Modifier le niveau",
        code: "Code :",
        code_frozen: "— il ne change pas, même si le niveau est renommé.",
        name_hint: "20 caractères au plus. Renommer le niveau ne change pas son code.",
        submit: "Enregistrer",
        cancel: "Annuler",
      },
      create: { created: "Niveau « %{name} » créé." },
      update: { updated: "Niveau « %{name} » modifié." },
      destroy: {
        deleted: "Niveau supprimé.",
        referenced_title: "Ce niveau est utilisé",
        referenced: "« %{name} » compte encore %{usage} : il ne peut pas être supprimé.",
        referenced_alert: "Ce niveau est utilisé : « %{name} » compte encore %{usage}. Il ne peut pas être supprimé.",
        usage: {
          series: { one: "%{count} série", other: "%{count} séries" },
          classrooms: { one: "%{count} classe", other: "%{count} classes" },
          courses: { one: "%{count} fiche de cours", other: "%{count} fiches de cours" },
        },
      },
    },
  },
}
