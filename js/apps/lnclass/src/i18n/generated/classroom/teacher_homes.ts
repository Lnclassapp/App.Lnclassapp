// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  classroom: {
    teacher_homes: {
      show: { page_title: "Accueil", courses_title: "Fiches de cours", courses_title_material: "Fiches de cours · %{material}" },
      history: {
        title: "Historique",
        due: "%{classroom} · à rendre %{date}",
        no_due: "%{classroom} · sans date limite",
        late: "%{count} en retard",
        done_label: { one: "fait", other: "faits" },
      },
      choose_materials: {
        title: "Choisissez vos matières",
        description: "Vos cours et vos exercices à suivre dépendent des matières que vous enseignez dans cet établissement.",
        action: "Choisir mes matières",
      },
      course_levels: {
        label: "Vos niveaux et actions",
        empty: "Déclarez vos classes pour retrouver ici les fiches de cours de vos niveaux.",
        sr_level: ", fiches de cours de %{material}",
        sr_level_many: ", fiches de cours de vos matières",
        invite: "Inviter",
        invite_sr: " sur WhatsApp",
        more: "Plus",
        more_sr: ", tous vos niveaux",
      },
      to_follow: {
        title_all: "Mes classes",
        returned: { one: "%{count} rendu sur %{total}", other: "%{count} rendus sur %{total}" },
        returned_label: { one: "%{count} copie rendue sur %{total}", other: "%{count} copies rendues sur %{total}" },
        students: { zero: "Aucun élève", one: "1 élève", other: "%{count} élèves" },
      },
      add_classroom_card: {
        action: "+ Ajouter une classe",
        empty_title: "Ajoutez vos classes",
        empty_description: "Cochez les classes où vous enseignez : chacune reçoit un code à donner à vos élèves.",
      },
      today: {
        heading: "À faire aujourd'hui · %{count}",
        error_title: "Votre liste du jour ne s'est pas chargée",
        error_message: "Le reste de l'accueil est à jour.",
        retry: "Réessayer",
        chase: {
          title: { one: "Relancer %{count} élève de %{classroom}", other: "Relancer %{count} élèves de %{classroom}" },
          detail: "« %{assignment} » · %{when}",
          due_day: "échu %{day}",
          due_on: "échu le %{date}",
          action: "WhatsApp",
        },
        remediate: {
          title: "Revoir la question %{number} avec %{classroom}",
          detail: {
            one: "%{count} élève sur %{answered} se trompe · exercice de remédiation prêt",
            other: "%{count} élèves sur %{answered} se trompent · exercice de remédiation prêt",
          },
          badge: "Q%{number}",
          action: "Préparer",
        },
        assign_next: {
          title: "Donner le prochain devoir à %{classroom}",
          detail: { one: "dernier devoir il y a %{count} jour", other: "dernier devoir il y a %{count} jours" },
          action: "Choisir",
        },
      },
      getting_started: {
        title: "Lancez votre première classe",
        progress: { one: "%{count} étape sur 4", other: "%{count} étapes sur 4" },
        done: "Fait",
        todo: "À faire",
        students_progress: "%{count} / %{goal}",
        classrooms: { title: "Choisir vos classes", action: "Choisir" },
        share: { title: "Partager le lien de la classe sur WhatsApp", action: "Partager" },
        students: { title: "5 élèves inscrits", detail: "Affichez le QR code en classe", action: "QR code" },
        assignment: { title: "Donner un premier devoir", action: "Choisir" },
      },
      pending_colleagues: {
        title: "Collègues en attente",
        subtitle: "Ils se sont inscrits à %{school} sans code. Confirmez seulement ceux que vous connaissez.",
        requested_on: "Demande du %{date}",
        vouch: "Je confirme",
        vouch_label: "Confirmer que %{name} enseigne à %{school}",
      },
    },
  },
}
