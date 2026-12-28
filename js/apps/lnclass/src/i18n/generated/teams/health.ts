// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    health: {
      nightly: {
        ok: "OK",
        late: { one: "Retard de %{count} jour", other: "Retard de %{count} jours" },
        failed: "Dernière exécution en échec",
      },
      overviews: {
        show: {
          page_title: "Support et santé",
          title: "Support et santé",
          subtitle: "7 derniers jours · temps serveur, hors réseau",
          since: "mesure en place depuis le %{day}",
          empty: {
            title: "Pas encore de mesure sur les 7 derniers jours",
            since: "La mesure est en place depuis le %{day}",
            never: "La mesure s'écrit toutes les minutes dès qu'une page est servie ; rien n'est inventé en attendant.",
          },
          tiles_label: "Santé technique",
          tiles: {
            screens: {
              title: "Écrans sous 1,5 s (p95)",
              note: "%{within} sur %{total} écrans classés",
              none: "Aucun écran n'a encore 50 requêtes",
            },
            errors: { title: "Erreurs serveur", note: "des requêtes", none: "Aucune requête mesurée" },
            jobs: {
              title: "Tâches en échec",
              note_one: "à traiter maintenant",
              note_none: "rien à traiter",
              open: "Ouvrir Mission Control",
            },
            push: { title: "Push délivrés", note: "%{failed} échecs sur %{attempted} envois", none: "Aucun envoi sur 7 jours" },
            nightly: { title: "Cumul nocturne", none: "Aucun cumul pour l'instant", note: "chiffres du Cockpit" },
          },
          slowest: {
            title: "Écrans les plus lents (p95)",
            note: "Écrans servis en GET, 50 requêtes au moins, temps serveur.",
            empty: "Aucun écran n'a encore 50 requêtes en GET : en dessous, un p95 ne veut rien dire.",
            share: "%{share} des requêtes sous 1,5 s",
            requests: { one: "%{number} requête", other: "%{number} requêtes" },
            over: "À optimiser",
          },
          to_treat: {
            title: "À traiter",
            empty: "Rien à traiter.",
            failed_jobs: { one: "%{count} tâche en échec : %{class_name}", other: "%{count} tâches en échec : %{class_name}" },
            nightly_late: { one: "Cumul nocturne en retard de %{count} jour", other: "Cumul nocturne en retard de %{count} jours" },
            nightly_failed: "La dernière exécution du cumul nocturne a échoué",
            open: "Ouvrir Mission Control",
          },
          decision:
            "Décision permise : quel écran optimiser (p95 au-dessus de 1,5 s), quoi réparer (tâches en échec, cumul en retard) et si la production va bien. Temps serveur seulement : le réseau, l'affichage et le téléphone de l'élève ne sont pas mesurés.",
        },
      },
      routes: {
        "assessment/exercise_sessions": { show: "Exercice en cours (élève)" },
        "assessment/exercises": { show: "Exercice" },
        "assessment/session_results": { show: "Résultat d'un exercice" },
        "catalog/courses": { index: "Liste des fiches de cours", show: "Fiche de cours", fiche: "Fiche de révision (élève)" },
        "catalog/revision_sheets": { index: "Liste des fiches de révision (élève)" },
        "catalog/level_pages": { show: "Page d'un niveau" },
        "catalog/material_pages": { show: "Page d'une matière" },
        "catalog/series_pages": { show: "Page d'une série d'exercices" },
        "classroom/student_homes": { show: "Accueil de l'élève" },
        "classroom/student_classrooms": { show: "Ma classe (élève)" },
        "classroom/teacher_homes": { show: "Accueil de l'enseignant" },
        "classroom/classrooms": { show: "Classe (enseignant)" },
        "classroom/assignment_follow_ups": { show: "Suivi d'un devoir (enseignant)" },
        "classroom/study_rooms": { show: "Salle de révision" },
        "school_admin/classrooms": { index: "Accueil de la direction", show: "Classe (direction)" },
        "identity/sessions": { "new": "Connexion" },
        "identity/profiles": { show: "Profil" },
        "communication/inboxes": { show: "Annonces reçues" },
        homepage: { index: "Page d'accueil publique" },
        "teams/homes": { show: "Accueil de l'équipe" },
        "teams/dashboards": { show: "Cockpit (équipe)" },
        "teams/schools": { show: "Fiche d'un établissement (équipe)" },
      },
    },
  },
}
