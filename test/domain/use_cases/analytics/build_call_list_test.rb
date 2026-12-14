require "test_helper"

module UseCases
  module Analytics
    # PRD « 10 à appeler » : tirage du lundi de la semaine en cours, équipe seule.
    class BuildCallListTest < ActiveSupport::TestCase
      Actor = Struct.new(:team) do
        def team? = team
      end

      class FakeUsers
        include Ports::Analytics::UserUsageReadPort

        def call_candidates(role:, today:, per_reason: 50)
          person = ->(id) { Entities::Analytics::UserUsage.new(public_id: "U#{id}", user_id: id, first_name: "A", last_name: "B", role: "student", contact: "0100000000", school_name: nil, classroom_name: nil, other_schools_count: 0, signed_up_on: Date.new(2026, 1, 1), last_active_on: nil, last_active_beyond_window: false, active_days_30: 0, exercises_completed: 0, seconds_7: nil, seconds_30: nil, app: nil, origin_source: nil, origin_campaign: nil, interview_state: :none) }
          { heavy: (1..6).map(&person), new: (7..12).map(&person), dropped: (13..18).map(&person) }
        end
      end

      def call(actor: Actor.new(true), today: Date.new(2026, 12, 10))
        BuildCallList.new(users: FakeUsers.new, policy: Policies::Analytics::ReadCockpitPolicy.new).call(actor:, role: :students, today:)
      end

      test "the team gets ten people drawn for the Monday of the week" do
        value = call.value

        assert_equal Date.new(2026, 12, 7), value.week_monday
        assert_equal 10, value.entries.size
        assert_equal value.entries, call(today: Date.new(2026, 12, 13)).value.entries
      end

      test "anyone else is refused" do
        assert_equal :forbidden, call(actor: Actor.new(false)).code
      end
    end
  end
end
