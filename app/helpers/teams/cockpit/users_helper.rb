# 🌐 UI · Teams::Cockpit::UsersHelper — mise en forme de l'onglet « Utilisateurs » du Cockpit (UDR « onglet Utilisateurs » §3)
# Rôle : numéro groupé, durée, dernier jour actif, date d'inscription, lieu, application ; « — » pour l'absence de valeur ; fiche : liens d'appel et WhatsApp, suivi, horodatage
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit)
module Teams
  module Cockpit
    module UsersHelper
      DASH = Teams::CockpitHelper::DASH
      MINUTE = 60
      HOUR = 3600

      # « 07 01 02 03 04 » ; « — » sans numéro.
      def user_phone(contact) = contact.present? ? contact.scan(/\d{1,2}/).join(" ") : DASH

      # Le numéro pour un lien « tel: » : indicatif de la Côte d'Ivoire devant les dix chiffres.
      def user_tel(contact) = "+225#{contact}"

      # « 0 min », « 45 min », « 1 h 30 », « 12 h » ; « — » avant toute mesure.
      def user_duration(seconds)
        return DASH if seconds.nil?

        minutes = (seconds.to_f / MINUTE).round
        return t("teams.cockpit.users.helper.minutes", count: minutes) if minutes < 60

        rest = minutes % 60
        rest.zero? ? t("teams.cockpit.users.helper.hours", hours: minutes / 60) : t("teams.cockpit.users.helper.hours_minutes", hours: minutes / 60, minutes: format("%02d", rest))
      end

      # « aujourd'hui », « hier », « 3 déc. », « plus de 90 j » ; « — » : jamais actif.
      def user_last_active(usage, today)
        day = usage.last_active_on
        return DASH if day.nil?
        return t("teams.cockpit.users.helper.beyond_window") if usage.last_active_beyond_window
        return t("teams.cockpit.users.helper.today") if day == today
        return t("teams.cockpit.users.helper.yesterday") if day == today - 1

        user_day(day)
      end

      # « 1 déc. » ; l'année s'ajoute quand elle n'est pas l'année en cours.
      def user_signed_up(date, today) = date.year == today.year ? user_day(date) : "#{user_day(date)} #{date.year}"

      def user_day(date) = "#{date.day} #{Entities::Analytics::SchoolWeek::MONTHS.fetch(date.month - 1)}"

      # Élève : « Lycée X · 3ème A » ; enseignant : « Lycée X + 1 » ; direction : « Lycée X » ; « — » sans lieu.
      def user_place(usage)
        return DASH if usage.school_name.nil?
        return "#{usage.school_name} · #{usage.classroom_name}" if usage.classroom_name
        return "#{usage.school_name} + #{usage.other_schools_count}" if usage.other_schools_count.positive?

        usage.school_name
      end

      # « Android », « Installée » (application web) ou « — ».
      def user_app(usage) = usage.app ? t("teams.cockpit.users.helper.app.#{usage.app}") : DASH

      def user_full_name(usage) = "#{usage.first_name} #{usage.last_name}"

      ROLE_LISTS = { "student" => :students, "teacher" => :teachers, "school_admin" => :school_admins }.freeze
      COUNTRY_CODE = "225"

      def user_role_label(usage) = t("teams.cockpit.users.role.#{usage.role}")

      # Le lien de retour de la fiche : la liste du rôle de la personne.
      def user_list_path(usage) = team_dashboard_users_path(role: ROLE_LISTS.fetch(usage.role))

      def user_list_label(usage) = t("teams.cockpit.users.index.roles.#{ROLE_LISTS.fetch(usage.role)}")

      # « Élève · Lycée X · 3ème A · inscrit le 1 déc. »
      def user_subtitle(usage, today)
        place = usage.school_name ? user_place(usage) : nil
        [ user_role_label(usage), place, t("teams.cockpit.users.show.signed_up", date: user_signed_up(usage.signed_up_on, today)) ].compact.join(" · ")
      end

      # L'invitation pré-rédigée : tutoiement pour l'élève (prénom), vouvoiement pour l'enseignant et la direction (prénom et nom), signée du prénom de l'équipier.
      def user_invitation(usage, sender)
        student = usage.role == "student"
        t("teams.cockpit.users.show.invitation.#{student ? :informal : :formal}", name: student ? usage.first_name : user_full_name(usage), sender:)
      end

      # `https://wa.me/225XXXXXXXXXX?text=…` : le message est encodé pour une adresse.
      def user_whatsapp_url(usage, sender) = "https://wa.me/#{COUNTRY_CODE}#{usage.contact}?text=#{ERB::Util.url_encode(user_invitation(usage, sender))}"

      # « Pas encore contacté » / « Contacté le 10 déc. » / « Entretien fait le 10 déc. »
      def user_interview_state(interview)
        state = interview&.state || :none
        at = { contacted: interview&.contacted_at, interviewed: interview&.interviewed_at }[state]
        at ? t("teams.cockpit.users.show.interview.state.#{state}", date: user_day(at.in_time_zone.to_date)) : t("teams.cockpit.users.show.interview.state.none")
      end

      # « 10 déc. · 14 h 05 »
      def user_moment(time) = "#{user_day(time.in_time_zone.to_date)} · #{user_clock(time)}"

      # « 14 h 05 »
      def user_clock(time) = "#{time.in_time_zone.hour} h #{format('%02d', time.in_time_zone.min)}"
    end
  end
end
