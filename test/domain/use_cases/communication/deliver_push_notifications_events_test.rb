require "test_helper"

module UseCases
  module Communication
    # Lot D (ADR XXXX journal d'événements §4.3) : un envoi livré écrit push_sent ; l'URL de la notification porte la clé d'envoi.
    class DeliverPushNotificationsEventsTest < ActiveSupport::TestCase
      Candidate = Entities::Communication::PushCandidate
      Subscription = Entities::Communication::PushSubscription
      NOON = Time.utc(2026, 11, 18, 12, 30)

      class Candidates
        def initialize(list) = @list = list
        def for(now:, user_ids: nil) = user_ids ? @list.select { user_ids.include?(it.user_id) } : @list
      end

      class Subscriptions
        def initialize(rows) = @rows = rows
        def for_user(user_id:) = @rows.select { it.user_id == user_id }
        def record_success(id:, at:) = true
        def delete(id:) = true
        def record_failure(id:) = 1
        def reset_failures(id:) = true
      end

      class Preferences
        def turned_off?(user_id:) = false
      end

      class Settings
        def automatic_motives = Entities::Communication::PushMotive::ALL.to_set
      end

      class Deliveries
        attr_reader :rows

        def initialize(find_raises: false)
          @rows = []
          @find_raises = find_raises
        end

        def sent?(user_id:, motive:, object_key:) = false
        def sent_count(user_id:, on_date:) = 0

        def record(user_id:, motive:, object_key:, status:, at:)
          @rows << { id: @rows.size + 100, user_id:, motive:, object_key:, status: }
          true
        end

        def find_delivered(user_id:, object_key:)
          raise "base indisponible" if @find_raises

          row = @rows.find { it[:user_id] == user_id && it[:object_key] == object_key && it[:status] == "delivered" }
          row && { id: row[:id], motive: row[:motive] }
        end
      end

      Gateway = Struct.new(:answer, :messages) do
        def deliver(subscription:, message:)
          messages << message
          answer
        end
      end

      def run_pass(answer: :delivered, url: "/", find_raises: false, log: FakeEventLog.new)
        @gateway = Gateway.new(answer, [])
        @deliveries = Deliveries.new(find_raises:)
        candidate = Candidate.new(user_id: 1, motive: "result", object_key: "result:abc", url:, variables: { kind: "medal", material: "SVT" })
        subscription = Subscription.new(id: 10, user_id: 1, endpoint: "https://push.test/1", p256dh: "p", auth: "a")
        @result = DeliverPushNotifications.new(
          candidates: Candidates.new([ candidate ]), subscriptions: Subscriptions.new([ subscription ]), preferences: Preferences.new,
          deliveries: @deliveries, gateway: @gateway, clock: Struct.new(:now).new(NOON), delivery_enabled: true, settings: Settings.new,
          event_log: log
        ).call
        log
      end

      test "un envoi livré écrit push_sent : élève, motif, clé push:<id d'envoi>" do
        event = run_pass.named("push_sent").sole

        assert_equal [ 1, "student", "push:100", { "motive" => "result" }, NOON ], [ event.user_id, event.role, event.dedup_key, event.properties, event.occurred_at ]
      end

      test "un envoi non livré (retry, gone) n'écrit rien" do
        assert_empty run_pass(answer: :retry).events
        assert_empty run_pass(answer: :gone).events
      end

      test "l'URL de la notification porte la clé d'envoi, avant l'ancre, sans donnée personnelle" do
        run_pass(url: "/eleve/classe#devoir-ab")
        assert_equal "/eleve/classe?push=result%3Aabc#devoir-ab", @gateway.messages.sole.url

        run_pass(url: "/exercices/x?a=1")
        assert_equal "/exercices/x?a=1&push=result%3Aabc", @gateway.messages.sole.url
      end

      test "un journal en panne ne casse pas l'envoi : le statut est rendu, l'envoi noté" do
        run_pass(log: FakeEventLog.new.tap(&:fail_next!))

        assert_equal({ "delivered" => 1 }, @result.value)
        assert_equal 1, @deliveries.rows.size
      end

      test "une panne de lecture de l'envoi ne casse pas le passage" do
        log = run_pass(find_raises: true)

        assert_empty log.events
        assert_equal({ "delivered" => 1 }, @result.value)
        assert_equal 1, @deliveries.rows.size
      end
    end
  end
end
