require "test_helper"

# Cockpit « Activité » : Lot 0, l'onglet est réservé à l'équipe (404 sinon) et se montre courant dans la barre ;
# Lot C, rétention à J+n ; Lot B, Aujourd'hui (journal du jour, hier et J-7 à la même heure) et Actifs sur la période (agrégats), filtres, paramètres hostiles, budget.
class Teams::Cockpit::ActivitiesControllerTest < ActionDispatch::IntegrationTest
  test "a school admin, a teacher and a student receive a 404, a visitor is sent to log in" do
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_in_as user
      get team_dashboard_activity_path

      assert_response :not_found, user.role
      sign_out
    end
    get team_dashboard_activity_path

    assert_redirected_to new_session_path
  end

  test "a team member sees the title and the tab Activité as the current one" do
    sign_in_as create_team_member

    get team_dashboard_activity_path

    assert_response :success
    assert_equal "/teams/dashboard/activity", team_dashboard_activity_path
    assert_select "main h1", "Activité"
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page]", 1
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page][href='#{team_dashboard_activity_path}']", text: "Activité"
  end
  TODAY = Date.new(2026, 12, 10)
  NBSP = " "

  def with_member
    travel_to Time.utc(2026, 12, 10, 14, 20)
    sign_in_as create_team_member
  end

  def aggregate(day, role = "student", school_id: nil, **values)
    series = ->(from_hour, value) { Array.new(24) { |hour| hour >= from_hour ? value : 0 } }
    hourly = values.delete(:hourly) || {}
    Orm::AnalyticsDailyActive.create!(day:, role:, school_id:, all_schools: school_id.nil?,
                                      actives_by_hour: series.(*hourly.fetch(:actives, [ 0, 0 ])),
                                      signups_by_hour: series.(*hourly.fetch(:signups, [ 0, 0 ])),
                                      exercises_by_hour: series.(*hourly.fetch(:exercises, [ 0, 0 ])), **values)
  end

  def tile(label) = css_select("li").find { it.at_css("p")&.text&.strip == label }

  def tile_text(label) = tile(label)&.text&.gsub(/\s+/, " ")&.strip

  def section(id) = css_select("section[aria-labelledby='#{id}']").first

  def thirty_days(role: "student", school_id: nil, **)
    (1..30).each { |back| aggregate(TODAY - back, role, school_id:, dau: 10 + back, wau: 50 + back, mau: 100 + back, **) }
  end

  test "today counts the active accounts of each role from the journal, without any nightly aggregate" do
    with_member
    [ 1, 2, 3 ].each { log_event("active_day", at: TODAY, user_id: it) }
    log_event("active_day", at: Time.utc(2026, 12, 10, 3), user_id: 1)
    log_event("followup_viewed", at: TODAY, user_id: 50, role: "teacher")
    log_event("login_succeeded", at: TODAY, user_id: 70, role: "school_admin")

    get team_dashboard_activity_path

    assert_response :success
    assert_select "h2#activity-today", "Aujourd'hui"
    assert_match(/Élèves actifs 3/, tile_text("Élèves actifs"))
    assert_match(/Enseignants actifs 1/, tile_text("Enseignants actifs"))
    assert_match(/Directions actives 1/, tile_text("Directions actives"))
  end

  test "signups and completed exercises of the day" do
    with_member
    log_signup(11, at: TODAY, role: "student")
    log_signup(12, at: TODAY, role: "student")
    log_signup(13, at: TODAY, role: "teacher")
    4.times { log_event("exercise_completed", at: TODAY, user_id: 11) }

    get team_dashboard_activity_path

    assert_match(/Inscriptions 3/, tile_text("Inscriptions"))
    assert_match(/Exercices terminés 4/, tile_text("Exercices terminés"))
  end

  test "an empty day shows a measured zero" do
    with_member

    get team_dashboard_activity_path

    assert_match(/Élèves actifs 0/, tile_text("Élèves actifs"))
  end

  test "yesterday and last week are compared at the current hour of Abidjan, with the variation in text" do
    with_member
    log_event("active_day", at: TODAY, user_id: 1)
    log_event("active_day", at: TODAY, user_id: 2)
    aggregate(TODAY - 1, "student", dau: 9, hourly: { actives: [ 14, 5 ] })
    aggregate(TODAY - 7, "student", dau: 9, hourly: { actives: [ 14, 2 ] })

    get team_dashboard_activity_path

    text = tile_text("Élèves actifs")
    assert_includes text, "Hier à 14 h : 5"
    assert_includes text, "J-7 à 14 h : 2"
    assert_includes text, "↓ −60#{NBSP}%"
    assert_includes text, "→ 0#{NBSP}%"
  end

  test "a comparison day that is not aggregated shows a dash and no variation" do
    with_member
    log_event("active_day", at: TODAY, user_id: 1)

    get team_dashboard_activity_path

    text = tile_text("Élèves actifs")
    assert_includes text, "Hier à 14 h : —"
    assert_includes text, "J-7 à 14 h : —"
    assert_not_includes text, "↑"
    assert_not_includes text, "↓"
  end

  test "the role filter keeps only the tiles of the role" do
    with_member

    get team_dashboard_activity_path(role: "teacher")

    assert_equal [ "Enseignants actifs", "Inscriptions" ], section("activity-today").css("li > p:first-child").map { it.text.strip }
  end

  test "the period defaults to 30 days, all roles, all schools, and draws DAU, WAU, MAU and the ratio" do
    with_member
    thirty_days

    get team_dashboard_activity_path

    assert_response :success
    assert_select "h2#activity-period", "Actifs · 30 derniers jours"
    assert_includes tile_text("DAU moyen"), "DAU moyen 25"
    assert_includes tile_text("WAU au 9 déc."), "WAU au 9 déc. 51"
    assert_includes tile_text("MAU au 9 déc."), "MAU au 9 déc. 101"
    assert_includes tile_text("DAU / MAU"), "24,8#{NBSP}%"
    assert_select "option[selected][value='30d']"
  end

  test "seven days draw seven DAU points, WAU and MAU on six closed days, today as a circle on DAU only" do
    with_member
    thirty_days
    log_event("active_day", at: TODAY, user_id: 1)

    get team_dashboard_activity_path(period: "7d")

    assert_select "h2#activity-period", "Actifs · 7 derniers jours"
    assert_select "svg[role=img] polyline.stroke-brand", 1
    assert_equal 6, css_select("svg polyline.stroke-brand").first["points"].split.size
    assert_equal 6, css_select("svg polyline.stroke-mute").first["points"].split.size
    assert_equal 6, css_select("svg polyline.stroke-ink").first["points"].split.size
    assert_select "svg circle.stroke-brand", 1
    assert_select "svg[role=img][aria-label*='DAU sur 7 jours']"
    assert_select "details summary", "Voir les chiffres"
  end

  test "a day that is not aggregated cuts the line and the header says where the figures stop" do
    with_member
    thirty_days
    Orm::AnalyticsDailyActive.where(day: TODAY - 5).delete_all
    Orm::AnalyticsDailyActive.where(day: TODAY - 1).delete_all

    get team_dashboard_activity_path(period: "7d")

    assert_equal 2, css_select("svg polyline.stroke-brand").size
    assert_select "header p", /Chiffres arrêtés au 8 déc\./
  end

  test "without any aggregate the header says there is no rollup and the period block is empty" do
    with_member

    get team_dashboard_activity_path

    assert_select "header p", /Pas encore de cumul/
    assert_select "svg[role=img]", 0
    assert_select "section[aria-labelledby=activity-period] p", /Pas encore de données/
  end

  test "a period before the first aggregated day is bounded and says since when it is measured" do
    with_member
    (1..10).each { aggregate(TODAY - it, "student", dau: 5, wau: 5, mau: 5) }

    get team_dashboard_activity_path

    assert_select "section[aria-labelledby=activity-period] p", "Mesuré depuis le 30 nov."
  end

  test "a one-day period shows the tiles without a curve" do
    with_member
    aggregate(TODAY - 1, "student", dau: 5, wau: 6, mau: 7)

    get team_dashboard_activity_path(period: "yesterday")

    assert_select "h2#activity-period", "Actifs · Hier"
    assert_select "svg[role=img]", 0
    assert_includes tile_text("MAU au 9 déc."), "7"
  end

  test "hostile period parameters fall back to 30 days and answer 200" do
    with_member

    get "#{team_dashboard_activity_path}?period=custom&from=2026-13-40&to[]="
    assert_response :success
    assert_select "h2#activity-period", "Actifs · 30 derniers jours"

    [ "period[]=7d", "period[a]=b", "period=custom&from[a]=1&to=2026-12-01", "role[]=x&school[]=y&all_days[]=1", "population[]=a&cohort_from[]=b" ].each do |query|
      get "#{team_dashboard_activity_path}?#{query}"
      assert_response :success, query
    end
  end

  test "a reversed and too long free range is put in order and bounded to 366 days" do
    with_member

    get team_dashboard_activity_path(period: "custom", from: "2026-12-01", to: "2025-01-01")

    assert_response :success
    assert_select "input#activity_from[value='2025-12-01']"
    assert_select "input#activity_to[value='2026-12-01']"
    assert_select "h2#activity-period", "Actifs · du 1 déc. 2025 au 1 déc. 2026"
  end

  test "the role and school filters keep one teacher population of one school, and the address carries the public id" do
    with_member
    alpha = create_school(name: "Alpha")
    beta = create_school(name: "Beta")
    (1..30).each do |back|
      aggregate(TODAY - back, "teacher", dau: 20, wau: 20, mau: 20)
      aggregate(TODAY - back, "student", dau: 90, wau: 90, mau: 90)
      aggregate(TODAY - back, "teacher", school_id: alpha.id, dau: 3, wau: 4, mau: 5)
      aggregate(TODAY - back, "teacher", school_id: beta.id, dau: 17, wau: 17, mau: 17)
    end

    get team_dashboard_activity_path(school: alpha.public_id, role: "teacher")

    assert_select "select#activity_school option[selected][value='#{alpha.public_id}']"
    assert_select "select#activity_school option[value='#{alpha.id}']", 0
    assert_select "select#activity_school option", 3
    assert_select "select#activity_role option[selected][value='teacher']"
    assert_includes tile_text("MAU au 9 déc."), "MAU au 9 déc. 5"
    assert_includes tile_text("WAU au 9 déc."), "WAU au 9 déc. 4"
    assert_includes tile_text("DAU moyen"), "DAU moyen 3"
    assert_select "svg[role=img][aria-label*='DAU sur 30 jours']"
    assert_equal 29, css_select("svg polyline.stroke-brand").first["points"].split.size
    assert_not_includes response.body, "school=#{alpha.id}"
  end

  test "an unknown, malformed or deleted school and an unknown role give the figures of everything" do
    with_member
    thirty_days
    expected = tile_text_for(team_dashboard_activity_path, "MAU au 9 déc.")
    gone = create_school(name: "Disparue")
    gone_id = gone.public_id
    gone.destroy!

    [ { school: "inconnu" }, { school: "x' OR 1=1 --" }, { school: gone_id }, { role: "nimporte" } ].each do |params|
      get team_dashboard_activity_path(**params)
      assert_response :success
      assert_equal expected, tile_text("MAU au 9 déc."), params.to_s
    end
    assert_select "select#activity_school option[selected][value='']"
  end

  def tile_text_for(path, label)
    get path
    tile_text(label)
  end

  test "the cohort of the retention block is carried as hidden fields" do
    with_member

    get team_dashboard_activity_path(population: "teachers", cohort_from: "2026-11-01", cohort_to: "2026-11-07")

    assert_select "form input[type=hidden][name=population][value=teachers]"
    assert_select "form input[type=hidden][name=cohort_from][value='2026-11-01']"
  end

  test "the table lists 31 days, the latest first, and offers the rest" do
    with_member
    (1..40).each { |back| aggregate(TODAY - back, "student", dau: back, wau: back, mau: back) }

    get team_dashboard_activity_path(period: "90d")

    assert_select "details table tbody tr", 32 # le jour en cours, puis 31 jours agrégés
    assert_select "details table caption.sr-only"
    assert_select "details table th[scope=col]", 4
    assert_select "details a[href*='all_days=1']", text: "Voir plus (9)"
    assert_select "details table tbody tr:nth-child(2) th", "9 déc."

    get team_dashboard_activity_path(period: "90d", all_days: "1")

    assert_select "details table tbody tr", 41
    assert_select "details a[href*='all_days=1']", 0
  end

  test "a failing period read shows the error under its title while Aujourd'hui is still shown, status 500" do
    with_member
    log_event("active_day", at: TODAY, user_id: 1)

    stub_any_instance(Repositories::Analytics::ActivityReadRepository, :daily_actives, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get team_dashboard_activity_path
    end

    assert_response :internal_server_error
    assert_select "section[aria-labelledby=activity-period] h2#activity-period"
    assert_select "section[aria-labelledby=activity-period] [role=alert]"
    assert_select "section[aria-labelledby=activity-today] [role=alert]", 0
    assert_match(/Élèves actifs 1/, tile_text("Élèves actifs"))
  end

  test "a failing today read shows the error under its title while the period is still shown" do
    with_member
    thirty_days

    stub_any_instance(Repositories::Analytics::ActivityReadRepository, :today_counts, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get team_dashboard_activity_path(period: "yesterday")
    end

    assert_response :internal_server_error
    assert_select "section[aria-labelledby=activity-today] [role=alert]"
    assert_select "section[aria-labelledby=activity-period] [role=alert]", 0
    assert_select "section[aria-labelledby=activity-period] li", 4
  end

  test "a failing frame read shows the error in every block and in the filters, status 500, and not a single figure" do
    with_member
    thirty_days
    school = create_school
    log_event("active_day", at: TODAY, user_id: 1)
    calls = []
    spy = ->(**options) { calls << options; raise ActiveRecord::StatementInvalid, "boom" }

    stub_any_instance(Repositories::Analytics::ActivityReadRepository, :rolled_through, spy) do
      get team_dashboard_activity_path(school: school.public_id)
    end

    assert_response :internal_server_error
    assert_select "section[aria-labelledby=activity-today] [role=alert]", 1
    assert_select "section[aria-labelledby=activity-period] [role=alert]", 1
    assert_select "section[aria-labelledby=activity-retention] [role=alert]", 1
    assert_select "main [role=alert]", 4 # + la zone filtres et sous-titre
    assert_select "section li", 0
    assert_select "svg[role=img]", 0
    assert_select "form select", 0
    assert_nil tile("Élèves actifs")
  end

  test "a failing school lookup shows the same error and no figure of all schools" do
    with_member
    thirty_days
    school = create_school
    log_event("active_day", at: TODAY, user_id: 1)

    stub_any_instance(Repositories::Analytics::ActivityReadRepository, :school_id_for, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get team_dashboard_activity_path(school: school.public_id)
    end

    assert_response :internal_server_error
    assert_select "section li", 0
    assert_nil tile("Élèves actifs")
  end

  test "only a forbidden result is a 404, any other failure code is reported and answers 500" do
    with_member
    thirty_days
    reported = []
    subscriber = Object.new
    subscriber.define_singleton_method(:report) { |error, **kwargs| reported << [ error, kwargs ] }
    Rails.error.subscribe(subscriber)
    failure = ->(**) { Shared::Result.failure(:unavailable) }

    stub_any_instance(UseCases::Analytics::BuildActivity, :today, failure) do
      get team_dashboard_activity_path
    end

    assert_response :internal_server_error
    assert_select "section[aria-labelledby=activity-today] [role=alert]"
    assert_select "section[aria-labelledby=activity-period] [role=alert]", 0
    assert_equal 1, reported.size

    stub_any_instance(UseCases::Analytics::BuildActivity, :today, ->(**) { Shared::Result.failure(:forbidden) }) do
      get team_dashboard_activity_path
    end

    assert_response :not_found
  ensure
    Rails.error.unsubscribe(subscriber)
  end

  test "a failing read reports the screen and the block, and no personal identifier" do
    with_member
    reported = []
    subscriber = Object.new
    subscriber.define_singleton_method(:report) { |error, **kwargs| reported << kwargs[:context].slice(:screen, :block) }
    Rails.error.subscribe(subscriber)

    stub_any_instance(Repositories::Analytics::ActivityReadRepository, :cohort_returns, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get team_dashboard_activity_path
    end

    assert_equal [ { screen: "cockpit_activity", block: "retention" } ], reported
  ensure
    Rails.error.unsubscribe(subscriber)
  end

  test "the page runs at most 15 queries and reads the journal for the current day only" do
    with_member
    thirty_days
    school = create_school
    log_event("active_day", at: TODAY, user_id: 1)
    log_event("active_day", at: TODAY - 3, user_id: 2)
    get team_dashboard_activity_path(period: "90d", school: school.public_id)

    queries = []
    recorder = ->(*, payload) { queries << payload unless %w[SCHEMA TRANSACTION].include?(payload[:name]) || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/) }
    ActiveSupport::Notifications.subscribed(recorder, "sql.active_record") { get team_dashboard_activity_path(period: "90d", school: school.public_id) }

    assert_response :success
    assert_operator queries.size, :<=, 15, queries.map { it[:sql] }.join("\n")
    journal = queries.select { it[:sql].include?("analytics_events") }
    assert_not_empty journal
    journal.each do |payload|
      reads = [ payload[:sql], Array(payload[:type_casted_binds]).map(&:to_s) ].flatten.join(" ")
      assert_includes reads, TODAY.iso8601, payload[:sql]
      assert_not_includes reads, (TODAY - 90).iso8601
    end
  end
  def student_fact(user_id, day, offsets, school_id: nil)
    Orm::AnalyticsStudentFact.create!(user_id:, school_id:, signed_up_on: day, signed_up_at: day.to_time(:utc), active_offsets: offsets)
  end

  def cohort_cells = section("activity-retention").css("ul li").to_h { [ it.css("p").first.text.strip, it.css("p").last.text.strip ] }

  test "retention of students: 4 signed up the same day, 2 active at J1, 1 at J7, J30 is a dash until reached" do
    with_member
    aggregate(TODAY - 1, "student", dau: 1, wau: 1, mau: 1)
    day = TODAY - 20
    student_fact(1, day, [ 1, 7 ])
    student_fact(2, day, [ 1 ])
    student_fact(3, day, [])
    student_fact(4, day, [])

    get team_dashboard_activity_path(cohort_from: day.iso8601, cohort_to: day.iso8601)

    assert_response :success
    assert_select "h2#activity-retention", "Rétention à J+n"
    assert_includes section("activity-retention").text.squish, "4 inscrits du 20 nov. au 20 nov."
    assert_equal({ "J1" => "50#{NBSP}%", "J2" => "0#{NBSP}%", "J7" => "25#{NBSP}%", "J14" => "0#{NBSP}%", "J30" => "—" }, cohort_cells)
    assert_select "section[aria-labelledby=activity-retention] svg[role=img][aria-label*='Rétention des élèves inscrits du 20 nov. au 20 nov. : J1 50']"
    assert_select "section[aria-labelledby=activity-retention] svg polyline.stroke-brand", 1
    assert_includes section("activity-retention").text, "Actif : au moins une lecture ou une réponse ce jour-là."
  end

  test "the toggle switches to teachers, keeps every other parameter, and the definition changes" do
    with_member
    aggregate(TODAY - 1, "teacher", dau: 1, wau: 1, mau: 1)
    day = TODAY - 20
    Orm::AnalyticsTeacherFact.create!(user_id: 1, signed_up_on: day, active_offsets: [ 2 ])
    Orm::AnalyticsTeacherFact.create!(user_id: 2, signed_up_on: day, active_offsets: [])
    student_fact(3, day, [ 2 ])

    get team_dashboard_activity_path(population: "teachers", cohort_from: day.iso8601, cohort_to: day.iso8601, role: "teacher", period: "7d")

    assert_equal "50#{NBSP}%", cohort_cells["J2"]
    assert_includes section("activity-retention").text, "2 inscrits"
    assert_includes section("activity-retention").text, "devoir donné, suivi consulté ou relance envoyée"
    assert_select "section[aria-labelledby=activity-retention] a[aria-current=true]", text: "Enseignants"
    link = css_select("section[aria-labelledby=activity-retention] a").find { it.text.strip == "Élèves" }
    assert_nil link["aria-current"]
    query = Rack::Utils.parse_query(URI(link["href"]).query)
    assert_equal({ "population" => "students", "cohort_from" => day.iso8601, "cohort_to" => day.iso8601, "role" => "teacher", "period" => "7d" }, query)
    assert_select "section[aria-labelledby=activity-retention] form input[type=hidden][name=role][value=teacher]"
    assert_select "section[aria-labelledby=activity-retention] form input[type=hidden][name=period][value='7d']"
    assert_select "section[aria-labelledby=activity-retention] form input[type=date]", 2
  end

  test "a population that is not a text or not known is students" do
    with_member

    [ "population[]=teachers", "population[a]=b", "population=admins" ].each do |query|
      get "#{team_dashboard_activity_path}?#{query}"

      assert_response :success, query
      assert_select "section[aria-labelledby=activity-retention] a[aria-current=true]", text: "Élèves"
    end
  end

  test "the school filter applies to the cohort" do
    with_member
    aggregate(TODAY - 1, "student", dau: 1, wau: 1, mau: 1)
    school = create_school
    day = TODAY - 20
    student_fact(1, day, [ 1 ], school_id: school.id)
    student_fact(2, day, [], school_id: school.id)
    student_fact(3, day, [ 1 ], school_id: school.id + 1)
    student_fact(4, day, [ 1 ])

    get team_dashboard_activity_path(cohort_from: day.iso8601, cohort_to: day.iso8601, school: school.public_id)

    assert_includes section("activity-retention").text, "2 inscrits"
    assert_equal "50#{NBSP}%", cohort_cells["J1"]
  end

  test "the default cohort is the 7 days ending 30 days before the last aggregated day" do
    with_member
    aggregate(TODAY - 1, "student", dau: 1, wau: 1, mau: 1)
    student_fact(1, TODAY - 31, [ 1 ])

    get team_dashboard_activity_path

    assert_select "input[name=cohort_from][value='#{(TODAY - 37).iso8601}']"
    assert_select "input[name=cohort_to][value='#{(TODAY - 31).iso8601}']"
    assert_includes section("activity-retention").text, "1 inscrit du 3 nov. au 9 nov."
  end

  test "a cohort without any signup says so, with no cells and no curve" do
    with_member
    aggregate(TODAY - 1, "student", dau: 1, wau: 1, mau: 1)

    get team_dashboard_activity_path(cohort_from: (TODAY - 20).iso8601, cohort_to: (TODAY - 20).iso8601)

    assert_select "section[aria-labelledby=activity-retention] p", "Aucun inscrit sur cette période"
    assert_select "section[aria-labelledby=activity-retention] ul li", 0
    assert_select "section[aria-labelledby=activity-retention] svg", 0
  end

  test "a failing retention read shows the error under its title while the other blocks are shown, status 500" do
    with_member
    thirty_days
    log_event("active_day", at: TODAY, user_id: 1)

    stub_any_instance(Repositories::Analytics::ActivityReadRepository, :cohort_returns, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get team_dashboard_activity_path
    end

    assert_response :internal_server_error
    assert_select "section[aria-labelledby=activity-retention] h2#activity-retention"
    assert_select "section[aria-labelledby=activity-retention] [role=alert]"
    assert_select "section[aria-labelledby=activity-today] [role=alert]", 0
    assert_select "section[aria-labelledby=activity-period] [role=alert]", 0
    assert_match(/Élèves actifs 1/, tile_text("Élèves actifs"))
  end

  test "the period Aujourd'hui shows the live DAU, WAU and MAU of the last closed day and the ratio, with no empty state and no curve" do
    with_member
    aggregate(TODAY - 1, "student", dau: 5, wau: 40, mau: 100)
    [ 1, 2, 3, 4 ].each { log_event("active_day", at: TODAY, user_id: it) }

    get team_dashboard_activity_path(period: "today")

    assert_select "h2#activity-period", "Actifs · Aujourd'hui"
    assert_select "section[aria-labelledby=activity-period] p", text: /Pas encore de données/, count: 0
    assert_includes tile_text("DAU moyen"), "DAU moyen 4"
    assert_includes tile_text("WAU au 9 déc."), "WAU au 9 déc. 40"
    assert_includes tile_text("MAU au 9 déc."), "MAU au 9 déc. 100"
    assert_includes tile_text("DAU / MAU"), "4,0#{NBSP}%"
    assert_select "section[aria-labelledby=activity-period] svg", 0
  end

  test "an empty period block uses a sentence of its own, not the weekly one" do
    with_member

    get team_dashboard_activity_path

    assert_select "section[aria-labelledby=activity-period]", text: /Pas encore de données sur cette période/
    assert_select "section[aria-labelledby=activity-period]", text: /sur cette semaine/, count: 0
  end
end
