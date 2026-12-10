# Budget de 400 ms par bloc de l'onglet « Activité » du Cockpit (chantier cockpit-activite), au volume haut de l'ADR :
# 2 000 établissements x 3 rôles x 366 jours d'agrégats, 150 000 événements du jour, 20 000 faits élèves.
#
#   RAILS_ENV=test bin/rails runner script/perf/cockpit_activite.rb
#
# Tout est inséré en SQL dans une transaction annulée à la fin ; 3 passes par bloc du repository, médiane et max en ms.
raise "RAILS_ENV=test uniquement" unless Rails.env.test?

SCHOOLS = 2_000
DAYS = 366
EVENTS = 150_000
STUDENTS = 20_000
PASSES = 3
TODAY = Time.now.utc.to_date
conn = ActiveRecord::Base.connection
repo = Repositories::Analytics::ActivityReadRepository.new

Rails.logger.level = :warn
ActiveRecord::Base.transaction do
  t0 = Time.now
  drena = Orm::Drena.create!(name: "Mesure #{SecureRandom.hex(3)}")
  conn.execute(<<~SQL.squish)
    INSERT INTO schools (public_id, drena_id, name, school_type, school_code, created_at, updated_at)
    SELECT 'P' || n, #{drena.id}, 'Mesure ' || n, 'public',
           (SELECT string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + ((n / power(31, k)::int) % 31), 1), '' ORDER BY k) FROM generate_series(0, 5) k),
           now(), now()
    FROM generate_series(1, #{SCHOOLS}) n
  SQL
  school_ids = conn.select_values("SELECT id FROM schools WHERE drena_id = #{drena.id} ORDER BY id").map(&:to_i)
  zeros = "ARRAY_FILL(0, ARRAY[24])"
  hourly = "ARRAY(SELECT (d.i * (1 + (:v % 5))) % 40 FROM generate_series(1, 24) d(i))"
  per_school = <<~SQL.squish
    INSERT INTO analytics_daily_actives (day, role, school_id, all_schools, dau, wau, mau, actives_by_hour, signups_by_hour, exercises_by_hour)
    SELECT DATE '#{TODAY}' - d, r.role, s.id, FALSE, (s.id + d) % 90, (s.id + d) % 200, (s.id + d) % 500,
           #{hourly.gsub(":v", "(s.id + d)")}, #{zeros}, #{zeros}
    FROM generate_series(1, #{DAYS}) d, (VALUES ('student'), ('teacher'), ('school_admin')) r(role), schools s
    WHERE s.drena_id = #{drena.id}
  SQL
  conn.execute(per_school)
  conn.execute(<<~SQL.squish)
    INSERT INTO analytics_daily_actives (day, role, school_id, all_schools, dau, wau, mau, actives_by_hour, signups_by_hour, exercises_by_hour)
    SELECT DATE '#{TODAY}' - d, r.role, NULL, TRUE, 90000 + d, 200000 + d, 400000 + d,
           #{hourly.gsub(":v", "d")}, #{zeros}, #{zeros}
    FROM generate_series(1, #{DAYS}) d, (VALUES ('student'), ('teacher'), ('school_admin')) r(role)
  SQL
  conn.execute(<<~SQL.squish)
    INSERT INTO analytics_events (name, user_id, role, school_id, occurred_at, occurred_on, dedup_key)
    SELECT (ARRAY['active_day', 'exercise_completed', 'signup_completed', 'followup_viewed', 'login_succeeded'])[1 + n % 5],
           n % 60000, (ARRAY['student', 'student', 'student', 'teacher', 'school_admin'])[1 + n % 5],
           (ARRAY[#{school_ids.first(50).join(",")}])[1 + n % 50],
           TIMESTAMP '#{TODAY} 00:00:00' + (n % 86400) * interval '1 second', DATE '#{TODAY}', 'perf:' || n
    FROM generate_series(1, #{EVENTS}) n
  SQL
  conn.execute(<<~SQL.squish)
    INSERT INTO analytics_student_facts (user_id, school_id, signed_up_on, signed_up_at, active_offsets)
    SELECT 1000000 + n, (ARRAY[#{school_ids.first(50).join(",")}])[1 + n % 50], DATE '#{TODAY - 40}' + (n % 7), TIMESTAMP '#{TODAY - 40} 08:00:00',
           ARRAY(SELECT o FROM generate_series(1, 30) o WHERE (o * n) % 5 = 0)
    FROM generate_series(1, #{STUDENTS}) n
  SQL
  conn.execute("ANALYZE analytics_daily_actives, analytics_events, analytics_student_facts, schools")
  loaded = { daily_actives: Orm::AnalyticsDailyActive.count, events: Orm::AnalyticsEvent.count, student_facts: Orm::AnalyticsStudentFact.count,
             schools: school_ids.size }
  puts "Volume chargé en #{(Time.now - t0).round} s : #{loaded}"

  school = school_ids.first
  hour = 14
  blocks = {
    "today_counts (tous)" => -> { repo.today_counts(day: TODAY, school_id: nil) },
    "today_counts (1 établissement)" => -> { repo.today_counts(day: TODAY, school_id: school) },
    "counts_at_hour hier" => -> { repo.counts_at_hour(day: TODAY - 1, hour:, school_id: nil) },
    "counts_at_hour J-7" => -> { repo.counts_at_hour(day: TODAY - 7, hour:, school_id: nil) },
    "daily_actives 90 j, tous" => -> { repo.daily_actives(from: TODAY - 89, to: TODAY, roles: Entities::Analytics::ActivityRules::ROLES, school_id: nil) },
    "daily_actives 366 j, tous" => -> { repo.daily_actives(from: TODAY - 365, to: TODAY, roles: Entities::Analytics::ActivityRules::ROLES, school_id: nil) },
    "active_schools 90 j" => -> { repo.active_schools(since: TODAY - 89) },
    "cohort_returns élèves" => -> { repo.cohort_returns(population: :students, from: TODAY - 40, to: TODAY - 34, school_id: nil) }
  }
  puts "Contrôle : #{repo.today_counts(day: TODAY, school_id: nil)}"
  puts format("%-34s %10s %10s", "bloc", "médiane ms", "max ms")
  blocks.each do |name, block|
    times = Array.new(PASSES) do
      start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      ActiveRecord::Base.uncached { block.call } # le runner active le cache de requêtes : sans cela, les passes 2 et 3 mesurent le cache
      ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000).round(1)
    end
    puts format("%-34s %10.1f %10.1f%s", name, times.sort[PASSES / 2], times.max, times.max > 400 ? "  > 400 ms" : "")
  end
  raise ActiveRecord::Rollback
end
puts "Transaction annulée."
