require "test_helper"
require_relative "register_teacher_test"

module UseCases
  module Identity
    # Lot B (dashboard-aarrr) : l'inscription enseignant écrit signup_completed (et referral_signup pour le lien d'un collègue),
    # copie l'origine sur le compte, et un échec du journal ne casse jamais le geste.
    class RegisterTeacherEventsTest < ActiveSupport::TestCase
      F = RegisterTeacherTest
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

      def register(origin: nil, **attributes)
        school = Entities::School::School.new(id: 31, public_id: "sch-lmc", drena_id: 1, name: "Lycée Moderne de Cocody",
                                              school_type: "public", cycle: "both", status: "active")
        taxonomy = F::FakeTaxonomy.new(Entities::Catalog::Material.new(id: 5, slug: "svt", name: "SVT", shortname: "SVT", category: "science"))
        dto = Dtos::Identity::TeacherRegistrationInput.new(
          last_name: "KOUASSI", first_name: "Aya Marie", gender: "female", contact: "05 01 02 03 04", pin: "4821",
          drena_public_id: "drn-abj1", school_public_id: "sch-lmc", material_slug: "svt", **attributes
        )
        RegisterTeacher.new(
          registrations: F::FakeRegistrations.new(@journal), schools: F::FakeSchools.new(@journal, school),
          drenas: F::FakeDrenas.new, invite_links: F::FakeInviteLinks.new, taxonomy:, sessions: F::FakeSessions.new(@journal),
          referrals: F::FakeReferrals.new(@journal), audit_log: F::FakeAudit.new(@journal),
          policy: Policies::Identity::RegisterTeacherPolicy.new, transaction: F::JournalTransaction.new(@journal), digest_key: "k" * 32,
          clock: F::Clock.new(NOW), teacher_materials: F::FakeTeacherMaterials.new(@journal), event_log: @log, users: @users
        ).call(actor: nil, dto:, ip: "1.2.3.4", user_agent: "Chrome", origin:)
      end

      def origin = { source: "facebook", campaign: nil, visitor_id: VISITOR, seen_at: Time.utc(2026, 9, 27) }

      test "signup_completed carries the first-touch source and the flow" do
        assert register(origin:).success?

        event = @log.named("signup_completed").sole
        assert_equal [ "user:41", 41, "teacher", 31, VISITOR ], [ event.dedup_key, event.user_id, event.role, event.school_id, event.visitor_id ]
        assert_equal({ "source" => "facebook", "campaign" => nil, "flow" => "standard" }, event.properties)
        assert_empty @log.named("referral_signup")
      end

      test "the origin is copied on the account, direct without a cookie" do
        register(origin:)
        register

        assert_equal [ "facebook", "direct" ], @users.origins.map { it[:source] }
      end

      test "the invite link of a colleague also writes referral_signup" do
        register(origin:, invite_token: "0a1b2c3d4e5f")

        event = @log.named("referral_signup").sole
        assert_equal [ "referral:41", { "source" => "facebook", "inviter_role" => "teacher" } ], [ event.dedup_key, event.properties ]
      end

      test "a failing journal never fails the sign-up" do
        @log.fail_next!

        assert register(origin:).success?
      end

      test "a refused sign-up writes no event" do
        register(origin:, material_slug: "inconnue")

        assert_empty @log.events
        assert_empty @users.origins
      end
    end
  end
end
