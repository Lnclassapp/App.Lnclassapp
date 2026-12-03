# 🌐 DELIVERY · Teams::GrowthController
# Rôle : l'ancienne page « Croissance » redirige vers le tableau de bord AARRR, avec la période (7, 30 ou 90 jours)
# ADR  : XXXX (journal d'événements) · UDR : XXXX (tableau de bord AARRR) ; l'ancien code et ses vues partent au Lot I
module Teams
  class GrowthController < BaseController
    PERIODS = { "7" => "7d", "30" => "30d", "90" => "90d" }.freeze

    def show
      key = params[:period].is_a?(String) ? PERIODS[params[:period]] : nil
      redirect_to key ? team_dashboard_path(period: key) : team_dashboard_path
    end

    private

    def render_forbidden = render_not_found
  end
end
