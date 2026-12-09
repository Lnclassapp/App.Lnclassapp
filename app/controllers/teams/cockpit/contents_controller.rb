# 🌐 DELIVERY · Teams::Cockpit::ContentsController
# Rôle : onglet « Contenus » du Cockpit : exercices à corriger (3 lignes puis « Voir plus », 200 au plus, dit à l'écran), trois indicateurs avec la variation contre les 30 jours d'avant, couverture du programme
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Contenus
module Teams
  module Cockpit
    class ContentsController < BaseController
      PAGE_SIZE = 3
      MAX_ROWS = 200 # plafond de « Voir plus » : la page reste légère
      PERIOD_DAYS = 30

      # La période : 30 jours qui finissent le dimanche de la semaine choisie ; la précédente la touche, sans la recouvrir.
      def show
        @to = @week.sunday
        @from = @to - (PERIOD_DAYS - 1)
        stats = Repositories::Analytics::ContentStatsReadRepository.new
        @totals = stats.totals(from: @from, to: @to)
        @previous_totals = stats.totals(from: @from - PERIOD_DAYS, to: @from - 1)
        @more = params[:more] == "1"
        weak = stats.weak_exercises(from: @from, to: @to, limit: @more ? MAX_ROWS : PAGE_SIZE)
        @rows = weak[:rows]
        @remaining = @more ? 0 : weak[:total] - @rows.size
        @capped = @more && weak[:total] > MAX_ROWS
        @weak_total = weak[:total]
        @coverage = stats.coverage(from: @from, to: @to)
        @labels = stats.labels
      end
    end
  end
end
