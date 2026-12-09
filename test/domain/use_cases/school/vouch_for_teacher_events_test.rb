require "test_helper"
require_relative "vouch_for_teacher_test"

module UseCases
  module School
    # dashboard-aarrr, Lot C : se porter garant d'un collègue écrit `referral_signup` (le collègue, source « sponsor », parrain enseignant) ;
    # un collègue déjà parrainé ou une demande déjà traitée n'écrit rien ; un journal en échec ne défait pas la validation.
    class VouchForTeacherEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 9, 28, 12)
      Base = VouchForTeacherTest

      setup do
        @requests = FakeJoinRequests.new(Entities::School::JoinRequest.new(id: 5, public_id: "req-5", teacher_id: 41, school_id: 31, status: "pending",
                                                                          teacher_name: "Awa"),
                                         Entities::School::JoinRequest.new(id: 6, public_id: "req-6", teacher_id: 42, school_id: 31, status: "approved",
                                                                          teacher_name: "Yao"))
        @schools = Base::FakeSchools.new(Entities::School::School.new(id: 31, status: "active"))
        @event_log = FakeEventLog.new
        @sponsor = Entities::Identity::Actor.new(user_id: 7, role: :teacher, school_id: 31)
      end

      def vouch(public_id: "req-5", taken: false)
        VouchForTeacher.new(join_requests: @requests, schools: @schools, referrals: Base::FakeReferrals.new(taken:), audit_log: FakeAuditLog.new,
                            policy: Policies::School::VouchPolicy.new, transaction: FakeTransaction.new, clock: Base::Clock.new(NOW),
                            teacher_materials: FakeTeacherMaterials.new, event_log: @event_log)
                       .call(actor: @sponsor, public_id:)
      end

      test "le parrainage par garant écrit referral_signup pour le collègue rattaché" do
        assert vouch.success?

        event = @event_log.named("referral_signup").sole
        assert_equal [ 41, "teacher", 31, "referral:41", NOW, { "source" => "sponsor", "inviter_role" => "teacher" } ],
                     [ event.user_id, event.role, event.school_id, event.dedup_key, event.occurred_at, event.properties ]
      end

      test "la validation par un garant écrit aussi school_joined via request, une fois" do
        assert vouch.success?

        event = @event_log.named("school_joined").sole
        assert_equal [ 41, "teacher", 31, "school:41:31", { "via" => "request" } ],
                     [ event.user_id, event.role, event.school_id, event.dedup_key, event.properties ]
      end

      test "une demande déjà traitée n'écrit pas school_joined" do
        assert_equal :conflict, vouch(public_id: "req-6").code
        assert_empty @event_log.events
      end

      test "un collègue déjà parrainé, ou une demande déjà traitée, n'écrit rien" do
        assert vouch(taken: true).success?
        assert_equal :conflict, vouch(public_id: "req-6").code
        assert_empty @event_log.named("referral_signup")
      end

      test "un journal qui échoue ne défait pas la validation" do
        @event_log.fail_next!

        assert vouch.success?
      end
    end
  end
end
