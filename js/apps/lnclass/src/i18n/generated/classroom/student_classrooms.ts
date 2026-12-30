// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  classroom: {
    student_classrooms: {
      show: {
        page_title: "Ma classe",
        title: "Ma classe",
        courses_title: "Fiches de cours",
        assigned_title: "Exercices assignés",
        treated_title: "Exercices traités",
      },
      invite: {
        title: "Inviter des camarades",
        open_label: "Inviter des camarades : agrandir le QR de %{school}",
        qr_label: "QR code de %{school} : à scanner pour s'inscrire",
        qr_dialog: {
          title: "QR de ton établissement",
          hint: "Fais-le scanner pour s'inscrire : élèves et enseignants.",
          whatsapp: "Partager sur WhatsApp",
          whatsapp_message: "Inscris-toi sur Lnclass avec %{school} : %{url}",
        },
      },
      practice: {
        title: "Entraîne-toi seul",
        action: "Voir les cours de mon niveau",
        description: "Les exercices donnés par tes enseignants apparaîtront ici.",
      },
      pending_gaps: { title: "Notions à revoir", redo_label: "Refaire un exercice sur %{essential}" },
      no_teacher: {
        title: "Aucun enseignant sur Lnclass pour l'instant",
        description: "Invite ton enseignant : il pourra te donner des exercices.",
      },
      course_card: { assigned: { one: "1 exercice assigné", other: "%{count} exercices assignés" } },
      assigned_sheet: { title: "DEVOIR DU %{date}", position: "Devoir %{n} / %{total}", due_on: "À rendre le %{date}", rendered: "Rendu" },
    },
    student_assigned_sheets: { back: "Ma classe" },
  },
}
