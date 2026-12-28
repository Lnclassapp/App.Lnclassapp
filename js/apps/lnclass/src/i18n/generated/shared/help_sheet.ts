// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  shared: {
    help_sheet: {
      trigger: "Besoin d'aide ?",
      title: "Contacte-nous",
      faq: { title: "Questions fréquentes", hint: "Les réponses aux questions les plus posées" },
      whatsapp: {
        title: "Chatter avec le support",
        hint: "%{hours} · %{reply}",
        hint_default: "Réponse par message",
        external: "(ouvre WhatsApp)",
        message: {
          plain: "Bonjour Lnclass, ma question : ",
          introduced: "Bonjour Lnclass, je suis %{who}. Ma question : ",
          student: "élève de %{classroom}",
          student_alone: "élève",
          teacher: { male: "enseignant de %{material}", female: "enseignante de %{material}" },
          teacher_alone: { male: "enseignant", female: "enseignante" },
          school_admin: "membre de la direction",
        },
      },
      call: { title: "Appeler le service client", hint: "%{hours}" },
      footer: { label: "Plus sur Lnclass" },
    },
  },
}
