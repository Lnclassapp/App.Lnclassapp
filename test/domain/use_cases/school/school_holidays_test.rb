require "test_helper"

module UseCases
  module School
    # Pilotage produit, Lot 0 : l'équipe saisit les vacances dans le référentiel ; fin avant début refusée, rien d'écrit.
    class SchoolHolidaysTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 9, 12)
      Clock = Data.define(:now)
      TEAM = Entities::Identity::Actor.new(user_id: 7, role: :team, team_role: "admin")
      TEACHER = Entities::Identity::Actor.new(user_id: 8, role: :teacher)

      class FakeHolidays
        include Ports::School::SchoolHolidayRepository

        attr_reader :stored

        def initialize(stored = [])
          @stored = stored
        end

        def add(holiday:)
          holiday.id = 41
          holiday.public_id = "pub41"
          @stored << holiday
          Shared::Result.success(holiday)
        end

        def remove(public_id:)
          found = @stored.find { |holiday| holiday.public_id == public_id }
          return Shared::Result.failure(:not_found) unless found

          @stored.delete(found)
          Shared::Result.success(found)
        end
      end

      class FakeAudit
        include Ports::Identity::AuditLogPort

        attr_reader :events

        def record(**event) = (@events ||= []) << event
      end

      def build(use_case, holidays: FakeHolidays.new)
        @holidays = holidays
        @audit = FakeAudit.new
        use_case.new(holidays:, audit_log: @audit, transaction: FakeTransaction.new,
                     policy: Policies::School::ManageSchoolHolidaysPolicy.new, clock: Clock.new(NOW))
      end

      def input(starts_on: "2026-12-21", ends_on: "2027-01-03", label: "Noël 2026")
        Dtos::School::SchoolHolidayInput.new(starts_on:, ends_on:, label:)
      end

      test "the team adds a period: stored, audited" do
        result = build(AddSchoolHoliday).call(actor: TEAM, dto: input)

        assert result.success?
        assert_equal [ Date.new(2026, 12, 21), Date.new(2027, 1, 3), "Noël 2026" ],
                     [ result.value.starts_on, result.value.ends_on, result.value.label ]
        assert_equal 1, @holidays.stored.size
        assert_equal [ { action: "school.changed", actor_id: 7, at: NOW, subject_type: "SchoolHoliday", subject_id: 41,
                         metadata: { change: "holiday.added", label: "Noël 2026", starts_on: "2026-12-21", ends_on: "2027-01-03" } } ],
                     @audit.events
      end

      test "an end before the start is refused with the reason, nothing is written" do
        result = build(AddSchoolHoliday).call(actor: TEAM, dto: input(starts_on: "2026-12-21", ends_on: "2026-12-20"))

        assert result.failure?
        assert_equal :invalid, result.code
        assert_equal({ ends_on: [ "La fin ne peut pas précéder le début." ] }, result.errors)
        assert_empty @holidays.stored
        assert_nil @audit.events
      end

      test "a missing label or date is invalid" do
        result = build(AddSchoolHoliday).call(actor: TEAM, dto: input(label: "  ", ends_on: nil))

        assert_equal :invalid, result.code
        assert_equal %i[ends_on label], result.errors.keys.sort
      end

      test "a failure of the repository is returned as is, nothing is audited" do
        holidays = FakeHolidays.new
        holidays.define_singleton_method(:add) { |holiday:| Shared::Result.failure(:conflict) }

        result = build(AddSchoolHoliday, holidays:).call(actor: TEAM, dto: input)

        assert_equal :conflict, result.code
        assert_nil @audit.events
      end

      test "a one-day period is allowed" do
        assert build(AddSchoolHoliday).call(actor: TEAM, dto: input(starts_on: "2026-12-25", ends_on: "2026-12-25")).success?
      end

      test "a non-team actor is refused and nothing is written" do
        [ TEACHER, nil ].each do |actor|
          result = build(AddSchoolHoliday).call(actor:, dto: input)

          assert_equal :forbidden, result.code
          assert_empty @holidays.stored
        end
      end

      test "the team removes a period: audited" do
        holiday = Entities::School::SchoolHoliday.new(id: 41, public_id: "pub41", starts_on: Date.new(2026, 12, 21), ends_on: Date.new(2027, 1, 3), label: "Noël")

        result = build(RemoveSchoolHoliday, holidays: FakeHolidays.new([ holiday ])).call(actor: TEAM, public_id: "pub41")

        assert result.success?
        assert_empty @holidays.stored
        assert_equal "holiday.removed", @audit.events.first.dig(:metadata, :change)
      end

      test "removing an unknown period is not found, a non-team actor is refused" do
        assert_equal :not_found, build(RemoveSchoolHoliday).call(actor: TEAM, public_id: "nope").code
        assert_equal :forbidden, build(RemoveSchoolHoliday).call(actor: TEACHER, public_id: "nope").code
        assert_nil @audit.events
      end
    end
  end
end
