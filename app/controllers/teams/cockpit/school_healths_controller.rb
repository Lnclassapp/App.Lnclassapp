# 🌐 DELIVERY · Teams::Cockpit::SchoolHealthsController
# Rôle : onglet « Établissements » du Cockpit : santé des établissements de la semaine, filtre « En baisse », 10 lignes puis « Voir plus » (200 au plus, dit à l'écran)
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module Cockpit
    class SchoolHealthsController < BaseController
      PAGE_SIZE = 10
      MAX_ROWS = 200 # plafond de « Voir plus » : la page reste légère, le filtre « En baisse » affine
      FILTERS = %w[all down].freeze

      def show
        rows = Repositories::Analytics::SchoolHealthReadRepository.new.schools(week: @week)
        @counts = Entities::Analytics::SchoolTrend::NEXT_STEPS.keys.index_with { |status| rows.count { it[:trend].status == status } }
        @filter = FILTERS.include?(params[:filter]) ? params[:filter] : FILTERS.first
        shown = @filter == "down" ? rows.select { declining?(it[:trend]) } : rows
        @more = params[:more] == "1"
        @rows = shown.first(@more ? MAX_ROWS : PAGE_SIZE)
        @remaining = @more ? 0 : shown.size - @rows.size
        @shown_total = shown.size
        @capped = @more && @shown_total > MAX_ROWS
        @total = rows.size
      end

      private

      def declining?(trend) = trend.status == :at_risk || trend.change.to_f.negative?
    end
  end
end
