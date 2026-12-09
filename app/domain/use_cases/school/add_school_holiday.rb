# 🧠 DOMAINE · UseCases::School::AddSchoolHoliday
# Rôle : l'équipe ajoute une période de vacances au référentiel ; une fin avant le début est refusée, rien n'est écrit
# ADR  : 0028, XXXX (événements d'usage v2) §4.3.5
module UseCases
  module School
    class AddSchoolHoliday
      def initialize(holidays:, audit_log:, transaction:, policy:, clock:)
        @holidays = holidays
        @audit_log = audit_log
        @transaction = transaction
        @policy = policy
        @clock = clock
      end

      # dto : Dtos::School::SchoolHolidayInput. → Result(Entities::School::SchoolHoliday) | :forbidden | :invalid
      def call(actor:, dto:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?
        return Shared::Result.failure(:invalid, errors: dto.errors.to_hash) unless dto.valid?

        holiday = Entities::School::SchoolHoliday.new(starts_on: dto.starts_on, ends_on: dto.ends_on, label: dto.label)
        @transaction.call { store(actor, holiday) }
      end

      private

      def store(actor, holiday)
        added = @holidays.add(holiday:)
        return added if added.failure?

        @audit_log.record(action: "school.changed", actor_id: actor.user_id, at: @clock.now, subject_type: "SchoolHoliday",
                          subject_id: added.value.id, metadata: { change: "holiday.added", label: holiday.label,
                                                                  starts_on: holiday.starts_on.iso8601, ends_on: holiday.ends_on.iso8601 })
        added
      end
    end
  end
end
