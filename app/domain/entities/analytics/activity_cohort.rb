# 🧠 DOMAINE · Entities::Analytics::ActivityCohort
# Rôle : la cohorte de rétention de l'onglet « Activité » (inscrits du … au …) ; paramètre illisible, absent ou futur : cohorte par défaut ; 31 jours au plus
# ADR  : XXXX (agrégat d'activité quotidienne) §4.4 · UDR : XXXX (cockpit, onglet Activité)
require "date"

module Entities
  module Analytics
    class ActivityCohort
      DEFAULT_DAYS = 7
      DEFAULT_LAG = 30

      attr_reader :from, :to

      # Défaut : 7 jours finissant 30 jours avant le dernier jour agrégé (hier si aucun jour n'est agrégé).
      def self.from_params(from:, to:, today:, rolled_through:)
        start = parse(from)
        stop = parse(to)
        if start && stop && start <= today && stop <= today
          start, stop = stop, start if start > stop
          start = stop - (ActivityRules::MAX_COHORT_DAYS - 1) if (stop - start).to_i + 1 > ActivityRules::MAX_COHORT_DAYS
          new(from: start, to: stop, defaulted: false)
        else
          stop = (rolled_through || (today - 1)) - DEFAULT_LAG
          new(from: stop - (DEFAULT_DAYS - 1), to: stop, defaulted: true)
        end
      end

      def self.parse(value)
        return nil unless value.is_a?(String)

        Date.iso8601(value)
      rescue Date::Error
        nil
      end
      private_class_method :parse

      def initialize(from:, to:, defaulted:)
        @from = from
        @to = to
        @defaulted = defaulted
      end

      def defaulted? = @defaulted

      # J+n est atteint quand le dernier inscrit de la cohorte a eu ses n jours, sur des jours agrégés.
      def reached?(step, rolled_through:)
        !rolled_through.nil? && @to + step <= rolled_through
      end
    end
  end
end
