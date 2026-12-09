# 🌐 DELIVERY · Teams::Cockpit::RetentionsController
# Rôle : onglet « Rétention » du Cockpit de l'équipe : cohortes hebdomadaires d'inscription, élèves ou enseignants, découpées ; lit le port, ne calcule rien
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Rétention
module Teams
  module Cockpit
    class RetentionsController < BaseController
      MAX_SEGMENTS = 6

      def show
        @population = choice(:population, Ports::Analytics::RetentionReadPort::POPULATIONS, default: :students)
        @split = choice(:split, Ports::Analytics::RetentionReadPort::SPLITS, default: :all)
        by_segment = Repositories::Analytics::RetentionReadRepository.new.cohorts(population: @population, as_of: @week, split: @split)
        ranked = by_segment.sort_by { |segment, cohorts| [ segment.nil? ? 1 : 0, -cohorts.sum(&:size) ] }
        @segments = ranked.first(MAX_SEGMENTS)
        @hidden_segments = ranked.size - @segments.size
        @cohorts = Entities::Analytics::CohortRetention.combine(by_segment.values.flatten)
        @curve_cohort = @cohorts.reverse.find { it.complete?(Ports::Analytics::RetentionReadPort::STEPS, as_of: @week) }
      end

      private

      # Un paramètre texte parmi les valeurs permises ; tout le reste (inconnu, tableau, hash) retombe sur le défaut.
      def choice(key, allowed, default:)
        value = params[key]
        return default unless value.is_a?(String)

        allowed.find { it.to_s == value } || default
      end
    end
  end
end
