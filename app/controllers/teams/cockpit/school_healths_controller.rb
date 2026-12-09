# 🌐 DELIVERY · Teams::Cockpit::SchoolHealthsController
# Rôle : onglet « Établissements » du Cockpit : santé des établissements de la semaine, filtre « En baisse », 10 lignes puis « Voir plus »
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module Cockpit
    class SchoolHealthsController < BaseController
      PAGE_SIZE = 10
      FILTERS = %w[all down].freeze

      def show
        rows = Repositories::Analytics::SchoolHealthReadRepository.new.schools(week: @week)
        @counts = Entities::Analytics::SchoolTrend::NEXT_STEPS.keys.index_with { |status| rows.count { it[:trend].status == status } }
        @filter = FILTERS.include?(params[:filter]) ? params[:filter] : FILTERS.first
        shown = @filter == "down" ? rows.select { declining?(it[:trend]) } : rows
        @more = params[:more] == "1"
        @rows = @more ? shown : shown.first(PAGE_SIZE)
        @remaining = shown.size - @rows.size
        @total = rows.size
      end

      private

      def declining?(trend) = trend.status == :at_risk || trend.change.to_f.negative?
    end
  end
end
