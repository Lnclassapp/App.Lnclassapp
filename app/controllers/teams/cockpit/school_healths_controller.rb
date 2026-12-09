# 🌐 DELIVERY · Teams::Cockpit::SchoolHealthsController
# Rôle : onglet « Établissements » du Cockpit : santé des établissements de la semaine, filtre « En baisse », 10 lignes puis « Voir plus » (200 au plus)
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module Cockpit
    class SchoolHealthsController < BaseController
      PAGE_SIZE = 10
      # « Voir plus » recharge la page entière : au plus 200 lignes, le reste se dit en une phrase (revue de sécurité de la vague 1).
      MAX_ROWS = 200
      FILTERS = %w[all down].freeze

      def show
        rows = Repositories::Analytics::SchoolHealthReadRepository.new.schools(week: @week)
        @counts = Entities::Analytics::SchoolTrend::NEXT_STEPS.keys.index_with { |status| rows.count { it[:trend].status == status } }
        @filter = FILTERS.include?(params[:filter]) ? params[:filter] : FILTERS.first
        shown = @filter == "down" ? rows.select { declining?(it[:trend]) } : rows
        @more = params[:more] == "1"
        listable = shown.first(MAX_ROWS)
        @rows = @more ? listable : listable.first(PAGE_SIZE)
        @remaining = listable.size - @rows.size
        @beyond_cap = shown.size - listable.size
        @total = rows.size
      end

      private

      def declining?(trend) = trend.status == :at_risk || trend.change.to_f.negative?
    end
  end
end
