// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  school_admin: {
    classrooms: {
      not_computed: "non calculé",
      tips: {
        submission_rate:
          "Les devoirs rendus : un devoir est rendu quand l'élève a terminé au moins un exercice de ce devoir. Le total est celui des élèves × devoirs donnés.",
        medals: "Les médailles gagnées par exercice dans la classe : Bronze, Argent, Or, Diamant. « Pas encore » : aucune médaille gagnée.",
      },
      index: {
        page_title: "Accueil",
        greeting: "Bonjour, %{name}",
        subtitle: "%{school} · 7 derniers jours (du %{from} au %{to})",
        arrivals: {
          line: "%{name} a rejoint la direction le %{date} (%{via}).",
          via: { code: "avec le code de l'établissement", invitation: "sur invitation de l'équipe" },
        },
        error: {
          title: "Les chiffres de votre établissement ne se sont pas chargés.",
          message: "Vos données ne sont pas perdues.",
          retry: "Réessayer",
        },
      },
      adoption: {
        label: "Vos enseignants, 7 derniers jours",
        title: {
          zero: "%{adopted} sur %{total} ont donné un devoir",
          one: "%{adopted} sur %{total} a donné un devoir",
          other: "%{adopted} sur %{total} ont donné un devoir",
        },
        nudges_label: "Enseignants à relancer",
        empty: {
          title: "Aucun enseignant inscrit",
          description: "Partagez le lien de votre établissement : ils s'inscrivent en une minute.",
          action: "Inviter vos enseignants",
        },
        classes: { one: "1 classe", other: "%{count} classes" },
        gap: { weeks: { one: "1 semaine", other: "%{count} semaines" }, months: "%{count} mois" },
        inactive: { detail: "aucun devoir depuis %{gap} · %{classes}", never_detail: "n'a jamais donné de devoir · %{classes}" },
        without_classroom: { detail: "inscrit, pas encore de classe" },
        write: "Lui écrire",
        write_label: "Écrire à %{name} sur WhatsApp",
        write_message: "Bonjour %{first_name}, je n'ai pas vu de devoir sur Lnclass ces dernières semaines. Je peux vous aider ?",
        send_link: "Envoyer le lien",
        send_link_label: "Envoyer le lien de l'établissement à %{name} sur WhatsApp",
        send_link_message: "Bonjour %{first_name}, déclarez vos classes sur Lnclass : %{link}",
      },
      figures: {
        students_worked: "Élèves qui ont travaillé",
        submitted: "Devoirs rendus",
        classrooms: { one: "classe", other: "classes" },
        ratio: "%{done} sur %{total}",
        none: "—",
        change: {
          up: { one: "↑ %{count} de plus", other: "↑ %{count} de plus" },
          down: { one: "↓ %{count} de moins", other: "↓ %{count} de moins" },
          same: "= autant que la semaine d'avant",
        },
      },
      levels: {
        title: "Devoirs rendus par niveau",
        row_label: "%{level}, %{ratio}",
        weakest: {
          one: "%{level} : %{submitted} devoir rendu sur %{expected} attendus ces 7 jours",
          other: "%{level} : %{submitted} devoirs rendus sur %{expected} attendus ces 7 jours",
        },
        empty: {
          title: "Aucune classe cette année",
          description: "Ajoutez des classes depuis la page Établissement.",
          action: "Voir l'établissement",
        },
      },
      student_search: { departed: "Anciens élèves" },
      watch: {
        title: "À surveiller",
        alerts: {
          inactive: "Votre établissement n'est pas actif : les enseignants ne peuvent pas s'y inscrire.",
          without_teacher: { one: "1 classe sans enseignant : %{names}", other: "%{count} classes sans enseignant : %{names}" },
          without_students: { one: "1 classe sans élève : %{names}", other: "%{count} classes sans élève : %{names}" },
          idle_classrooms: {
            one: "1 classe sans devoir depuis 7 jours : %{names}",
            other: "%{count} classes sans devoir depuis 7 jours : %{names}",
          },
          names_more: { one: "%{names} et %{count} autre", other: "%{names} et %{count} autres" },
        },
        links: { school: "Voir l'établissement", invite: "Inviter des enseignants", classroom: "Voir la classe", level: "Voir le niveau" },
      },
      show: {
        subtitle: { one: "%{level} · %{count} élève", other: "%{level} · %{count} élèves" },
        figures: { assignments: "Devoirs donnés", submitted: "Devoirs rendus", submitted_of: "%{count} sur %{total}", medals: "Médailles" },
        caption: "Élèves de %{classroom}",
        columns: { student: "Élève", submitted: "Devoirs rendus", medals: "Médailles", actions: "Actions" },
        submitted: "%{count} / %{total}",
        empty: "Aucun élève dans cette classe",
        search: {
          label: "Chercher un élève",
          submit: "Chercher",
          count: { zero: "Aucun élève ne correspond", one: "1 élève", other: "%{count} élèves" },
          empty: "Aucun élève ne correspond",
          clear: "Effacer la recherche",
        },
      },
    },
  },
}
