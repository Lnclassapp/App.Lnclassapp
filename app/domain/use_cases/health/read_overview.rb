# 🧠 DOMAINE · UseCases::Health::ReadOverview
# Rôle : assemble l'écran « Support et santé » de l'équipe : lit sept jours de mesures et en fait des chiffres ; équipe seule (policy du Cockpit)
# ADR  : 0155 (§4.4), 0028 · lecture seule, appelé par Teams::Health::OverviewsController#show
module UseCases
  module Health
    class ReadOverview
      WINDOW = 7.days

      # overview : Ports::Health::OverviewReadPort ; policy : Policies::Analytics::ReadCockpitPolicy.
      def initialize(overview:, policy:)
        @overview = overview
        @policy = policy
      end

      # → Result(Entities::Health::Overview) | :forbidden. La fenêtre commence à l'heure pleine d'il y a sept jours (le grain des mesures).
      def call(actor:, now: Time.current)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        since = now.utc.beginning_of_hour - WINDOW
        Shared::Result.success(Entities::Health::Overview.new(now:, since:, **@overview.facts(since:)))
      end
    end
  end
end
