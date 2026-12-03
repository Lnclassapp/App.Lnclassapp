require "test_helper"
require_relative "record_referral_share_test"

module UseCases
  module Identity
    # dashboard-aarrr, Lot C : un partage écrit `share_clicked` avec son canal (sans clé : chaque clic compte) ; un refus n'écrit rien.
    class RecordReferralShareEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 9, 28, 10)
      Base = RecordReferralShareTest

      setup do
        @referrals = Base::FakeReferrals.new
        @schools = Base::FakeSchools.new(Entities::School::School.new(id: 31, status: "active"))
        @event_log = FakeEventLog.new
        @teacher = Entities::Identity::Actor.new(user_id: 7, role: :teacher, school_id: 31)
      end

      def record(actor: @teacher, channel: "whatsapp")
        RecordReferralShare.new(referrals: @referrals, schools: @schools, policy: Policies::Identity::InviteColleaguePolicy.new,
                                clock: Base::Clock.new(NOW), event_log: @event_log).call(actor:, channel:)
      end

      test "chaque clic écrit share_clicked avec son canal, sans clé d'unicité" do
        record(channel: "whatsapp")
        record(channel: "whatsapp")
        record(channel: "copy")

        events = @event_log.named("share_clicked")
        assert_equal %w[whatsapp whatsapp copy], events.map { it.properties["channel"] }
        first = events.first
        assert_equal [ 7, "teacher", 31, nil, NOW ], [ first.user_id, first.role, first.school_id, first.dedup_key, first.occurred_at ]
      end

      test "un canal inconnu, un enseignant sans jeton ou sans établissement actif n'écrit rien" do
        assert_equal :invalid, record(channel: "telegram").code
        assert_equal :forbidden, record(actor: Entities::Identity::Actor.new(user_id: 7, role: :teacher, school_id: nil)).code
        @referrals = Base::FakeReferrals.new(tokens: {})
        assert_equal :forbidden, record.code
        assert_empty @event_log.events
      end

      test "un partage que le dépôt refuse n'écrit rien dans le journal" do
        @referrals.define_singleton_method(:record_share) { |**| Shared::Result.failure(:invalid) }

        assert_equal :invalid, record.code
        assert_empty @event_log.events
      end

      test "un journal qui échoue ne fait pas échouer le partage" do
        @event_log.fail_next!

        assert record.success?
        assert_equal 1, @referrals.shares.size
      end
    end
  end
end
