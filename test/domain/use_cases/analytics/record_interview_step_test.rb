require "test_helper"

module UseCases
  module Analytics
    # PRD « Onglet Utilisateurs » : suivi d'entretien : contacté, entretien fait (avec notes), notes seules ; 2 000 caractères au plus ; équipe seule.
    class RecordInterviewStepTest < ActiveSupport::TestCase
      class FakeUsers
        include Ports::Analytics::UserUsageReadPort

        def initialize(known = { "pub-1" => 41 }) = @known = known

        def find(public_id:, today:)
          user_id = @known[public_id]
          user_id && Entities::Analytics::UserUsage.new(public_id:, user_id:, first_name: "Awa", last_name: "Koné", role: "student", contact: nil, school_name: nil,
                                                        classroom_name: nil, other_schools_count: 0, signed_up_on: today, last_active_on: nil,
                                                        last_active_beyond_window: false, active_days_30: 0, exercises_completed: 0, seconds_7: nil,
                                                        seconds_30: nil, app: nil, origin_source: nil, origin_campaign: nil, interview_state: :none)
        end
      end

      class FakeInterviews
        include Ports::Analytics::UserInterviewPort
        attr_reader :saved

        def initialize(existing = nil) = (@existing = existing; @saved = [])
        def find(user_id:) = @existing
        def save(interview:, expected_updated_at: Ports::Analytics::UserInterviewPort::ANY_VERSION) = (@saved << interview; @expected = expected_updated_at; @stale ? nil : interview)
        attr_reader :expected
        def stale! = (@stale = true; self)
      end

      NOW = Time.utc(2026, 12, 10, 14, 5)
      Clock = Struct.new(:now)

      def actor(role = :team) = Entities::Identity::Actor.new(user_id: 9, role:, **(role == :team ? { team_role: "admin" } : {}))

      def run_step(step, notes: nil, interviews: FakeInterviews.new, users: FakeUsers.new, as: actor, public_id: "pub-1", **extra)
        use_case = RecordInterviewStep.new(users:, interviews:, policy: Policies::Analytics::ReadCockpitPolicy.new, clock: Clock.new(NOW))
        use_case.call(actor: as, public_id:, step:, notes:, **extra)
      end

      test "contacted writes the contact date and the actor" do
        interviews = FakeInterviews.new
        result = run_step("contacted", interviews:)

        assert_predicate result, :success?
        saved = interviews.saved.sole
        assert_equal [ 41, NOW, nil, 9 ], [ saved.user_id, saved.contacted_at, saved.interviewed_at, saved.updated_by_id ]
      end

      test "interviewed also keeps the notes when given" do
        interviews = FakeInterviews.new
        run_step("interviewed", notes: "Aime les quiz", interviews:)

        saved = interviews.saved.sole
        assert_equal :interviewed, saved.state
        assert_equal "Aime les quiz", saved.notes
      end

      test "interviewed without notes keeps the existing ones" do
        existing = Entities::Analytics::UserInterview.new(user_id: 41, notes: "avant")
        interviews = FakeInterviews.new(existing)
        run_step("interviewed", notes: "", interviews:)

        assert_equal "avant", interviews.saved.sole.notes
      end

      test "contacted also writes the notes typed in the same form when they differ, and leaves them alone otherwise" do
        interviews = FakeInterviews.new(Entities::Analytics::UserInterview.new(user_id: 41, notes: "avant"))
        run_step("contacted", notes: "Appel prévu mardi", interviews:)
        run_step("contacted", notes: "avant", interviews:)
        run_step("contacted", notes: "", interviews:)

        assert_equal [ "Appel prévu mardi", "avant", "avant" ], interviews.saved.map(&:notes)
      end

      test "the version read at opening is handed to the port; a stale one is a conflict with nothing returned" do
        version = Time.utc(2026, 12, 10, 9)
        interviews = FakeInterviews.new
        run_step("notes", notes: "x", interviews:, expected_updated_at: version)

        assert_equal version, interviews.expected

        result = run_step("notes", notes: "y", interviews: FakeInterviews.new.stale!, expected_updated_at: version)
        assert_equal :conflict, result.code
        assert_equal :conflict, result.errors[:base]
      end

      test "notes writes only the notes" do
        interviews = FakeInterviews.new
        run_step("notes", notes: "Appel à refaire", interviews:)

        saved = interviews.saved.sole
        assert_equal [ :none, "Appel à refaire" ], [ saved.state, saved.notes ]
      end

      test "2 001 characters are refused as invalid and nothing is saved, even with interviewed" do
        interviews = FakeInterviews.new
        result = run_step("interviewed", notes: "a" * 2001, interviews:)

        assert_equal :invalid, result.code
        assert_equal :too_long, result.errors[:notes]
        assert_empty interviews.saved
      end

      test "the notes step without a text is invalid and nothing is saved; an empty text is a wanted erasure" do
        interviews = FakeInterviews.new(Entities::Analytics::UserInterview.new(user_id: 41, notes: "avant"))

        [ nil, [ "x" ], { a: 1 }, 12 ].each { |value| assert_equal :invalid, run_step("notes", notes: value, interviews:).code }
        assert_empty interviews.saved

        assert_predicate run_step("notes", notes: "", interviews:), :success?
        assert_equal "", interviews.saved.sole.notes
      end

      test "2 000 characters are accepted" do
        assert_predicate run_step("notes", notes: "a" * 2000), :success?
      end

      test "an unknown step is invalid" do
        interviews = FakeInterviews.new

        assert_equal :invalid, run_step("deleted", interviews:).code
        assert_equal :invalid, run_step(nil, interviews:).code
        assert_empty interviews.saved
      end

      test "an unknown person is not found" do
        assert_equal :not_found, run_step("contacted", public_id: "nope").code
        assert_equal :not_found, run_step("contacted", public_id: nil).code
      end

      test "anyone outside the team is forbidden and nothing is saved" do
        interviews = FakeInterviews.new
        %i[teacher student school_admin].each { |role| assert_equal :forbidden, run_step("contacted", interviews:, as: actor(role)).code }
        assert_equal :forbidden, run_step("contacted", interviews:, as: nil).code
        assert_empty interviews.saved
      end
    end
  end
end
