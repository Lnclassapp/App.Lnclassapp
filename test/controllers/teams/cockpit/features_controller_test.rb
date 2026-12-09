require "test_helper"

# Pilotage produit, vague 2 Lot F (UDR « cockpit de l'équipe » § Fonctionnalités) : /teams/dashboard/features. Critères du PRD §4 bis :
# « Usage des fonctionnalités » (adoption, jours par mois, rétention S+4, verdict calculé ou « — ») et « Portes » (0 intérêt, pas « — »).
# Refus et onglets : voir tabs_test.rb.
class Teams::Cockpit::FeaturesControllerTest < ActionDispatch::IntegrationTest
  MONDAY = Date.new(2026, 11, 30)
  NBSP = " "

  setup do
    travel_to Time.zone.local(2026, 12, 9, 10)
    @member = create_team_member
  end

  # `count` élèves (ou enseignants) actifs la semaine choisie, identifiants à partir de `first`.
  def actives(count, role: "student", first: 1000)
    Orm::AnalyticsWeeklyActive.insert_all!(Array.new(count) { { week_start: MONDAY, user_id: first + it, role: } })
  end

  def use(user_id, name, on, role: "student") = log_event(name, at: on, user_id:, role:)

  # 40 élèves actifs ; 20 font un exercice cette semaine (50 %) ; parmi les 10 qui en faisaient déjà à S-4, 5 reviennent (50 %) : Cœur.
  def core_practice
    actives(40)
    (0...20).each { use(1000 + it, "exercise_started", MONDAY + (it % 3)) }
    (15...25).each { use(1000 + it, "exercise_started", MONDAY - 28) }
  end

  def open_features(**)
    sign_in_as @member
    get team_dashboard_features_path(**)
    assert_response :success
  end

  # Espaces ordinaires seulement : l'espace insécable avant « % » est celle de la vue, elle reste.
  def squash(text) = text.gsub(/[ \t\r\n]+/, " ").strip

  def row(label) = css_select("tbody tr").find { it.at_css("th")&.text&.include?(label) }

  test "the controller is a child of the Cockpit tabs controller" do
    assert_equal Teams::Cockpit::BaseController, Teams::Cockpit::FeaturesController.superclass
  end

  test "the team opens the tab: title, current tab, week picker, no table and an empty message without any active account" do
    open_features

    assert_select "main h1", "Fonctionnalités"
    assert_select "title", /Fonctionnalités/
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page]", text: "Fonctionnalités"
    assert_select "select#cockpit_week"
    assert_select "main", text: /Pas encore de données sur cette semaine/
    assert_select "table", count: 0
  end

  test "a direction, a teacher and a student receive a 404, a visitor is sent to log in" do
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_in_as user
      get team_dashboard_features_path

      assert_response :not_found, user.role
      sign_out
    end
    get team_dashboard_features_path

    assert_redirected_to new_session_path
  end

  test "each feature shows its adoption, days per month, S+4 retention and a verdict computed by the domain rule" do
    core_practice
    [ 1000, 1001 ].each { use(it, "exercise_completed", MONDAY + 3) }

    open_features

    practice = row("S'entraîner")
    cells = practice.css("td").map { squash(it.text) }
    assert_includes cells[0], "50#{NBSP}%"
    assert_equal "1,1", cells[1]
    assert_equal "50#{NBSP}%", cells[2]
    assert_equal "Cœur", cells[3]
    assert_select "table caption.sr-only"
    assert_select "table th[scope=col]", 5
    assert_select "tbody tr", Entities::Analytics::Feature::ALL.size
  end

  test "the adoption bar is a server-rendered SVG that says its value, without any style attribute" do
    core_practice

    open_features

    bar = row("S'entraîner").at_css("svg[role=img]")
    assert_equal "Adoption : 50#{NBSP}%", bar["aria-label"]
    assert_equal "50.0", bar.css("rect").last["width"]
    assert_select "main [style]", count: 0
    assert_no_match(/(?:bg|text|border|fill|stroke)-(?:green|emerald|lime|amber|yellow|orange|red|rose|error|success|warning)\b(?!-)/, bar.to_html)
  end

  test "a feature nobody used among the actives reads 0 percent and no retention, not a dash for the adoption" do
    actives(40)

    open_features

    cells = row("Fiches de révision").css("td").map { squash(it.text) }
    assert_includes cells[0], "0#{NBSP}%"
    assert_equal "—", cells[1]
    assert_equal "—", cells[2]
    assert_equal "Trop tôt", cells[3]
  end

  test "a base under the minimum shows the adoption but a Too early verdict" do
    actives(5)
    (0...2).each { use(1000 + it, "revision_sheet_opened", MONDAY) }

    open_features

    cells = row("Fiches de révision").css("td").map { squash(it.text) }
    assert_includes cells[0], "40#{NBSP}%"
    assert_equal "Trop tôt", cells[3]
  end

  test "a feature that holds but is little used reads Push, one that does not hold reads Improve" do
    actives(40)
    (0...10).each { use(1000 + it, "revision_sheet_opened", MONDAY - 28) }
    (0...4).each { use(1000 + it, "revision_sheet_opened", MONDAY) }
    (0...10).each { use(1000 + it, "offline_copy_downloaded", MONDAY - 28) }
    use(1000, "offline_copy_downloaded", MONDAY)
    (20...40).each { use(1000 + it, "offline_copy_synced", MONDAY) }

    open_features

    assert_equal "Pousser", squash(row("Fiches de révision").css("td").last.text)
    assert_equal "Améliorer", squash(row("Copie hors ligne").css("td").last.text)
  end

  test "the segment links switch to the teachers, who are read on their own role and carry the week" do
    actives(40, role: "teacher", first: 5000)
    (0...10).each { use(5000 + it, "assignment_created", MONDAY + (it % 5), role: "teacher") }
    actives(40)
    (0...30).each { use(1000 + it, "exercise_started", MONDAY) }

    open_features(population: "teachers", week: "2026-11-30")

    assert_includes row("Devoirs").css("td").first.text, "25#{NBSP}%"
    assert_includes row("S'entraîner").css("td").first.text, "0#{NBSP}%"
    assert_select "[role=group][aria-label=Population] a[aria-current=true]", text: "Enseignants"
    assert_select "[role=group][aria-label=Population] a[href*='population=students'][href*='week=2026-11-30']", text: "Élèves"
    assert_select "form input[name=population][value=teachers]"
  end

  test "the segment links carry the validated week, never the raw parameter" do
    sign_in_as @member

    [ "<script>alert(1)</script>", "2026-12-02", "2020-01-06", [ "x" ] ].each do |week|
      get team_dashboard_features_path(week:)

      assert_response :success
      links = css_select("[role=group][aria-label=Population] a").pluck("href")
      assert_equal 2, links.size
      links.each { assert_includes it, "week=2026-11-30" }
      assert_no_match(/script|2026-12-02|2020-01-06/, links.join)
    end
  end

  test "the students are the default segment, and an unknown or array population falls back to them" do
    core_practice

    sign_in_as @member
    [ {}, { population: "parents" }, { population: [ "teachers" ] }, { population: { a: 1 } } ].each do |params|
      get team_dashboard_features_path(**params)

      assert_response :success
      assert_select "[role=group][aria-label=Population] a[aria-current=true]", text: "Élèves"
    end
  end

  test "the page reads 30 days that end on the Sunday of the chosen week" do
    actives(40)
    use(1000, "exercise_started", MONDAY + 6)
    use(1001, "exercise_started", MONDAY + 7)
    use(1002, "exercise_started", MONDAY - 23)
    use(1003, "exercise_started", MONDAY - 24)

    open_features

    assert_includes row("S'entraîner").css("td").first.text, "5#{NBSP}%"
  end

  test "the doors are always listed: a door without any click reads 0 interest, one with clicks counts accounts of every role, students included" do
    Orm::AnalyticsEvent.insert_all!([ { name: "feature_interest", user_id: 1, role: "student", occurred_at: MONDAY.to_time(:utc) + 9.hours, occurred_on: MONDAY,
                                        properties: { feature: "subscribe" } },
                                      { name: "feature_interest", user_id: 2, role: "teacher", occurred_at: MONDAY.to_time(:utc) + 9.hours, occurred_on: MONDAY,
                                        properties: { feature: "subscribe" } },
                                      { name: "feature_interest", user_id: 2, role: "teacher", occurred_at: MONDAY.to_time(:utc) + 10.hours, occurred_on: MONDAY,
                                        properties: { feature: "littera" } } ])

    open_features

    doors = css_select("[data-doors] li").to_h { [ squash(it.at_css("[data-door-name]").text), squash(it.at_css("[data-door-count]").text) ] }
    assert_equal({ "S'abonner" => "2 intérêts", "Littera" => "1 intérêt", "Composa" => "0 intérêt", "Devoirs CI" => "0 intérêt" }, doors)
    assert_select "[data-doors] h2", /Bientôt disponible/
  end

  test "the page says the decision it allows" do
    open_features

    assert_select "main", text: /Décision permise/
  end

  test "the verdict rule is written on the page with the thresholds of the domain" do
    core_practice

    open_features

    legend = squash(css_select("[data-verdict-legend]").text)
    assert_includes legend, "40#{NBSP}%"
    assert_includes legend, "30#{NBSP}%"
    assert_includes legend, Entities::Analytics::FeatureVerdict::MIN_BASE.to_s
  end

  test "a read that fails replaces the table with the error, the page stays usable" do
    sign_in_as @member
    stub_any_instance(Repositories::Analytics::FeatureUsageReadRepository, :adoption, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get team_dashboard_features_path
    end

    assert_response :internal_server_error
    assert_select "[role=alert]", text: /#{Regexp.escape(I18n.t("analytics.dashboard.error.message"))}/
    assert_select "nav[aria-label='Onglets du Cockpit']"
    assert_select "table", count: 0
  end

  test "a policy that refuses answers 404 without reading anything" do
    sign_in_as @member
    policy = Policies::Analytics::ReadCockpitPolicy
    policy.singleton_class.send(:define_method, :new) { |*| Class.new { def call(actor:) = Shared::Result.failure(:forbidden) }.new }
    begin
      get team_dashboard_features_path
    ensure
      policy.singleton_class.send(:remove_method, :new)
    end

    assert_response :not_found
  end

  test "the page reads at most 12 queries" do
    core_practice
    sign_in_as @member
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" || payload[:cached] || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/) }

    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get team_dashboard_features_path }

    assert_response :success
    assert_operator count, :<=, 12, "#{count} requêtes"
  end
end
