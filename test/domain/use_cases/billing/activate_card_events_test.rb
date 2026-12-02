require "test_helper"

module UseCases
  module Billing
    # Lot E (dashboard-aarrr) : l'activation d'une carte écrit card_activated au montant figé sur la carte.
    class ActivateCardEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 3, 10, 10)
      Clock = Data.define(:now)
      STUDENT = Entities::Identity::Actor.new(user_id: 9, role: :student)
      CODE = "K7QHM3XP9TRA".freeze

      class FakeCards
        include Ports::Billing::CardRepositoryPort

        def initialize(card) = @card = card
        def lock_by_code(code:) = (@card if @card.code == code)
        def subscribed_until(student_id:) = nil

        def activate(card_id:, student_id:, school_id:, at:)
          Shared::Result.success(@card.with(state: "activated", student_id:, school_id:, activated_at: at))
        end
      end

      class FakeSchools
        def school_id_of_student(student_id:) = 12
      end

      def activate(state: "issued", price_xof: 10_000, event_log: FakeEventLog.new)
        card = Entities::Billing::ActivationCard.new(id: 40, public_id: "card-pub-1", code: CODE, price_xof:, state:,
                                                     valid_until: Entities::Billing::Offer::VALID_UNTIL)
        ActivateCard.new(cards: FakeCards.new(card), schools: FakeSchools.new, audit_log: FakeAuditLog.new, event_log:,
                         transaction: FakeTransaction.new, policy: Policies::Billing::ActivateCardPolicy.new, clock: Clock.new(NOW))
                    .call(actor: STUDENT, raw_code: CODE)
      end

      test "activer une carte de 10 000 F écrit card_activated avec le montant figé de la carte" do
        log = FakeEventLog.new
        assert activate(event_log: log).success?

        event = log.named("card_activated").sole
        assert_equal [ 9, "student", 12, NOW, "card:card-pub-1:on", { "price_xof" => 10_000 } ],
                     [ event.user_id, event.role, event.school_id, event.occurred_at, event.dedup_key, event.properties ]
      end

      test "le montant vient de la carte, pas du tarif courant" do
        log = FakeEventLog.new
        activate(price_xof: 7_500, event_log: log)

        assert_equal 7_500, log.named("card_activated").sole.properties["price_xof"]
      end

      test "une carte offerte à 0 F journalise un montant de 0" do
        log = FakeEventLog.new
        activate(price_xof: 0, event_log: log)

        assert_equal 0, log.named("card_activated").sole.properties["price_xof"]
      end

      test "une carte déjà activée n'écrit rien" do
        log = FakeEventLog.new
        assert activate(state: "activated", event_log: log).failure?
        assert_empty log.events
      end

      test "un échec du journal ne fait pas échouer l'activation" do
        log = FakeEventLog.new
        log.fail_next!

        assert activate(event_log: log).success?
        assert_empty log.events
      end
    end
  end
end
