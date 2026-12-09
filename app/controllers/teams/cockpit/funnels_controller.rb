# 🌐 DELIVERY · Teams::Cockpit::FunnelsController
# Rôle : onglet « Entonnoirs » du Cockpit : enseignants (défaut) ou élèves, sur les 4 semaines closes qui finissent à la semaine choisie
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) §3
module Teams
  module Cockpit
    class FunnelsController < BaseController
      POPULATIONS = %w[teachers students].freeze
      COHORT_WEEKS = 4

      def show
        @population = POPULATIONS.include?(params[:population]) ? params[:population] : "teachers"
        @from = @week.shift(1 - COHORT_WEEKS).monday
        if @population == "students"
          @steps = Repositories::Analytics::AarrrReadRepository.new.funnel(from: @from, to: @week.sunday)
        else
          @funnel = Repositories::Analytics::TeacherFunnelReadRepository.new.funnel(week: @week)
        end
      end
    end
  end
end
