require "test_helper"

module UseCases
  module Billing
    # Lot E (dashboard-aarrr) : card_cancelled seulement si la carte était activée, au même montant que card_activated.
    class CancelCardEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 4, 2, 9)
      Clock = Data.define(:now)
      TEAM = Entities::Identity::Actor.new(user_id: 7, role: :team, team_role: "admin")

      class FakeCards
        include Ports::Billing::CardRepositoryPort

        def initialize(card) = @card = card
        def find_by_serial(serial:) = @card
        def cancel(card_id:, by_id:, reason:, at:) = Shared::Result.success(@card.with(state: "cancelled", cancel_reason: reason))
      end

      def cancel(state:, event_log:, price_xof: 10_000)
        card = Entities::Billing::ActivationCard.new(id: 5, public_id: "card-pub-1", serial: 21, state:, price_xof:, school_id: 12, student_id: 9)
        CancelCard.new(cards: FakeCards.new(card), audit_log: FakeAuditLog.new, event_log:, transaction: FakeTransaction.new,
                       policy: Policies::Billing::ManageBillingPolicy.new, clock: Clock.new(NOW)).call(actor: TEAM, serial: 21, reason: "erreur")
      end

      test "annuler une carte activée de 10 000 F écrit card_cancelled du même montant" do
        log = FakeEventLog.new
        assert cancel(state: "activated", event_log: log).success?

        event = log.named("card_cancelled").sole
        assert_equal [ "card:card-pub-1:off", { "price_xof" => 10_000 }, NOW, 12 ],
                     [ event.dedup_key, event.properties, event.occurred_at, event.school_id ]
      end

      test "annuler une carte jamais activée n'écrit rien" do
        log = FakeEventLog.new
        assert cancel(state: "issued", event_log: log).success?
        assert_empty log.events
      end

      test "un échec du journal ne fait pas échouer l'annulation" do
        log = FakeEventLog.new
        log.fail_next!
        assert cancel(state: "activated", event_log: log).success?
      end
    end
  end
end
