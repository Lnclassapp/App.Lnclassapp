require "test_helper"

# ADR-0155 §4.3, §7 : un INSERT … ON CONFLICT DO UPDATE additif ; deux écritures sur la même heure s'additionnent ; purge à 90 jours.
class Health::SampleStoreTest < ActiveSupport::TestCase
  setup do
    @hour = Time.utc(2026, 12, 9, 10)
    @store = Health::SampleStore.new
    Orm::HealthSample.columns # le schéma est lu avant de compter les requêtes
  end

  def collector(at: @hour + 25.minutes) = Health::Collector.new(store: @store, clock: -> { at })

  def sample(kind: "request", key: "catalog/courses#show", hour: @hour) = Orm::HealthSample.find_by!(hour:, kind:, key:)

  test "a flush writes one row per hour, kind and key, with every figure" do
    c = collector
    c.record_request(key: "catalog/courses#show", ms: 80, failed: false)
    c.record_request(key: "catalog/courses#show", ms: 1800, failed: true)
    c.record_job(key: "Analytics::RollupDailyCountsJob", ms: 12_000, failed: false)
    c.record_error(key: "ActiveRecord::Deadlocked@application", unhandled: true)

    assert_equal 3, c.flush

    request = sample
    assert_equal [ 2, 1, 1880, 1800 ], [ request.count, request.failures, request.duration_ms_sum, request.duration_ms_max ]
    assert_equal [ 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0 ], %i[le_100 le_200 le_300 le_500 le_750 le_1000 le_1500 le_2000 le_3000 le_10000 gt_10000].map { request[it] }
    assert_equal 1, sample(kind: "job", key: "Analytics::RollupDailyCountsJob").gt_10000
    assert_equal [ 1, 1 ], sample(kind: "error", key: "ActiveRecord::Deadlocked@application").then { [ it.count, it.failures ] }
  end

  test "two collectors flushing the same hour add their counts and histograms, and keep the larger maximum" do
    web = collector
    worker = collector(at: @hour + 40.minutes)
    web.record_request(key: "catalog/courses#show", ms: 90, failed: false)
    web.record_request(key: "catalog/courses#show", ms: 2500, failed: true)
    worker.record_request(key: "catalog/courses#show", ms: 120, failed: false)
    worker.record_request(key: "catalog/courses#show", ms: 700, failed: false)
    worker.record_request(key: "catalog/courses#show", ms: 40, failed: true)

    web.flush
    worker.flush

    merged = sample
    assert_equal [ 5, 2, 3450, 2500 ], [ merged.count, merged.failures, merged.duration_ms_sum, merged.duration_ms_max ]
    assert_equal [ 2, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0 ], %i[le_100 le_200 le_300 le_500 le_750 le_1000 le_1500 le_2000 le_3000 le_10000 gt_10000].map { merged[it] }
    assert_equal 1, Orm::HealthSample.count
  end

  test "the maximum keeps the larger value whichever flush came last" do
    collector.tap { it.record_request(key: "a#show", ms: 3000, failed: false) }.flush
    collector.tap { it.record_request(key: "a#show", ms: 10, failed: false) }.flush

    assert_equal 3000, sample(key: "a#show").duration_ms_max

    collector.tap { it.record_request(key: "a#show", ms: 5000, failed: false) }.flush

    assert_equal 5000, sample(key: "a#show").duration_ms_max
  end

  test "another hour is another row" do
    collector.tap { it.record_request(key: "a#show", ms: 10, failed: false) }.flush
    collector(at: @hour + 1.hour).tap { it.record_request(key: "a#show", ms: 10, failed: false) }.flush

    assert_equal [ 1, 1 ], Orm::HealthSample.order(:hour).pluck(:count)
  end

  test "a batch is a single statement, however many rows it carries" do
    c = collector
    5.times { |n| c.record_request(key: "route#{n}#show", ms: 10, failed: false) }
    rows = c.drain

    assert_queries_count(1) { @store.upsert(rows) }
    assert_queries_count(1) { @store.upsert(rows) }
    assert_equal 2, Orm::HealthSample.find_by!(key: "route0#show").count
  end

  test "an empty batch writes nothing, not even a query" do
    assert_no_queries { assert_equal 0, @store.upsert([]) }
  end

  test "the purge deletes the hours older than 90 days and keeps the others, and says how many" do
    now = Time.utc(2026, 12, 9, 10, 30)
    [ 91.days, 89.days ].each do |age|
      Orm::HealthSample.create!(hour: (now - age).beginning_of_hour, kind: "request", key: "age#{age.in_days.to_i}", count: 1)
    end

    assert_equal 1, @store.purge(now:)
    assert_equal [ "age89" ], Orm::HealthSample.pluck(:key)
    assert_equal 0, @store.purge(now:)
  end
end
