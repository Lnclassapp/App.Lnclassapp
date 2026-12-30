// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    cockpit: {
      features: {
        show: {
          page_title: "Fonctionnalités",
          title: "Fonctionnalités",
          population: { label: "Population", students: "Élèves", teachers: "Enseignants" },
          period: "30 derniers jours, du %{from} au %{to}",
          base: {
            students: { one: "base : %{count} élève actif", other: "base : %{count} élèves actifs" },
            teachers: { one: "base : %{count} enseignant actif", other: "base : %{count} enseignants actifs" },
          },
          table: {
            caption: {
              students: "Usage des fonctionnalités par les élèves actifs sur 30 jours : adoption, jours par mois, rétention à S+4, verdict",
              teachers:
                "Usage des fonctionnalités par les enseignants actifs sur 30 jours : adoption, jours par mois, rétention à S+4, verdict",
            },
            feature: "Fonctionnalité",
            adoption: "Adoption",
            adoption_label: "Adoption : %{value}",
            days: "Jours par mois",
            retention: "Rétention S+4",
            verdict: "Verdict",
          },
          features: {
            assignments: { name: "Devoirs et suivi", counts: "Devoir donné, suivi consulté, relance, remédiation" },
            practice: { name: "S'entraîner", counts: "Exercice commencé ou terminé, corrigé ouvert" },
            revision_sheets: { name: "Fiches de révision", counts: "Fiche ouverte, entraînement sur une notion" },
            study_rooms: { name: "Salles de révision", counts: "Salle créée, rejointe, séance terminée" },
            offline_copies: { name: "Copie hors ligne", counts: "Copie téléchargée ou synchronisée" },
            notifications: { name: "Notifications ouvertes", counts: "Notification ouverte par le compte" },
            announcements: { name: "Annonces", counts: "Annonce publiée ou lue" },
          },
          legend:
            "Adoption : part des comptes actifs qui l'ont utilisée. Rétention S+4 : part des utilisateurs de la semaine S-4 qui l'utilisent encore cette semaine ; « — » si aucune cohorte n'a quatre semaines. Verdict : Cœur = adoption d'au moins %{adoption} et rétention d'au moins %{retention} ; Pousser = elle retient mais trop peu s'y mettent ; Améliorer = ceux qui s'y mettent ne reviennent pas ; Trop tôt = moins de %{base} comptes actifs ou pas encore de rétention.",
          doors: {
            title: "Portes « Bientôt disponible »",
            note: "Comptes ayant cliqué sur la porte pendant les 30 jours, tous rôles confondus, élèves compris.",
            count: { zero: "0 intérêt", one: "%{count} intérêt", other: "%{count} intérêts" },
            subscribe: { name: "S'abonner", hint: "intention d'achat pendant la bêta" },
            littera: { name: "Littera", hint: "prochaine fonctionnalité annoncée" },
            composa: { name: "Composa", hint: "prochaine fonctionnalité annoncée" },
            homework_ci: { name: "Devoirs CI", hint: "prochaine fonctionnalité annoncée" },
          },
          decision:
            "Décision permise : construire, améliorer ou retirer. Une fonctionnalité peu adoptée dont les utilisateurs restent mérite d'être mise en avant ; une fonctionnalité adoptée qui ne retient pas mérite d'être réparée.",
        },
        verdicts: { core: "Cœur", push: "Pousser", improve: "Améliorer", too_early: "Trop tôt" },
      },
    },
  },
}
