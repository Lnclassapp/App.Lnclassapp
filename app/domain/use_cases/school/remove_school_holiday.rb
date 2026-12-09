# 🧠 DOMAINE · UseCases::School::RemoveSchoolHoliday
# Rôle : l'équipe retire une période de vacances du référentiel ; les semaines concernées redeviennent des semaines ordinaires
# ADR  : 0028, XXXX (événements d'usage v2) §4.3.5
module UseCases
  module School
    class RemoveSchoolHoliday
      def initialize(holidays:, audit_log:, transaction:, policy:, clock:)
        @holidays = holidays
        @audit_log = audit_log
        @transaction = transaction
        @policy = policy
        @clock = clock
      end

      # → Result(Entities::School::SchoolHoliday retirée) | :forbidden | :not_found
      def call(actor:, public_id:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        @transaction.call { remove(actor, public_id) }
      end

      private

      def remove(actor, public_id)
        removed = @holidays.remove(public_id:)
        return removed if removed.failure?

        @audit_log.record(action: "school.changed", actor_id: actor.user_id, at: @clock.now, subject_type: "SchoolHoliday",
                          subject_id: removed.value.id, metadata: { change: "holiday.removed", label: removed.value.label })
        removed
      end
    end
  end
end
