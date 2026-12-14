require "test_helper"

# ADR-0155 §4.5, §7 : la lecture de « Support et santé » tient dans le budget de lecture de l'équipe (p95 ≤ 400 ms, comme le Cockpit) sur 90 jours de
# mesures générés au volume haut (10 × aujourd'hui : ~1,5 M requêtes par jour, une ligne par route nommée et par heure, des jobs, des erreurs ; ~630 000 lignes)
# et 35 000 envois push. Lecture à froid (cache vide), la pire : la page lit sept jours et garde le résultat cinq minutes. Sautée sans PERF=1 (hors CI).
#
# Le jeu est écrit et validé (hors transaction), puis aspiré (VACUUM ANALYZE) comme une base de production ; la table est vidée ensuite.
class Health::OverviewBudgetTest < ActiveSupport::TestCase
  self.use_transactional_tests = false

  BUDGET_MS = 400
  RUNS = 15
  WARMUP = 3
  DAYS = 90
  ROUTES = 250
  JOBS = 40
  ERRORS = 5
  PUSHES = 35_000

  setup do
    skip "test de performance : lancez-le avec PERF=1" unless ENV["PERF"] == "1"
    @student = create_student
    generate_samples
    generate_pushes
    ActiveRecord::Base.connection.execute("VACUUM ANALYZE health_samples")
    ActiveRecord::Base.connection.execute("VACUUM ANALYZE push_deliveries")
  end

  teardown do
    next unless ENV["PERF"] == "1"

    Orm::HealthSample.delete_all
    Orm::Communication::PushDelivery.delete_all
    Orm::User.where(id: @student.id).delete_all
  end

  def connection = ActiveRecord::Base.connection

  def get_keys
    Rails.application.routes.routes.filter_map do |route|
      "#{route.defaults[:controller]}##{route.defaults[:action]}" if route.defaults[:controller] && route.verb.split("|").include?("GET")
    end.uniq
  end

  # 250 routes (les routes GET réelles d'abord : ce sont elles que l'écran garde), 250 requêtes par route et par heure en moyenne.
  def generate_samples
    keys = get_keys.first(ROUTES)
    keys += Array.new(ROUTES - keys.size) { "filler/screens_#{it}#show" }
    quoted = keys.map { connection.quote(it) }.join(", ")
    classes = "100 + (r % 7), 60, 40, 25, 15, 5, 3, 1, 1, 0, 0"
    connection.execute(<<~SQL.squish)
      INSERT INTO health_samples (hour, kind, key, count, failures, duration_ms_sum, duration_ms_max, le_100, le_200, le_300, le_500, le_750, le_1000, le_1500, le_2000, le_3000, le_10000, gt_10000)
      SELECT h, 'request', keys.key, 250 + (r % 7), (r % 3), 60000, 2400, #{classes}
      FROM generate_series(date_trunc('hour', now()) - interval '#{DAYS} days', date_trunc('hour', now()) - interval '1 hour', interval '1 hour') AS h,
           (SELECT key, row_number() OVER () AS r FROM unnest(ARRAY[#{quoted}]::varchar[]) AS key) AS keys
    SQL
    connection.execute(<<~SQL.squish)
      INSERT INTO health_samples (hour, kind, key, count, failures, duration_ms_sum, duration_ms_max, le_100, le_200, le_300, le_500, le_750, le_1000, le_1500, le_2000, le_3000, le_10000, gt_10000)
      SELECT h, 'job', 'Fake::Job' || j, 6, 0, 1200, 400, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0
      FROM generate_series(date_trunc('hour', now()) - interval '#{DAYS} days', date_trunc('hour', now()) - interval '1 hour', interval '1 hour') AS h, generate_series(1, #{JOBS}) AS j
    SQL
    connection.execute(<<~SQL.squish)
      INSERT INTO health_samples (hour, kind, key, count, failures, duration_ms_sum, duration_ms_max, le_100, le_200, le_300, le_500, le_750, le_1000, le_1500, le_2000, le_3000, le_10000, gt_10000)
      SELECT h, 'error', 'Fake::Error' || e || '@application', 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
      FROM generate_series(date_trunc('hour', now()) - interval '#{DAYS} days', date_trunc('hour', now()) - interval '1 hour', interval '1 hour') AS h, generate_series(1, #{ERRORS}) AS e
    SQL
  end

  def generate_pushes
    connection.execute(<<~SQL.squish)
      INSERT INTO push_deliveries (user_id, motive, object_key, sent_at, status)
      SELECT #{@student.id}, 'inactive', 'perf-' || n, now() - (n * interval '#{DAYS * 24 * 3600 / PUSHES} seconds'),
             (ARRAY['delivered', 'delivered', 'delivered', 'retry', 'failed', 'gone', 'disabled'])[1 + (n % 7)]
      FROM generate_series(1, #{PUSHES}) AS n
    SQL
  end

  def p95_ms
    timings = Array.new(WARMUP + RUNS) do
      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      yield
      (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000
    end
    timings.drop(WARMUP).sort[(RUNS * 0.95).ceil - 1]
  end

  test "the overview reads 90 days of samples at the high volume in under 400 ms (p95, cache empty)" do
    since = Time.current.utc.beginning_of_hour - 7.days
    query = Queries::Health::Overview.new(cache: ActiveSupport::Cache::NullStore.new)
    facts = query.call(since:)

    assert_operator Orm::HealthSample.count, :>, 600_000, "the high volume is generated"
    assert_operator facts[:requests], :>, 7 * 24 * ROUTES * 200, "the window holds seven days"
    assert_operator facts[:screens].size, :>, 100, "the screens are the real GET routes"

    p95 = p95_ms { query.call(since:) }
    use_case = UseCases::Health::ReadOverview.new(overview: Repositories::Health::OverviewReadRepository.new(query:), policy: Policies::Analytics::ReadCockpitPolicy.new)
    actor = Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin")
    page = p95_ms { use_case.call(actor:) }

    puts format("\n[PERF] santé, lecture à froid, %d lignes : p95 %6.1f ms (budget %d ms) ; avec les chiffres calculés : p95 %6.1f ms",
                Orm::HealthSample.count, p95, BUDGET_MS, page)
    assert_operator p95, :<=, BUDGET_MS
    assert_operator page, :<=, BUDGET_MS
  end
end
