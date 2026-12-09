# 🌐 DELIVERY · Teams::DashboardsController
# Rôle : Cockpit de la semaine (show : North Star, leviers, ce qui a bougé, acquisition, revenu) ; les onglets vivent sous Teams::Cockpit
# ADR  : XXXX (événements d'usage v2) §4.3.5, 0028 · UDR : XXXX (cockpit de l'équipe)
module Teams
  class DashboardsController < Cockpit::BaseController
    # Périodes (et période par défaut) lues par le rapport des fiches de révision (Teams::RevisionReportsController).
    PERIODS = %w[7d 30d 90d year].freeze
    DEFAULT_PERIOD = "30d".freeze

    # La semaine choisie (la dernière semaine close par défaut) : une lecture en échec laisse l'en-tête, les onglets et le sélecteur.
    def show
      result = nil
      guarded { result = cockpit.call(actor: current_actor, week: @week, weeks: @weeks, calendar: @holidays) }
      return render_not_found if result&.failure?

      @summary = result&.value
      render status: @failed ? :internal_server_error : :ok
    end

    private

    def cockpit
      UseCases::Analytics::BuildCockpit.new(weekly_actives: Repositories::Analytics::WeeklyActivesReadRepository.new,
                                            cockpit: Repositories::Analytics::CockpitReadRepository.new, policy: Policies::Analytics::ReadCockpitPolicy.new)
    end

    # Une lecture en échec ne casse pas l'écran : la phrase d'erreur et « Réessayer » prennent la place des cartes (UDR §3, états).
    def guarded
      yield
    rescue ActiveRecord::ActiveRecordError => error
      Rails.error.report(error, handled: true, context: { screen: "cockpit" })
      @failed = true
    end
  end
end
