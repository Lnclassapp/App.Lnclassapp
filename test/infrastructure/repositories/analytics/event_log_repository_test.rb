require "test_helper"

module Repositories
  module Analytics
    # ADR-XXXX (journal d'événements) §4.4 : ON CONFLICT DO NOTHING, savepoint, échec signalé et rendu false.
    class EventLogRepositoryTest < ActiveSupport::TestCase
      AT = Time.utc(2026, 12, 2, 10)

      setup { @repository = EventLogRepository.new }

      def event(name: "class_created", **overrides)
        Entities::Analytics::Event.new(name:, occurred_at: AT, **overrides)
      end

      test "record writes the event with its Abidjan day" do
        assert @repository.record(event: event(user_id: 5, role: "teacher", school_id: 2, dedup_key: "class:9", properties: { level: "6eme" }))

        row = Orm::AnalyticsEvent.sole
        assert_equal [ "class_created", 5, "teacher", 2, "class:9", { "level" => "6eme" }, false, Date.new(2026, 12, 2) ],
                     row.values_at(:name, :user_id, :role, :school_id, :dedup_key, :properties, :backfilled, :occurred_on)
        assert_equal AT, row.occurred_at
      end

      test "a duplicate (name, dedup_key) is ignored and still true" do
        assert @repository.record(event: event(dedup_key: "class:9"))
        assert @repository.record(event: event(dedup_key: "class:9", user_id: 99))

        assert_equal 1, Orm::AnalyticsEvent.count
        assert_nil Orm::AnalyticsEvent.sole.user_id
      end

      test "the same key under another name is another event, and without key nothing is deduplicated" do
        @repository.record(event: event(dedup_key: "k"))
        @repository.record(event: event(name: "login_succeeded", dedup_key: "k", properties: { kind: "pin" }))
        2.times { @repository.record(event: event(name: "login_succeeded", properties: { kind: "pin" })) }

        assert_equal 4, Orm::AnalyticsEvent.count
      end

      test "an SQL failure returns false, reports it and leaves the surrounding transaction usable" do
        reports = []
        subscriber = Object.new
        subscriber.define_singleton_method(:report) { |error, **options| reports << [ error, options ] }
        Rails.error.subscribe(subscriber)
        # \u0000 is refused by jsonb at the SQL level: without a savepoint the transaction of the test would be aborted.
        failing = event(name: "visit_landed", user_id: 5, dedup_key: "visit:k", properties: { page: "a\u0000b" })

        Orm::AnalyticsEvent.transaction do
          assert_equal false, @repository.record(event: failing)
          assert_equal 0, Orm::AnalyticsEvent.count # the surrounding transaction still answers
          assert @repository.record(event: event)
        end

        assert_equal 1, Orm::AnalyticsEvent.count
        assert_equal 1, reports.size
        assert_equal({ event: "visit_landed", user_id: 5, dedup_key: "visit:k" }, reports.first.last[:context])
      ensure
        Rails.error.unsubscribe(subscriber)
      end

      test "record_many writes all events in one statement and counts only the written ones" do
        events = [ event(dedup_key: "a"), event(dedup_key: "b", backfilled: true), event(name: "login_succeeded", properties: { kind: "pin" }) ]

        assert_equal 3, @repository.record_many(events:)
        # a and b are ignored; the keyless event and c are new
        assert_equal 2, @repository.record_many(events: events + [ event(dedup_key: "c") ])
        assert_equal 0, @repository.record_many(events: [])
        assert_equal [ true ], Orm::AnalyticsEvent.where(dedup_key: "b").pluck(:backfilled)
      end
    end
  end
end
