require "test_helper"
require_relative "register_student_test"

module UseCases
  module Classroom
    # Lot B (dashboard-aarrr) : l'inscription élève écrit signup_completed et classroom_joined (et referral_signup),
    # copie l'origine sur le compte, et un échec du journal ne casse jamais le geste.
    class RegisterStudentEventsTest < ActiveSupport::TestCase
      F = RegisterStudentTest
      NOW = Time.utc(2026, 10, 7, 12)
      VISITOR = "3f2b8c1e-9d4a-4f6b-8a1c-2e5d7b9a0c11".freeze

      class FakeUsers
        attr_reader :origins

        def initialize = @origins = []

        def record_origin(user_id:, source:, campaign:, visitor_id:, seen_at:)
          @origins << { user_id:, source:, campaign:, visitor_id:, seen_at: }
          true
        end
      end

      setup do
        @journal = []
        @log = FakeEventLog.new
        @users = FakeUsers.new
      end

      def register(origin: nil, invite_codes: {}, **attributes)
        school = Entities::School::School.new(id: 3, public_id: "sch-3", name: "Lycée Moderne de Cocody", status: "active")
        level = Entities::Catalog::Level.new(id: 2, slug: "3eme", name: "3ème")
        classroom = Entities::Classroom::Classroom.new(id: 7, public_id: "cls-7", name: "3e 2", school_id: 3, level_id: 2, school_year: "2026-2027",
                                                       link_token: "0a1b2c3d4e5f", join_code: "k7m4q2", teacher_ids: [ 5 ], active_students_count: 12)
        dto = Dtos::Classroom::StudentRegistrationInput.new(
          last_name: "KOUASSI", first_name: "Aya Marie", gender: "female", contact: "07 01 02 03 04", pin: "4821",
          pin_confirmation: "4821", drena_public_id: "drn-1", school_public_id: "sch-3", level_slug: "3eme", classroom_public_id: "cls-7", **attributes
        )
        RegisterStudent.new(
          attributions: F::FakeAttributions.new(@journal, fail: false), invite_codes: F::FakeInviteCodes.new(invite_codes),
          classrooms: F::FakeClassrooms.new(@journal, [ classroom ]), schools: F::FakeSchools.new(school),
          taxonomy: F::FakeTaxonomy.new(level), registrations: F::FakeRegistrations.new(@journal, taken: []),
          memberships: F::FakeMemberships.new(@journal, refuse: false), sessions: F::FakeSessions.new(@journal),
          policy: Policies::Classroom::JoinPolicy.new, transaction: F::JournalTransaction.new(@journal), digest_key: "k" * 32,
          clock: F::Clock.new(NOW), event_log: @log, users: @users
        ).call(actor: nil, dto:, ip: "1.2.3.4", user_agent: "Chrome", origin:)
      end

      def origin(source: "whatsapp") = { source:, campaign: "bac", visitor_id: VISITOR, seen_at: Time.utc(2026, 9, 27) }

      test "signup_completed carries the first-touch source, the campaign and the visitor" do
        result = register(origin:)

        assert result.success?
        event = @log.named("signup_completed").sole
        assert_equal [ "user:41", 41, "student", 3, 7, VISITOR ], [ event.dedup_key, event.user_id, event.role, event.school_id, event.classroom_id, event.visitor_id ]
        assert_equal({ "source" => "whatsapp", "campaign" => "bac", "flow" => "standard" }, event.properties)
      end

      test "the origin is copied on the account" do
        register(origin:)

        assert_equal [ { user_id: 41, source: "whatsapp", campaign: "bac", visitor_id: VISITOR, seen_at: Time.utc(2026, 9, 27) } ], @users.origins
      end

      test "without an origin the sign-up is attributed to direct" do
        register

        assert_equal "direct", @log.named("signup_completed").sole.properties["source"]
        assert_equal "direct", @users.origins.sole[:source]
        assert_nil @users.origins.sole[:visitor_id]
      end

      test "classroom_joined is written once for the new classroom" do
        register(origin:)

        event = @log.named("classroom_joined").sole
        assert_equal [ "join:41:7", 41, 7 ], [ event.dedup_key, event.user_id, event.classroom_id ]
      end

      test "an invitation by a classmate code writes referral_signup" do
        register(origin:, invite_codes: { "k7m4q2zx" => 55 }, link_token: "0a1b2c3d4e5f", invite_code: "k7m4q2zx")

        event = @log.named("referral_signup").sole
        assert_equal [ "referral:41", { "source" => "whatsapp", "inviter_role" => "student" } ], [ event.dedup_key, event.properties ]
      end

      test "no referral_signup without an inviter" do
        register(origin:)

        assert_empty @log.named("referral_signup")
      end

      test "a failing journal never fails the sign-up" do
        @log.fail_next!

        assert register(origin:).success?

        # Le premier fait est perdu et rapporté par le journal (false) ; le geste continue : le second s'écrit, le compte garde son origine.
        assert_empty @log.named("signup_completed")
        assert_equal 1, @log.named("classroom_joined").size
        assert_equal 1, @users.origins.size
      end

      test "a refused sign-up writes no event" do
        register(origin:, contact: "")

        assert_empty @log.events
        assert_empty @users.origins
      end
    end
  end
end
