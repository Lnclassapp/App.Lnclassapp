require "test_helper"

module Entities
  module Health
    # ADR-0155 §4.2, §4.4 : les chiffres de l'écran « Support et santé » à partir des mesures lues. Un écran n'est classé qu'à partir de
    # 50 requêtes GET ; « sous 1,5 s » se décide sur l'histogramme (exact), le p95 est interpolé ; le cumul nocturne est « OK » ou en retard.
    class OverviewTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 9, 10, 30)
      SINCE = Time.utc(2026, 12, 2, 10)

      # `fast` requêtes à 50 ms, `mid` à 1 200 ms, `slow` à 2 000 ms.
      def screen(key, fast: 0, slow: 0, mid: 0)
        histogram = LatencyHistogram.new
        fast.times { histogram.add(50) }
        mid.times { histogram.add(1200) }
        slow.times { histogram.add(2000) }
        { key:, histogram: }
      end

      def overview(**facts)
        Overview.new(now: NOW, since: SINCE, first_sample_at: Time.utc(2026, 12, 4, 8), screens: [], requests: 0, server_errors: 0,
                     failed_jobs: [], push: {}, nightly_day: nil, nightly_run_failed: nil, **facts)
      end

      test "the constants say the thresholds: 1.5 s for the 95th percentile, 50 requests, five slowest screens" do
        assert_equal [ 1500, 0.95, 50, 5 ], [ Overview::SCREEN_BUDGET_MS, Overview::PERCENTILE, Overview::MIN_SCREEN_REQUESTS, Overview::SLOWEST_SHOWN ]
        assert_includes LatencyHistogram::BOUNDS_MS, Overview::SCREEN_BUDGET_MS
      end

      test "a screen with 49 requests is not counted, one with 50 is" do
        read = overview(screens: [ screen("a#show", fast: 49), screen("b#show", fast: 50) ])

        assert_equal %w[b#show], read.counted_screens.map(&:key)
        assert_equal 50, read.counted_screens.first.requests
      end

      test "a screen is under the budget when at least 95 percent of its requests last 1.5 s or less, exactly" do
        at_limit = screen("limit#show", fast: 95, slow: 5)
        over = screen("over#show", fast: 94, slow: 6)
        read = overview(screens: [ at_limit, over ])

        by_key = read.counted_screens.index_by(&:key)
        assert_equal [ true, false ], [ by_key["limit#show"].within_budget?, by_key["over#show"].within_budget? ]
        assert_in_delta 0.95, by_key["limit#show"].share_under_budget
        assert_in_delta 0.94, by_key["over#show"].share_under_budget
        assert_operator by_key["limit#show"].p95, :<=, 1500
        assert_operator by_key["over#show"].p95, :>, 1500
      end

      test "the p95 of a screen is interpolated in its class, and the screens are sorted slowest first, then busiest, then by key" do
        read = overview(screens: [ screen("fast#show", fast: 100), screen("slow_b#show", slow: 60), screen("slow_a#show", slow: 60),
                                   screen("slow_c#show", slow: 80) ])

        assert_equal %w[slow_c#show slow_a#show slow_b#show fast#show], read.counted_screens.map(&:key)
        assert_in_delta 95.0, read.counted_screens.last.p95 # rang 95 sur 100 dans ]0, 100]
        assert_in_delta 1975.0, read.counted_screens.find { it.key == "slow_a#show" }.p95 # rang 57 sur 60 dans ]1500, 2000]
      end

      test "the slowest screens are the five first of the list" do
        read = overview(screens: Array.new(7) { screen("s#{it}#show", fast: 60 + it) })

        assert_equal 5, read.slowest.size
        assert_equal read.counted_screens.first(5), read.slowest
      end

      test "the tile counts the screens within the budget among the counted ones" do
        read = overview(screens: [ screen("a#show", fast: 100), screen("b#show", fast: 100), screen("c#show", slow: 100), screen("d#show", fast: 10) ])

        assert_equal [ 2, 3 ], [ read.within_budget_count, read.counted_screens.size ]
        assert_in_delta 66.667, read.within_budget_percent, 0.001
      end

      test "without any counted screen there is no share, not 0 or 100 percent" do
        read = overview(screens: [ screen("a#show", fast: 10) ])

        assert_nil read.within_budget_percent
        assert_equal [], read.counted_screens
        assert_equal [], read.slowest
      end

      test "the server error rate is the share of the requests of every method, nil without a request" do
        assert_in_delta 0.3, overview(requests: 1000, server_errors: 3).server_error_percent
        assert_nil overview(requests: 0).server_error_percent
        assert_equal 0.0, overview(requests: 10, server_errors: 0).server_error_percent
      end

      test "the failed tasks are listed by class, the biggest first, and summed" do
        read = overview(failed_jobs: [ { class_name: "B", count: 1 }, { class_name: "A", count: 3 }, { class_name: "C", count: 1 } ])

        assert_equal [ "A", "B", "C" ], read.failed_jobs.map { it[:class_name] }
        assert_equal 5, read.failed_jobs_total
        assert_equal 0, overview.failed_jobs_total
      end

      test "pushes delivered count delivered over delivered, retry, failed and gone; disabled and not configured do not count" do
        read = overview(push: { "delivered" => 96, "retry" => 1, "failed" => 2, "gone" => 1, "disabled" => 50, "not_configured" => 7 })

        assert_in_delta 96.0, read.push_delivered_percent
        assert_equal 100, read.push_attempted
        assert_equal 4, read.push_failed
      end

      test "without any push attempt there is no rate" do
        read = overview(push: { "disabled" => 4 })

        assert_nil read.push_delivered_percent
        assert_equal [ 0, 0 ], [ read.push_attempted, read.push_failed ]
        assert_nil overview.push_delivered_percent
      end

      test "the nightly rollup is OK when yesterday is rolled up and the last run did not fail" do
        read = overview(nightly_day: Date.new(2026, 12, 8), nightly_run_failed: false)

        assert_equal :ok, read.nightly_status
        assert_equal 0, read.nightly_late_days
      end

      test "a rollup that has no run recorded is OK as long as yesterday is rolled up" do
        assert_equal :ok, overview(nightly_day: Date.new(2026, 12, 8), nightly_run_failed: nil).nightly_status
      end

      test "the nightly rollup is late by the number of days since the expected day" do
        read = overview(nightly_day: Date.new(2026, 12, 6), nightly_run_failed: false)

        assert_equal :late, read.nightly_status
        assert_equal 2, read.nightly_late_days
      end

      test "a rollup up to date whose last run failed says so" do
        read = overview(nightly_day: Date.new(2026, 12, 8), nightly_run_failed: true)

        assert_equal :failed, read.nightly_status
        assert_equal 0, read.nightly_late_days
      end

      test "a late rollup is late even when its last run failed" do
        assert_equal :late, overview(nightly_day: Date.new(2026, 12, 7), nightly_run_failed: true).nightly_status
      end

      test "without any rolled up day the status is unknown, not late" do
        read = overview(nightly_day: nil)

        assert_equal :unknown, read.nightly_status
        assert_nil read.nightly_late_days
      end

      test "the rollup of last night is only expected from 2 am: before, the day before yesterday is enough" do
        early = Overview.new(now: Time.utc(2026, 12, 9, 1, 30), since: SINCE, first_sample_at: nil, screens: [], requests: 0, server_errors: 0,
                             failed_jobs: [], push: {}, nightly_day: Date.new(2026, 12, 7), nightly_run_failed: false)
        late = Overview.new(now: Time.utc(2026, 12, 9, 2, 0), since: SINCE, first_sample_at: nil, screens: [], requests: 0, server_errors: 0,
                            failed_jobs: [], push: {}, nightly_day: Date.new(2026, 12, 7), nightly_run_failed: false)

        assert_equal :ok, early.nightly_status
        assert_equal :late, late.nightly_status
      end

      test "the list to treat holds the failed tasks by class, then the nightly rollup when it is late or failed" do
        read = overview(failed_jobs: [ { class_name: "A", count: 2 } ], nightly_day: Date.new(2026, 12, 6), nightly_run_failed: false)

        assert_equal [ { kind: :failed_jobs, class_name: "A", count: 2 }, { kind: :nightly_late, days: 2 } ], read.to_treat
        assert_equal [ { kind: :nightly_failed } ], overview(nightly_day: Date.new(2026, 12, 8), nightly_run_failed: true).to_treat
        assert_equal [], overview(nightly_day: Date.new(2026, 12, 8), nightly_run_failed: false).to_treat
        assert_equal [], overview.to_treat
      end

      test "a read is measured when at least one request was recorded in the window" do
        assert overview(requests: 1).measured?
        assert_not overview.measured?
      end

      test "it keeps the window start and the date the measure began" do
        read = overview

        assert_equal SINCE, read.since
        assert_equal Time.utc(2026, 12, 4, 8), read.first_sample_at
      end
    end
  end
end
