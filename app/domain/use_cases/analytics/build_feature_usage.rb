# 🧠 DOMAINE · UseCases::Analytics::BuildFeatureUsage
# Rôle : assemble l'écran « Fonctionnalités » du Cockpit : adoption, rétention S+4 et verdict de chaque fonctionnalité, intérêt des portes
# ADR  : XXXX (événements d'usage v2) §4.2 · lecture seule, appelé par Teams::Cockpit::FeaturesController#show
module UseCases
  module Analytics
    class BuildFeatureUsage
      PERIOD_DAYS = 30

      # usage : Ports::Analytics::FeatureUsageReadPort ; policy : Policies::Analytics::ReadCockpitPolicy.
      def initialize(usage:, policy:)
        @usage = usage
        @policy = policy
      end

      # segment : :students ou :teachers ; week : SchoolWeek choisie (la période finit à son dimanche). → Result(Entities::Analytics::FeatureUsage) | :forbidden
      def call(actor:, segment:, week:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        to = week.sunday
        from = to - (PERIOD_DAYS - 1)
        adoption = @usage.adoption(segment:, from:, to:)
        retention = @usage.retention_s4(segment:, week:)
        interest = @usage.interest(from:, to:)
        rows = Entities::Analytics::Feature::ALL.map { row(it, adoption.fetch(it), retention[it]) }
        doors = Entities::Analytics::Door::ALL.map { Entities::Analytics::FeatureUsage::DoorInterest.new(door: it, count: interest.fetch(it)) }
        Shared::Result.success(Entities::Analytics::FeatureUsage.new(segment:, from:, to:, rows:, doors:))
      end

      private

      def row(feature, measure, retention)
        adoption = Entities::Analytics::Definitions.rate(measure[:users], measure[:base])
        verdict = Entities::Analytics::FeatureVerdict.call(adoption:, retention:, base: measure[:base])
        Entities::Analytics::FeatureUsage::Row.new(feature:, users: measure[:users], base: measure[:base], adoption:,
                                                   active_days: measure[:active_days], retention:, verdict:)
      end
    end
  end
end
