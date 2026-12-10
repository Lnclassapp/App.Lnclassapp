# 🌐 UI · Teams::Cockpit::UsersHelper — mise en forme de l'onglet « Utilisateurs » du Cockpit (UDR « onglet Utilisateurs » §3)
# Rôle : numéro groupé, durée, dernier jour actif, date d'inscription, lieu, application ; « — » pour l'absence de valeur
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
    end
  end
end
