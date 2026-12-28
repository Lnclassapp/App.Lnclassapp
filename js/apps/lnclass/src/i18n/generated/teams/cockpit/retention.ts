// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    cockpit: {
      retentions: {
        show: {
          page_title: "Rétention",
          title: "Rétention par cohorte",
          population: { label: "Population", students: "Élèves", teachers: "Enseignants" },
          split: { label: "Découper par", apply: "Afficher", all: "Tous", level: "Niveau", source: "Source", school: "Établissement" },
          definition: {
            students: "Actif = au moins un exercice terminé dans la semaine.",
            teachers: "Actif = devoir donné, suivi consulté ou relance envoyée dans la semaine.",
          },
          curve: {
            title: "Cohorte du %{cohort} : %{rate} % encore actifs à S+%{step}",
            aria_label: "Courbe de rétention de la cohorte du %{cohort}, de 100 % à S0 jusqu'à %{rate} % à S+%{step}",
            note: "Cohorte d'inscription la plus récente dont la semaine S+6 est close. Ce qui compte est que la courbe cesse de descendre.",
          },
          segment_all: "Toutes les cohortes",
          segment_unknown: "Non renseigné",
          hidden_segments: { one: "1 autre découpe n'est pas affichée.", other: "%{count} autres découpes ne sont pas affichées." },
          table: {
            caption: "Rétention par semaine d'inscription : %{segment}",
            cohort: "Cohorte",
            size: "Taille",
            legend:
              "Cohorte = semaine d'inscription. « vac. » sur fond gris = semaine de vacances scolaires. Cellule vide = la cohorte n'y est pas encore arrivée (jamais 0 %).",
          },
          teacher_since: "Suivi et relance mesurés depuis le %{date}.",
          decision:
            "Décision permise : a-t-on un product-market fit, et sur quel segment ? Une courbe qui s'aplatit autorise à accélérer l'acquisition ; une courbe qui glisse vers 0 impose de réparer d'abord l'activation ou le contenu.",
        },
      },
    },
  },
}
