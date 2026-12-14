require "test_helper"

module Queries
  module Health
    # ADR-0155 §4.4 : sept jours de `health_samples` par (kind, hour), `push_deliveries` par sent_at, les tâches en échec par classe, le cumul
    # nocturne (dernière exécution et dernier jour agrégé) ; un écran est un écran servi en GET ; une requête SQL par source, mise en cache 5 minutes.
    class OverviewTest < ActiveSupport::TestCase
      SINCE = Time.utc(2026, 12, 2, 10)
      HOUR = Time.utc(2026, 12, 8, 14)
      GET_KEY = "teams/cockpit/features#show".freeze
      POST_KEY = "identity/sessions#create".freeze
      HISTOGRAM = %i[le_100 le_200 le_300 le_500 le_750 le_1000 le_1500 le_2000 le_3000 le_10000 gt_10000].freeze

      def query(cache: ActiveSupport::Cache::NullStore.new, **) = Overview.new(cache:, **)

      def sample(key, kind: "request", hour: HOUR, count: nil, failures: 0, histogram: {}, **attributes)
        total = count || histogram.values.sum
        Orm::HealthSample.create!(hour:, kind:, key:, count: total, failures:, **histogram, **attributes)
      end

      def failed_job(class_name)
        now = Time.current
        id = Orm::HealthSample.connection.select_value(<<~SQL.squish)
          INSERT INTO solid_queue_jobs (queue_name, class_name, arguments, priority, created_at, updated_at)
          VALUES ('default', #{Orm::HealthSample.connection.quote(class_name)}, '{}', 0, '#{now.utc.to_fs(:db)}', '#{now.utc.to_fs(:db)}') RETURNING id
        SQL
        Orm::HealthSample.connection.execute("INSERT INTO solid_queue_failed_executions (job_id, error, created_at) VALUES (#{id}, 'boom', '#{now.utc.to_fs(:db)}')")
      end

      test "the screens are the keys with a GET route, their histograms summed over the hours of the window" do
        sample(GET_KEY, histogram: { le_100: 30, le_1000: 5 })
        sample(GET_KEY, hour: HOUR + 1.hour, histogram: { le_100: 20, gt_10000: 1 })

        facts = query.call(since: SINCE)

        assert_equal [ GET_KEY ], facts[:screens].map { it[:key] }
        histogram = facts[:screens].first[:histogram]
        assert_kind_of Entities::Health::LatencyHistogram, histogram
        assert_equal [ 50, 0, 0, 0, 0, 5, 0, 0, 0, 0, 1 ], histogram.counts
      end

      test "a key that is not served in GET, or that has no route any more, is not a screen, but its requests and errors still count" do
        sample(GET_KEY, failures: 1, histogram: { le_100: 9 })
        sample(POST_KEY, failures: 2, histogram: { le_100: 18 })
        sample("gone/controller#index", failures: 0, histogram: { le_100: 3 })

        facts = query.call(since: SINCE)

        assert_equal [ GET_KEY ], facts[:screens].map { it[:key] }
        assert_equal [ 30, 3 ], facts.values_at(:requests, :server_errors)
      end

      test "jobs and errors are not requests" do
        sample("Analytics::RollupDailyCountsJob", kind: "job", count: 100, failures: 4)
        sample("ActiveRecord::Deadlocked@application", kind: "error", count: 100, failures: 4)

        facts = query.call(since: SINCE)

        assert_equal [ 0, 0, [] ], [ facts[:requests], facts[:server_errors], facts[:screens] ]
      end

      test "an hour before the window is not read, the first hour of the window is" do
        sample(GET_KEY, hour: SINCE - 1.hour, histogram: { le_100: 7 })
        sample(GET_KEY, hour: SINCE, histogram: { le_100: 2 })

        facts = query.call(since: SINCE)

        assert_equal 2, facts[:requests]
        assert_equal [ 2 ], facts[:screens].map { it[:histogram].total }
      end

      test "the first sample is the oldest hour of the whole table, the window or not; nil without any sample" do
        assert_nil query.call(since: SINCE)[:first_sample_at]
        sample(GET_KEY, hour: Time.utc(2026, 10, 1, 3), histogram: { le_100: 1 })
        sample("Some::Job", kind: "job", hour: Time.utc(2026, 9, 1, 3), count: 1)

        assert_equal Time.utc(2026, 9, 1, 3), query.call(since: SINCE)[:first_sample_at]
      end

      test "the pushes since the window start are counted by status" do
        create_push_delivery(status: "delivered", sent_at: HOUR)
        create_push_delivery(status: "delivered", sent_at: HOUR + 1.hour)
        create_push_delivery(status: "gone", sent_at: SINCE)
        create_push_delivery(status: "failed", sent_at: SINCE - 1.second)

        assert_equal({ "delivered" => 2, "gone" => 1 }, query.call(since: SINCE)[:push])
      end

      test "the failed tasks waiting in Mission Control are counted by class, whatever their age" do
        failed_job("Analytics::RollupDailyCountsJob")
        failed_job("Communication::SendPushJob")
        failed_job("Communication::SendPushJob")

        facts = query.call(since: SINCE)

        assert_equal [ { class_name: "Communication::SendPushJob", count: 2 }, { class_name: "Analytics::RollupDailyCountsJob", count: 1 } ],
                     facts[:failed_jobs].sort_by { -it[:count] }
      end

      test "the nightly rollup is the last aggregated day and whether the last run of the window failed" do
        Orm::AnalyticsDailyCount.create!(day: Date.new(2026, 12, 6), name: "active_day")
        Orm::AnalyticsDailyCount.create!(day: Date.new(2026, 12, 8), name: "active_day")
        sample("Analytics::RollupDailyCountsJob", kind: "job", hour: Time.utc(2026, 12, 7, 1), count: 1, failures: 1)
        sample("Analytics::RollupDailyCountsJob", kind: "job", hour: Time.utc(2026, 12, 8, 1), count: 1, failures: 0)
        sample("Other::Job", kind: "job", hour: Time.utc(2026, 12, 9, 1), count: 1, failures: 1)

        facts = query.call(since: SINCE)

        assert_equal Date.new(2026, 12, 8), facts[:nightly_day]
        assert_equal false, facts[:nightly_run_failed]
      end

      test "a last run that failed is reported, no run in the window is nil, no rolled up day is nil" do
        assert_equal [ nil, nil ], query.call(since: SINCE).values_at(:nightly_day, :nightly_run_failed)
        sample("Analytics::RollupDailyCountsJob", kind: "job", hour: Time.utc(2026, 12, 8, 1), count: 2, failures: 1)

        assert_equal true, query.call(since: SINCE)[:nightly_run_failed]
      end

      test "a cold read takes six queries at most, and a read within five minutes takes none" do
        sample(GET_KEY, histogram: { le_100: 9 })
        cache = ActiveSupport::Cache::MemoryStore.new
        Orm::HealthSample.columns

        statements = capture_sql { query(cache:).call(since: SINCE) }
        assert_operator statements.size, :<=, 6, statements.join("\n")

        assert_empty capture_sql { query(cache:).call(since: SINCE) }
      end

      test "the cache keeps the figures for five minutes, and a window that starts another hour is another entry" do
        cache = ActiveSupport::Cache::MemoryStore.new
        sample(GET_KEY, histogram: { le_100: 9 })
        first = query(cache:).call(since: SINCE)
        sample(GET_KEY, hour: HOUR + 1.hour, histogram: { le_100: 1 })

        assert_equal 9, query(cache:).call(since: SINCE)[:requests]
        assert_equal 10, query(cache:).call(since: SINCE - 1.hour)[:requests]
        travel 6.minutes
        assert_equal 10, query(cache:).call(since: SINCE)[:requests]
        assert_equal 9, first[:requests]
      end

      test "the facts carry nothing personal: only route keys, class names, counts and dates" do
        sample(GET_KEY, histogram: { le_100: 9 })
        create_push_delivery
        failed_job("Communication::SendPushJob")

        facts = query.call(since: SINCE)

        assert_equal %i[failed_jobs first_sample_at nightly_day nightly_run_failed push requests screens server_errors], facts.keys.sort
        assert_equal %w[class_name count], facts[:failed_jobs].first.keys.map(&:to_s).sort
      end

      private

      def capture_sql
        statements = []
        counter = ->(*, payload) { statements << payload[:sql] unless payload[:name] == "SCHEMA" || payload[:cached] || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/) }
        ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { yield }
        statements
      end
    end
  end
end
