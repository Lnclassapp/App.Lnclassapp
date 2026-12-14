# 🌐 DELIVERY · Teams::Health::OverviewsController
# Rôle : onglet « Support et santé » de l'équipe (écrans sous 1,5 s, erreurs serveur, tâches en échec, push délivrés, cumul nocturne, écrans les plus lents, à traiter) ; lit le use case, ne calcule rien
# ADR  : 0155 (§4.4), 0028 · UDR : 0201 (cockpit de l'équipe)
module Teams
  module Health
    class OverviewsController < Teams::BaseController
      # Une lecture en échec laisse l'en-tête et les onglets : la phrase d'erreur prend la place des chiffres (UDR 0201 §3, états).
      def show
        result = nil
        guarded { result = overview.call(actor: current_actor) }
        return render_not_found if result&.failure?

        @overview = result&.value
        render status: @failed ? :internal_server_error : :ok
      end

      private

      # Un compte hors équipe ne reçoit pas de preuve que l'écran existe : 404, pas 403.
      def render_forbidden = render_not_found

      def overview
        UseCases::Health::ReadOverview.new(overview: Repositories::Health::OverviewReadRepository.new,
                                           policy: Policies::Analytics::ReadCockpitPolicy.new)
      end

      def guarded
        yield
      rescue ActiveRecord::ActiveRecordError => error
        Rails.error.report(error, handled: true, context: { screen: "health_overview" })
        @failed = true
      end
    end
  end
end
