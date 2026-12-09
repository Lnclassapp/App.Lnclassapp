# 🧠 DOMAINE · Entities::Analytics::CohortRetention
# Rôle : une cohorte hebdomadaire d'inscription et ses actifs par semaine suivante (S+1, S+2…) ; une cellule non atteinte vaut nil, jamais 0 % ; Ruby pur
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Rétention
module Entities
  module Analytics
    # `monday` : lundi de la semaine d'inscription ; `size` : inscrits de la cohorte ; `actives` : { pas => nombre d'actifs cette semaine-là }.
    class CohortRetention < Data.define(:monday, :size, :actives)
      D = Definitions

      # Le pas n est atteint quand sa semaine (monday + n semaines) est celle de `as_of` (SchoolWeek : la semaine choisie) ou plus ancienne.
      def reached?(step, as_of:) = monday + (step * D::DAYS_PER_WEEK) <= as_of.monday

      # Les cohortes de même semaine d'inscription de plusieurs segments, additionnées : tous segments confondus.
      def self.combine(cohorts)
        cohorts.group_by(&:monday).map do |monday, same_week|
          actives = same_week.map(&:actives).reduce { |sum, other| sum.merge(other) { |_step, a, b| a + b } }
          new(monday:, size: same_week.sum(&:size), actives:)
        end.sort_by(&:monday)
      end

      # Pourcentage de la cohorte actif au pas `step`, une décimale ; nil si le pas n'est pas atteint ou la cohorte est vide.
      def rate(step, as_of:) = reached?(step, as_of:) ? D.rate(actives.fetch(step, 0), size) : nil

      # Le dernier pas `last_step` est atteint, donc tous les précédents aussi.
      def complete?(last_step, as_of:) = reached?(last_step, as_of:)

      # La semaine scolaire du pas `step` (pour dire si c'était des vacances).
      def week_at(step) = SchoolWeek.new(monday: monday + (step * D::DAYS_PER_WEEK))
    end
  end
end
