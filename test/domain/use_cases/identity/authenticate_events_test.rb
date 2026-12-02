require "test_helper"

module UseCases
  module Identity
    # Chantier dashboard-aarrr, Lot A : une connexion réussie écrit login_succeeded, jamais active_day (se connecter n'est pas
    # apprendre) ; un échec, ou une mauvaise coque, n'écrit rien.
    class AuthenticateEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 2, 12)
      Clock = Data.define(:now)

      class Users
        include Ports::Identity::UserRepositoryPort

        def initialize(user) = @user = user
        def authenticate(contact:, pin:) = (@user if pin == "2468")
        def find_by_contact(contact:) = @user
      end

      class Attempts
        include Ports::Identity::LoginAttemptRepositoryPort

        def consecutive_failures(contact:, kind:) = Failures.new(count: 0, last_failed_at: nil)
        def record(**) = nil
      end

      class Sessions
        include Ports::Identity::SessionRepositoryPort

        def create(**) = 7
      end

      class Audit
        include Ports::Identity::AuditLogPort

        def record(**) = nil
      end

      setup do
        @user = Entities::Identity::User.new(id: 1, contact: "0701020304", role: "student")
        @log = FakeEventLog.new
      end

      def authenticate(pin: "2468", event_log: @log, client: nil)
        dto = Dtos::Identity::CredentialsInput.new(contact: "0701020304", pin:, ip: "1.2.3.4", user_agent: "UA", **{ client: }.compact)
        Authenticate.new(users: Users.new(@user), login_attempts: Attempts.new, sessions: Sessions.new, audit_log: Audit.new, digest_key: "key",
                         clock: Clock.new(NOW), event_log:).call(dto:)
      end

      test "une connexion réussie écrit un login_succeeded et aucun active_day" do
        assert_predicate authenticate, :success?

        login = @log.named("login_succeeded").sole
        assert_equal [ 1, "student", { "kind" => "pin" }, NOW ], [ login.user_id, login.role, login.properties, login.occurred_at ]
        assert_empty @log.named("active_day")
      end

      test "un PIN faux n'écrit rien" do
        assert_equal :invalid, authenticate(pin: "0000").code
        assert_empty @log.events
      end

      test "un compte entré dans la coque d'un autre rôle n'ouvre pas de session et n'écrit rien" do
        assert_equal :conflict, authenticate(client: "android_teacher").code
        assert_empty @log.events
      end

      test "une panne du journal ne casse pas la connexion" do
        @log.fail_next!

        assert_predicate authenticate, :success?
      end

      test "sans journal injecté, la connexion réussit comme avant" do
        assert_predicate authenticate(event_log: nil), :success?
      end
    end
  end
end
