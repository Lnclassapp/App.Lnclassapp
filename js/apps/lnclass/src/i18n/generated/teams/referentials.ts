// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    referentials: {
      show: {
        page_title: "Référentiel",
        title: "Référentiel",
        subtitle: "Ce que l'équipe crée avant tout établissement, toute fiche de cours et toute classe",
      },
      holidays: {
        title: "Vacances scolaires",
        hint: "Le Cockpit grise ces semaines et les écarte de ses comparaisons. Une semaine est de vacances si trois jours au moins, du lundi au vendredi, le sont.",
        empty: "Aucune période pour l'instant.",
        period: "Du %{from} au %{to}",
        remove: "Supprimer",
        remove_label: "Supprimer la période %{label}",
        add_title: "Ajouter des vacances",
        add: "Ajouter",
        label_placeholder: "Noël 2026",
      },
      summary: {
        manage: "Gérer",
        drenas: { one: "DRENA", other: "DRENA" },
        levels: { one: "niveau", other: "niveaux" },
        series: { one: "série", other: "séries" },
        materials: { one: "matière", other: "matières" },
        classroom_plan: { one: "classe d'un lycée public · Plan des classes", other: "classes d'un lycée public · Plan des classes" },
        announcement_illustrations: { one: "illustration d'annonce", other: "illustrations d'annonce" },
        structure_title: "Structure scolaire",
        no_series: "Sans série",
        levels_empty: "Aucun niveau pour l'instant.",
      },
    },
    school_holidays: { create: { added: "Vacances ajoutées : %{label}." }, destroy: { removed: "Vacances retirées : %{label}." } },
  },
  activemodel: {
    attributes: { "dtos/school/school_holiday_input": { starts_on: "Début", ends_on: "Fin", label: "Libellé" } },
    errors: {
      models: {
        "dtos/school/school_holiday_input": {
          attributes: {
            starts_on: { blank: "Indiquez le premier jour." },
            ends_on: { blank: "Indiquez le dernier jour.", before_start: "La fin ne peut pas précéder le début." },
            label: { blank: "Indiquez le libellé.", too_long: "Le libellé compte %{count} caractères au plus." },
          },
        },
      },
    },
  },
}
