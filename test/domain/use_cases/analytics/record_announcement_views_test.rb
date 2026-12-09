require "test_helper"

module UseCases
  module Analytics
    # ADR-XXXX-evenements-d-usage-v2 §4.2, §4.3 : la première ouverture d'une annonce s'écrit pour celui qui la lit,
    # une fois par annonce et par lecteur, sans identifiant public dans la clé ni dans les propriétés.
    class RecordAnnouncementViewsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 9, 9)
      Clock = Data.define(:now)
      Card = Data.define(:public_id, :audio, :dismissed) do
        def audio? = audio
        def dismissed? = dismissed
      end

      setup do
        @log = FakeEventLog.new
        @student = Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3)
      end

      def card(public_id = "AnNoUnCe0000001", audio: false, dismissed: false) = Card.new(public_id:, audio:, dismissed:)

      def view(cards, actor: @student)
        RecordAnnouncementViews.new(event_log: @log, policy: Policies::Analytics::RecordOwnUsagePolicy.new, clock: Clock.new(NOW))
                               .call(actor:, cards:)
      end

      test "chaque annonce affichée s'écrit une fois par lecteur, clé ann:<empreinte>, avec la présence d'un audio" do
        assert view([ card("AnNoUnCe0000001", audio: true), card("AnNoUnCe0000002") ]).success?
        assert view([ card("AnNoUnCe0000001", audio: true) ]).success?

        events = @log.named("announcement_viewed")
        assert_equal 2, events.size
        first = events.first
        digest = Digest::SHA256.hexdigest("announcement_viewed:AnNoUnCe0000001:7")
        assert_equal [ 7, "student", 3, "ann:#{digest}", { "has_audio" => true } ],
                     [ first.user_id, first.role, first.school_id, first.dedup_key, first.properties ]
        assert_equal({ "has_audio" => false }, events.last.properties)
        refute_includes first.dedup_key, "AnNoUnCe0000001"
      end

      test "une annonce masquée par le lecteur n'est pas comptée comme ouverte" do
        assert view([ card(dismissed: true) ]).success?

        assert_empty @log.events
      end

      test "chaque rôle lecteur écrit sous son rôle" do
        direction = Entities::Identity::Actor.new(user_id: 8, role: :school_admin, school_id: 3)

        assert view([ card ], actor: direction).success?
        assert_equal "school_admin", @log.named("announcement_viewed").sole.role
      end

      test "un identifiant libre n'est jamais écrit : une chaîne vide ou autre qu'un texte est ignorée" do
        assert view([ card(""), card(nil), card("Jean 0700000000 " * 20) ]).success?

        assert_empty @log.events
      end

      test "un visiteur est refusé et n'écrit rien" do
        assert_equal :forbidden, view([ card ], actor: nil).code
        assert_empty @log.events
      end

      test "un journal qui échoue ne bloque pas la page" do
        @log.fail_next!

        assert view([ card ]).success?
      end
    end
  end
end
