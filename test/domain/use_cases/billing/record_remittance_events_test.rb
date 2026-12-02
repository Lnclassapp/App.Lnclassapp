require "test_helper"

module UseCases
  module Billing
    # Lot E (dashboard-aarrr) : un reversement écrit remittance_recorded, clé remit:<id>.
    class RecordRemittanceEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 4, 2, 9)
      Clock = Data.define(:now)
      TEAM = Entities::Identity::Actor.new(user_id: 7, role: :team, team_role: "admin")

      class FakeRemittances
        include Ports::Billing::RemittanceRepositoryPort

        def record(relay_point_id:, amount_xof:, received_at:, reference:, reason:, recorded_by_id:)
          Shared::Result.success(Entities::Billing::Remittance.new(id: 11, relay_point_id:, amount_xof:, received_at:, reference:, reason:, recorded_by_id:))
        end
      end

      class FakeRelayPoints
        include Ports::Billing::RelayPointRepositoryPort

        def find(public_id:) = Entities::Billing::RelayPoint.new(id: 3, public_id:, name: "Point")
      end

      def record(event_log, **attributes)
        dto = Dtos::Billing::RemittanceInput.new({ relay_point_public_id: "pt-1", amount_xof: "10000", reference: "REF-1" }.merge(attributes))
        RecordRemittance.new(remittances: FakeRemittances.new, relay_points: FakeRelayPoints.new, audit_log: FakeAuditLog.new, event_log:,
                             transaction: FakeTransaction.new, policy: Policies::Billing::ManageBillingPolicy.new, clock: Clock.new(NOW))
                        .call(actor: TEAM, dto:)
      end

      test "un reversement écrit remittance_recorded avec son montant" do
        log = FakeEventLog.new
        assert record(log).success?

        event = log.named("remittance_recorded").sole
        assert_equal [ "remit:11", { "amount_xof" => 10_000 }, "team", 7, NOW ],
                     [ event.dedup_key, event.properties, event.role, event.user_id, event.occurred_at ]
      end

      test "un reversement négatif garde son signe" do
        log = FakeEventLog.new
        record(log, amount_xof: "-10000", reason: "erreur de saisie")

        assert_equal(-10_000, log.named("remittance_recorded").sole.properties["amount_xof"])
      end

      test "une saisie refusée n'écrit rien, un échec du journal ne bloque pas" do
        log = FakeEventLog.new
        assert record(log, amount_xof: "abc").failure?
        assert_empty log.events

        log.fail_next!
        assert record(log).success?
      end
    end
  end
end
