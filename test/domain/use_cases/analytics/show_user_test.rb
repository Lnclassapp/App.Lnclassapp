require "test_helper"

module UseCases
  module Analytics
    # PRD « la fiche d'une personne » : chiffres, suivi, 30 faits, depuis quand le temps est mesuré ; équipe seule ; inconnu → introuvable.
    class ShowUserTest < ActiveSupport::TestCase
      class FakeUsers
        include Ports::Analytics::UserUsageReadPort
        attr_reader :events_read

        def initialize(usage) = @usage = usage
        def find(public_id:, today:) = (@usage if @usage&.public_id == public_id)
        def recent_events(user_id:, limit: 30) = (@events_read = [ user_id, limit ]; [ { name: "lesson_read", occurred_at: Time.utc(2026, 12, 9) } ])
        def measured_since = Date.new(2026, 12, 1)
      end

      class FakeInterviews
        include Ports::Analytics::UserInterviewPort

        def initialize(interview = nil) = @interview = interview
        def find(user_id:) = @interview
        def save(interview:) = interview
      end

      class FakeNames
        def first_names(ids) = ids.compact.to_h { [ it, "Fatou#{it}" ] }
      end

      USAGE = Entities::Analytics::UserUsage.new(public_id: "pub-1", user_id: 41, first_name: "Awa", last_name: "Koné", role: "student", contact: "0701020304",
                                                 school_name: nil, classroom_name: nil, other_schools_count: 0, signed_up_on: Date.new(2026, 12, 1),
                                                 last_active_on: nil, last_active_beyond_window: false, active_days_30: 0, exercises_completed: 0,
                                                 seconds_7: nil, seconds_30: nil, app: nil, origin_source: nil, origin_campaign: nil, interview_state: :none)

      def actor(role = :team) = Entities::Identity::Actor.new(user_id: 9, role:, **(role == :team ? { team_role: "admin" } : {}))

      def use_case(users: FakeUsers.new(USAGE), interviews: FakeInterviews.new)
        ShowUser.new(users:, interviews:, names: FakeNames.new, policy: Policies::Analytics::ReadCockpitPolicy.new)
      end

      test "it returns the usage, the follow-up, the events, the measure date and the names" do
        interview = Entities::Analytics::UserInterview.new(user_id: 41, contacted_at: Time.utc(2026, 12, 10), updated_by_id: 5)
        users = FakeUsers.new(USAGE)
        result = use_case(users:, interviews: FakeInterviews.new(interview)).call(actor: actor, public_id: "pub-1", today: Date.new(2026, 12, 10))

        assert_predicate result, :success?
        value = result.value
        assert_equal [ USAGE, interview, Date.new(2026, 12, 1), "Fatou5", "Fatou9" ], [ value.usage, value.interview, value.measured_since, value.editor_name, value.viewer_name ]
        assert_equal [ "lesson_read" ], value.events.map { it[:name] }
        assert_equal [ 41, 30 ], users.events_read
      end

      test "an unknown person is not found and no event is read" do
        users = FakeUsers.new(nil)
        result = use_case(users:).call(actor: actor, public_id: "nope", today: Date.new(2026, 12, 10))

        assert_equal :not_found, result.code
        assert_nil users.events_read
      end

      test "outside the team it is forbidden" do
        assert_equal :forbidden, use_case.call(actor: actor(:teacher), public_id: "pub-1", today: Date.new(2026, 12, 10)).code
      end
    end
  end
end
