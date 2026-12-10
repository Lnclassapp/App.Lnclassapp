require "test_helper"

# ADR-0155 §4.2, §4.3, §7 : le cumul en mémoire, par heure, type et clé ; une écriture groupée, jamais dans la requête.
class Health::CollectorTest < ActiveSupport::TestCase
  # Un magasin qui ne fait que se souvenir de ce qu'on lui donne.
  class RecordingStore
    attr_reader :batches

    def initialize(fail_with: nil)
      @batches = []
      @fail_with = fail_with
    end

    def upsert(rows)
      raise @fail_with if @fail_with

      @batches << rows
      rows.size
    end
  end

  # Un abonné à Rails.error qui garde ce qu'on lui signale.
  class ErrorSpy
    attr_reader :reports

    def initialize = @reports = []

    def report(error, handled:, severity:, context:, source: nil) = @reports << [ error, handled, source ]
  end

  setup do
    @now = Time.utc(2026, 12, 9, 10, 25)
    @store = RecordingStore.new
  end

  def collector(**options) = Health::Collector.new(store: @store, clock: -> { @now }, **options)

  def row(rows, kind, key) = rows.find { it.kind == kind && it.key == key }

  test "requests of the same hour and key add up: count, failures, duration sum, maximum and histogram" do
    c = collector
    c.record_request(key: "catalog/courses#show", ms: 80, failed: false)
    c.record_request(key: "catalog/courses#show", ms: 1800, failed: true)
    c.record_request(key: "catalog/courses#show", ms: 400, failed: false)

    rows = c.drain

    assert_equal 1, rows.size
    sample = rows.first
    assert_equal [ Time.utc(2026, 12, 9, 10), "request", "catalog/courses#show" ], [ sample.hour, sample.kind, sample.key ]
    assert_equal [ 3, 1, 2280, 1800 ], [ sample.count, sample.failures, sample.duration_ms_sum, sample.duration_ms_max ]
    assert_equal [ 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0 ], sample.histogram.counts
  end

  test "another key, another hour or another kind is another row" do
    c = collector
    c.record_request(key: "a#show", ms: 10, failed: false)
    c.record_request(key: "b#show", ms: 10, failed: false)
    c.record_job(key: "a#show", ms: 10, failed: false)
    @now += 1.hour
    c.record_request(key: "a#show", ms: 10, failed: false)

    assert_equal 4, c.drain.size
  end

  test "a job counts its executions, its failures and its duration" do
    c = collector
    c.record_job(key: "Analytics::RollupDailyCountsJob", ms: 12_000, failed: true)

    sample = c.drain.first

    assert_equal [ "job", "Analytics::RollupDailyCountsJob", 1, 1, 12_000, 12_000 ], [ sample.kind, sample.key, sample.count, sample.failures, sample.duration_ms_sum, sample.duration_ms_max ]
    assert_equal 1, sample.histogram.counts.last
  end

  test "an error counts its reports, and as failures those that were not handled; no duration" do
    c = collector
    c.record_error(key: "ActiveRecord::Deadlocked@application.action_dispatch", unhandled: false)
    c.record_error(key: "ActiveRecord::Deadlocked@application.action_dispatch", unhandled: true)

    sample = c.drain.first

    assert_equal [ "error", 2, 1, 0, 0, 0 ], [ sample.kind, sample.count, sample.failures, sample.duration_ms_sum, sample.duration_ms_max, sample.histogram.total ]
  end

  test "health check, Mission Control and Active Storage requests are not measured" do
    c = collector
    %w[rails/health#show mission_control/jobs/jobs#index mission_control/jobs/dashboard#index active_storage/blobs/redirect#show active_storage/disk#show].each do |key|
      c.record_request(key:, ms: 5, failed: false)
    end
    c.record_request(key: "rails/info#index", ms: 5, failed: false)

    assert_equal [ "rails/info#index" ], c.drain.map(&:key)
  end

  test "a key that could be a URL, or that is blank, is dropped and never reaches the table" do
    c = collector
    [ "catalog/courses#show?q=1", "q=1", "", nil, "  " ].each { |key| c.record_request(key:, ms: 5, failed: false) }

    assert_empty c.drain
  end

  test "a key longer than the column is cut at 120 characters, and two keys cut alike are one row" do
    c = collector
    c.record_error(key: "#{'A' * 130}1", unhandled: false)
    c.record_error(key: "#{'A' * 130}2", unhandled: false)

    rows = c.drain

    assert_equal [ "A" * 120 ], rows.map(&:key)
    assert_equal 2, rows.first.count
  end

  test "disabled, it records nothing" do
    c = collector(enabled: -> { false })
    c.record_request(key: "a#show", ms: 10, failed: false)
    c.record_job(key: "A", ms: 10, failed: false)
    c.record_error(key: "E@x", unhandled: true)

    assert_empty c.drain
  end

  test "draining empties the cumul" do
    c = collector
    c.record_request(key: "a#show", ms: 10, failed: false)

    assert_equal 1, c.drain.size
    assert_empty c.drain
  end

  test "threads recording together lose nothing" do
    c = collector
    8.times.map { Thread.new { 500.times { c.record_request(key: "a#show", ms: 10, failed: false) } } }.each(&:join)

    assert_equal 4000, c.drain.first.count
  end

  test "flush hands the rows to the store in one batch, and empties the cumul" do
    c = collector
    c.record_request(key: "a#show", ms: 10, failed: false)
    c.record_job(key: "J", ms: 10, failed: false)

    assert_equal 2, c.flush

    assert_equal 1, @store.batches.size
    assert_equal 2, @store.batches.first.size
    assert_equal 0, c.flush
    assert_equal 1, @store.batches.size
  end

  test "a failed write is rescued and reported as handled, the cumul of that minute is lost, the next one is written" do
    spy = ErrorSpy.new
    Rails.error.subscribe(spy)
    failing = RecordingStore.new(fail_with: ActiveRecord::ConnectionNotEstablished.new("base absente"))
    c = Health::Collector.new(store: failing, clock: -> { @now })
    c.record_request(key: "a#show", ms: 10, failed: false)

    assert_equal 0, c.flush

    error, handled, source = spy.reports.first
    assert_instance_of ActiveRecord::ConnectionNotEstablished, error
    assert_equal [ true, "health.flush" ], [ handled, source ]
    assert_empty c.drain
  ensure
    Rails.error.unsubscribe(spy)
  end

  test "a measure that cannot be recorded never reaches the request: it is reported as handled" do
    spy = ErrorSpy.new
    Rails.error.subscribe(spy)

    assert_nothing_raised { collector.record_request(key: "a#show", ms: "lent", failed: false) }

    assert_equal [ [ TypeError, true, "health.record" ] ], spy.reports.map { |error, handled, source| [ error.class, handled, source ] }
  ensure
    Rails.error.unsubscribe(spy)
  end

  test "a collector that fails every time, wired to Rails.error as in production, answers without looping" do
    failing = Health::Collector.new(store: nil, clock: -> { raise "horloge cassée" })
    counter = Health::ErrorCounter.new(collector: failing)
    Rails.error.subscribe(counter)

    assert_nothing_raised { failing.record_request(key: "a#show", ms: 10, failed: false) }
    assert_nothing_raised { failing.record_job(key: "J", ms: 10, failed: false) }
    assert_nothing_raised { failing.record_error(key: "E@x", unhandled: true) }
  ensure
    Rails.error.unsubscribe(counter)
  end

  test "the flusher is not started without an interval" do
    c = collector
    c.record_request(key: "a#show", ms: 10, failed: false)

    assert_nil c.instance_variable_get(:@flusher)
  end

  test "with an interval the first measure starts one flusher that writes every period, and an exit hook writes the rest" do
    hooks = []
    c = collector(interval: 0.05, exit_hook: ->(&block) { hooks << block })
    c.record_request(key: "a#show", ms: 10, failed: false)
    flusher = c.instance_variable_get(:@flusher)
    c.record_request(key: "a#show", ms: 10, failed: false)

    assert_same flusher, c.instance_variable_get(:@flusher)
    assert_equal 1, hooks.size
    Timeout.timeout(5) { sleep 0.02 while @store.batches.empty? }

    c.record_request(key: "b#show", ms: 10, failed: false)
    hooks.first.call

    assert_not flusher.running?
    assert_equal "b#show", @store.batches.last.first.key
  ensure
    c&.stop
  end

  test "a process that forked restarts its own flusher on its first measure" do
    c = collector(interval: 60, exit_hook: ->(&_block) { })
    c.record_request(key: "a#show", ms: 10, failed: false)
    parent_flusher = c.instance_variable_get(:@flusher)
    c.instance_variable_set(:@flusher_pid, Process.pid + 1) # comme après le fork d'un worker Puma
    c.record_request(key: "a#show", ms: 10, failed: false)

    assert_not_same parent_flusher, c.instance_variable_get(:@flusher)
    assert_equal Process.pid, c.instance_variable_get(:@flusher_pid)
  ensure
    c&.stop
    parent_flusher&.shutdown
  end

  test "stopping a collector that never started is harmless" do
    assert_nil collector.stop
  end

  test "the process collector is one object, and measures nothing in the test environment" do
    assert_same Health::Collector.instance, Health::Collector.instance
    Health::Collector.instance.record_request(key: "a#show", ms: 10, failed: false)

    assert_empty Health::Collector.instance.drain
  end
end
