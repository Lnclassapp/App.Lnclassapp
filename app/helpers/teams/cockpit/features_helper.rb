# 🌐 UI · Teams::Cockpit::FeaturesHelper — mise en forme de l'onglet « Fonctionnalités » du Cockpit (UDR « cockpit de l'équipe » § Fonctionnalités)
# Rôle : pourcentage, jours par mois, teinte du verdict, largeur de la barre d'adoption ; « — » pour l'absence de mesure, jamais 0 %
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module Cockpit
    module FeaturesHelper
      NBSP = Teams::CockpitHelper::NBSP
      DASH = Teams::CockpitHelper::DASH
      # Le verdict se lit par son mot ; la teinte l'accompagne sans le remplacer.
      VERDICT_TONES = { core: :success, push: :brand, improve: :warning, too_early: :neutral }.freeze

      # « 86 % », « 33,3 % » ; « — » sans mesure.
      def feature_percent(value)
        return DASH if value.nil?

        "#{number_with_precision(value, precision: 1, strip_insignificant_zeros: true, separator: ',')}#{NBSP}%"
      end

      # « 5,1 » ; « — » sans utilisateur.
      def feature_days(value) = value.nil? ? DASH : number_with_precision(value, precision: 1, separator: ",")

      # « 7 nov. » ; la période lue se dit en jours, pas en semaine.
      def feature_day(date) = "#{date.day} #{Entities::Analytics::SchoolWeek::MONTHS.fetch(date.month - 1)}"

      # La largeur de la barre dans un viewBox de 100 : 0 sans mesure.
      def feature_bar_width(value) = value.to_f.clamp(0, 100)

      # Le verdict en badge ; « — » quand la règle du domaine n'en rend aucun.
      def feature_verdict_badge(verdict)
        return DASH if verdict.nil?

        ui_badge t("teams.cockpit.features.verdicts.#{verdict}"), tone: VERDICT_TONES.fetch(verdict), size: :sm
      end
    end
  end
end
