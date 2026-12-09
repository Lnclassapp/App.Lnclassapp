# 🌐 DELIVERY · Teams::Cockpit::BaseController
# Rôle : parent des onglets du Cockpit ; équipe seule (404 sinon), choisit la semaine (dernière semaine close par défaut) et lit les vacances
# ADR  : XXXX (événements d'usage v2) §4.3.5, 0028 · UDR : XXXX (cockpit de l'équipe), 0192
module Teams
  module Cockpit
    class BaseController < Teams::BaseController
      WEEKS_SHOWN = 12

      before_action :load_week

      private

      # Un compte hors équipe ne reçoit pas de preuve que l'écran existe : 404, pas 403.
      def render_forbidden = render_not_found

      # @week : le paramètre `week` (lundi ISO d'une des 12 dernières semaines closes), sinon la dernière semaine close.
      # @weeks : ces 12 semaines, la plus ancienne d'abord ; @holidays : leur calendrier de vacances ; @rolled_up_at : « chiffres arrêtés le ».
      def load_week
        today = Date.current
        text = params[:week]
        @week = Entities::Analytics::SchoolWeek.from_param(text.is_a?(String) ? text : nil, today:)
        @weeks = Entities::Analytics::SchoolWeek.recent(WEEKS_SHOWN, today:)
        periods = Repositories::School::SchoolHolidayRepository.new.between(from: @weeks.first.monday, to: @weeks.last.sunday)
        @holidays = Entities::Analytics::HolidayCalendar.new(periods)
        @rolled_up_at = Repositories::Analytics::WeeklyActivesReadRepository.new.rolled_up_at
      end
    end
  end
end
