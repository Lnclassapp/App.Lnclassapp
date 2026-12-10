require "test_helper"

# Pilotage produit, vague 4 Lot L2 (ADR-0155 §4.4, UDR « cockpit de l'équipe ») : /teams/dashboard/health, « Support et santé ». Équipe seule (404 sinon),
# quatre tuiles et le cumul nocturne, « Écrans les plus lents » (50 requêtes GET au moins), « À traiter » ; états vide, erreur, 404.
class Teams::Health::OverviewsControllerTest < ActionDispatch::IntegrationTest
  NOW = Time.utc(2026, 12, 9, 10, 30)
  HOUR = Time.utc(2026, 12, 8, 14)
  NBSP = " "

  setup do
    travel_to NOW
    @member = create_team_member
  end

  def sample(key, kind: "request", hour: HOUR, failures: 0, **histogram)
    Orm::HealthSample.create!(hour:, kind:, key:, count: histogram.values.sum, failures:, **histogram)
  end

  def squash(text) = text.gsub(/[ \t\r\n]+/, " ").strip

  def open_health
    sign_in_as @member
    get team_dashboard_health_path
    assert_response :success
  end

  def tile(name) = css_select("[data-tile=#{name}]").first

  def tile_value(name) = squash(tile(name).at_css("[data-value]").text)

  # Un jeu de chiffres : trois écrans classés (deux sous 1,5 s, un au-dessus), un à 49 requêtes, des erreurs, un cumul nocturne à jour.
  def seed_measures
    sample("catalog/courses#show", le_100: 90, le_300: 8, le_2000: 2)
    sample("teams/cockpit/features#show", le_500: 60, le_1000: 40)
    sample("classroom/student_homes#show", le_1000: 30, le_2000: 70)
    sample("catalog/revision_sheets#index", le_100: 49)
    sample("identity/sessions#create", failures: 2, le_100: 2000)
    sample("Analytics::RollupDailyCountsJob", kind: "job", hour: Time.utc(2026, 12, 9, 1), le_10000: 1)
    Orm::AnalyticsDailyCount.create!(day: Date.new(2026, 12, 8), name: "active_day")
  end

  test "the team opens the screen: title, current tab among the seven, decision it allows, and the way the figures are measured" do
    seed_measures

    open_health

    assert_select "main h1", "Support et santé"
    assert_select "title", /Support et santé/
    assert_select "nav[aria-label='Onglets du Cockpit'] a", 8
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page][href='#{team_dashboard_health_path}']", text: "Support et santé"
    assert_select "main", text: /Décision permise/
    assert_select "main", text: /temps serveur, hors réseau/i
    assert_equal "/teams/dashboard/health", team_dashboard_health_path
  end

  test "a direction, a teacher and a student receive a 404, a visitor is sent to log in" do
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_in_as user
      get team_dashboard_health_path

      assert_response :not_found, user.role
      sign_out
    end
    get team_dashboard_health_path

    assert_redirected_to new_session_path
  end

  test "a policy that refuses answers 404 without reading anything" do
    sign_in_as @member
    policy = Policies::Analytics::ReadCockpitPolicy
    policy.singleton_class.send(:define_method, :new) { |*| Class.new { def call(actor:) = Shared::Result.failure(:forbidden) }.new }
    begin
      get team_dashboard_health_path
    ensure
      policy.singleton_class.send(:remove_method, :new)
    end

    assert_response :not_found
  end

  test "the screens under 1.5 s tile counts the screens whose p95 holds, among those with 50 requests" do
    seed_measures

    open_health

    assert_equal "67#{NBSP}%", tile_value("screens")
    assert_includes squash(tile("screens").text), "2 sur 3 écrans classés"
  end

  test "the server error tile is the share of the requests, every method counted" do
    seed_measures

    open_health

    assert_equal "0,1#{NBSP}%", tile_value("errors")
    assert_includes squash(tile("errors").text), "des requêtes"
  end

  test "an error rate that rounds to zero but is not zero reads under 0.1 percent, never 0" do
    sample("catalog/courses#show", failures: 1, le_100: 5000)

    open_health

    assert_equal "< 0,1#{NBSP}%", tile_value("errors")
  end

  test "the failed tasks tile counts the tasks waiting and links to Mission Control; the list to treat names the class" do
    now = Time.current.utc.to_fs(:db)
    id = Orm::HealthSample.connection.select_value("INSERT INTO solid_queue_jobs (queue_name, class_name, arguments, priority, created_at, updated_at) VALUES ('default', 'Communication::SendPushJob', '{}', 0, '#{now}', '#{now}') RETURNING id")
    Orm::HealthSample.connection.execute("INSERT INTO solid_queue_failed_executions (job_id, error, created_at) VALUES (#{id}, 'boom', '#{now}')")
    sample("catalog/courses#show", le_100: 10)

    open_health

    assert_equal "1", tile_value("jobs")
    assert_select "[data-tile=jobs] a[href='/teams/jobs']"
    assert_select "[data-to-treat] li", text: /Communication::SendPushJob/
    assert_select "[data-to-treat] li a[href='/teams/jobs']"
  end

  test "the pushes tile is delivered over delivered, retry, failed and gone" do
    sample("catalog/courses#show", le_100: 10)
    { "delivered" => 8, "failed" => 1, "gone" => 1, "disabled" => 5 }.each do |status, count|
      count.times { create_push_delivery(status:, sent_at: HOUR) }
    end

    open_health

    assert_equal "80#{NBSP}%", tile_value("push")
    assert_includes squash(tile("push").text), "2 échecs sur 10 envois"
  end

  test "the nightly tile says OK when yesterday is rolled up, and the delay in days otherwise" do
    seed_measures
    open_health
    assert_equal "OK", tile_value("nightly")

    Orm::AnalyticsDailyCount.where(day: Date.new(2026, 12, 8)).update_all(day: Date.new(2026, 12, 6))
    Rails.cache.clear
    get team_dashboard_health_path

    assert_equal "Retard de 2 jours", tile_value("nightly")
    assert_select "[data-to-treat] li", text: /Cumul nocturne en retard de 2 jours/
  end

  test "a nightly rollup up to date whose last run failed says so, one that never rolled up says it has nothing yet" do
    sample("Analytics::RollupDailyCountsJob", kind: "job", hour: Time.utc(2026, 12, 9, 1), failures: 1, le_10000: 1)
    Orm::AnalyticsDailyCount.create!(day: Date.new(2026, 12, 8), name: "active_day")
    open_health
    assert_equal "Dernière exécution en échec", tile_value("nightly")
    assert_select "[data-to-treat] li", text: /dernière exécution du cumul nocturne a échoué/i

    Orm::AnalyticsDailyCount.delete_all
    Rails.cache.clear
    get team_dashboard_health_path

    assert_equal "—", tile_value("nightly")
  end

  test "the slowest screens are listed slowest first with their p95, their share under 1.5 s and their requests; the screen with 49 requests is absent" do
    seed_measures

    open_health

    rows = css_select("[data-slowest] li").map { squash(it.text) }
    assert_equal 3, rows.size
    assert_match(/Accueil de l'élève.*30#{NBSP}%.*100 requêtes.*2,0#{NBSP}s/m, rows[0])
    assert_match(/À optimiser/, rows[0])
    assert_no_match(/À optimiser/, rows[1])
    assert_no_match(/revision_sheets|fiches de révision/i, rows.join)
  end

  test "an unlabelled screen shows its route name" do
    sample("teams/cockpit/contents#show", le_100: 60)

    open_health

    assert_select "[data-slowest] li", text: %r{teams/cockpit/contents#show}
  end

  test "with no screen of 50 requests the list says why, and the tile has no figure" do
    sample("catalog/courses#show", le_100: 49)

    open_health

    assert_select "[data-slowest] li", 0
    assert_select "[data-slowest-empty]", text: /50 requêtes/
    assert_equal "—", tile_value("screens")
    assert_equal "0#{NBSP}%", tile_value("errors")
  end

  test "without any measure the page says so, since when the measure runs, and shows no invented figure" do
    open_health

    assert_select "[data-empty]", text: /Pas encore de mesure/
    assert_equal "—", tile_value("screens")
    assert_equal "—", tile_value("errors")
    assert_equal "—", tile_value("push")
    assert_equal "—", tile_value("nightly")
    assert_equal "0", tile_value("jobs")
    assert_select "[data-slowest] li", 0
  end

  test "an old measure outside the window says since when the measure runs" do
    sample("catalog/courses#show", hour: Time.utc(2026, 11, 20, 8), le_100: 5)

    open_health

    assert_select "[data-empty]", text: /en place depuis le 20 nov\./
    assert_select "main header p", text: /mesure en place depuis le 20 nov\./
  end

  test "the header says since when the measure runs once something is measured" do
    sample("catalog/courses#show", hour: Time.utc(2026, 12, 4, 8), le_100: 5)

    open_health

    assert_select "main header p", text: /7 derniers jours · temps serveur, hors réseau · mesure en place depuis le 4 déc\./
    assert_select "[data-empty]", 0
  end

  test "nothing personal is displayed: the page carries no account, no address and no style attribute" do
    seed_measures
    student = create_student(first_name: "Zanzibar")

    open_health

    assert_no_match(/Zanzibar|#{Regexp.escape(student.contact)}/, response.body)
    assert_select "main [style]", count: 0
  end

  test "a read that fails answers 500 with the error and the retry, the page stays usable" do
    sign_in_as @member
    stub_any_instance(Queries::Health::Overview, :call, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get team_dashboard_health_path
    end

    assert_response :internal_server_error
    assert_select "[role=alert]", text: /#{Regexp.escape(I18n.t("analytics.dashboard.error.message"))}/
    assert_select "nav[aria-label='Onglets du Cockpit']"
    assert_select "[data-tile]", 0
  end

  test "the figures are kept five minutes: a second visit reads no sample" do
    seed_measures
    sign_in_as @member
    get team_dashboard_health_path
    queries = []
    listener = ->(*, payload) { queries << payload[:sql] if payload[:sql].include?("health_samples") }

    ActiveSupport::Notifications.subscribed(listener, "sql.active_record") { get team_dashboard_health_path }

    assert_response :success
    assert_empty queries
  end

  test "the page reads at most 12 queries" do
    seed_measures
    sign_in_as @member
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" || payload[:cached] || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/) }

    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get team_dashboard_health_path }

    assert_response :success
    assert_operator count, :<=, 12, "#{count} requêtes"
  end

  test "the tiles and the lists have headings and a caption for the screen readers, and no colour alone says a screen is slow" do
    seed_measures

    open_health

    assert_select "main h2", minimum: 2
    assert_select "[data-slowest]", 1
    assert_select "[data-slowest] li", text: /À optimiser/
  end
end
