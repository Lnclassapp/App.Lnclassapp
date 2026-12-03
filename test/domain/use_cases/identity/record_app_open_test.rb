require "test_helper"

module UseCases
  module Identity
    # ADR-0082 §4.3, CA-10: an opening from the installed app's icon dates the actor's own account at the server's
    # time. A storage failure never raises: it is reported as handled, and the caller carries on.
    # ADR-0084 §4.6, CA-5: the channel (:pwa by default, or :android) is passed on to the port.
    class RecordAppOpenTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 10, 7, 8, 15)
      Clock = Data.define(:now)
      # The storage failure the delivery layer declares recoverable (ActiveRecord::ActiveRecordError in production).
      Unavailable = Class.new(StandardError)

      class FakeUsers
        include Ports::Identity::UserRepositoryPort

        attr_reader :openings

        def initialize(failure: nil)
          @failure = failure
          @openings = []
        end

        def mark_app_opened(user_id:, at:, channel: :pwa)
          raise @failure if @failure

          @openings << [ user_id, at, channel ]
          true
        end
      end

      class FakeReporter
        attr_reader :reports

        def initialize = @reports = []
        def report(error, **options) = @reports << [ error, options ]
      end

      setup do
        @users = FakeUsers.new
        @reporter = FakeReporter.new
        @log = FakeEventLog.new
      end

      def record(actor: Entities::Identity::Actor.new(user_id: 7, role: :student), users: @users, **channel)
        RecordAppOpen.new(users:, policy: Policies::Identity::RecordAppOpenPolicy.new, clock: Clock.new(NOW),
                          reporter: @reporter, recoverable: Unavailable, event_log: @log).call(actor:, **channel)
      end

      # Lot D (dashboard-aarrr, ADR XXXX §4.3) : app_opened, une fois par compte, canal et jour.
      test "an opening writes one app_opened per account, channel and day, with the channel name of the journal" do
        record(actor: Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3))
        record(actor: Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3))
        record(actor: Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3), channel: :android)

        pwa, android = @log.named("app_opened")
        assert_equal 2, @log.named("app_opened").size
        assert_equal [ 7, "student", 3, "open:7:app:2026-10-07", { "channel" => "app" } ], [ pwa.user_id, pwa.role, pwa.school_id, pwa.dedup_key, pwa.properties ]
        assert_equal [ "open:7:android:2026-10-07", { "channel" => "android" } ], [ android.dedup_key, android.properties ]
      end

      test "a refusal or a storage failure writes no app_opened, and a failing journal changes nothing" do
        record(actor: Entities::Identity::Actor.new(user_id: 8, role: :team, team_role: "admin"))
        record(users: FakeUsers.new(failure: Unavailable.new("base indisponible")))
        assert_empty @log.events

        @log.fail_next!
        assert record.value
      end

      test "a direction, a team member or no actor is refused: nothing is dated, and a refusal is not reported" do
        [ Entities::Identity::Actor.new(user_id: 8, role: :school_admin, school_id: 3),
          Entities::Identity::Actor.new(user_id: 9, role: :team, team_role: "admin"), nil ].each do |actor|
          assert_equal :forbidden, record(actor:).code, actor&.role.inspect
          assert_equal :forbidden, record(actor:, channel: :android).code, actor&.role.inspect
        end

        assert_empty @users.openings
        assert_empty @reporter.reports
      end

      test "dates the actor's own account at the clock's time, on the installed web app's channel by default" do
        result = record

        assert result.success?
        assert result.value
        assert_equal [ [ 7, NOW, :pwa ] ], @users.openings
        assert_empty @reporter.reports
      end

      test "a teacher's opening is dated the same way, on their own account only" do
        assert record(actor: Entities::Identity::Actor.new(user_id: 12, role: :teacher, school_id: 3)).success?

        assert_equal [ [ 12, NOW, :pwa ] ], @users.openings
      end

      test "CA-5: an opening from the Android app is dated on the :android channel" do
        result = record(channel: :android)

        assert result.success?
        assert result.value
        assert_equal [ [ 7, NOW, :android ] ], @users.openings
        assert_empty @reporter.reports
      end

      test "the :pwa channel can be named explicitly" do
        assert record(channel: :pwa).success?

        assert_equal [ [ 7, NOW, :pwa ] ], @users.openings
      end

      test "a storage failure never raises: nothing is dated, the error is reported as handled, with the account" do
        error = Unavailable.new("base indisponible")

        result = record(users: FakeUsers.new(failure: error), channel: :android)

        assert result.success?
        assert_not result.value
        assert_equal [ [ error, { handled: true, context: { user_id: 7 } } ] ], @reporter.reports
      end

      test "any other error is a bug, not a storage failure: it is neither swallowed nor reported" do
        error = NoMethodError.new("undefined method for nil")

        assert_raises(NoMethodError) { record(users: FakeUsers.new(failure: error)) }
        assert_empty @reporter.reports
      end
    end
  end
end
