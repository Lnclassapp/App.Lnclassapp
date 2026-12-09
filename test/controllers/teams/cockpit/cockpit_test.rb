require "test_helper"

# Pilotage produit, Lot A (UDR « cockpit de l'équipe » § Cockpit) : /teams/dashboard, la semaine : North Star, croissance, objectif,
# quatre leviers, ce qui a bougé, acquisition, revenu. Critères du PRD §4 : North Star, croissance, semaine vide, objectif, vacances, performance.
class Teams::Cockpit::CockpitTest < ActionDispatch::IntegrationTest
  TODAY = Time.zone.local(2026, 12, 9, 10) # un mercredi : la dernière semaine close est celle du 30 nov.
  MONDAY = Date.new(2026, 11, 30)
  NBSP = " "
  MINUS = "−"

  setup do
    @member = create_team_member
    travel_to TODAY
  end

  def week(offset = 0) = Entities::Analytics::SchoolWeek.new(monday: MONDAY).shift(offset)

  # `count` élèves actifs la semaine décalée de `offset`, chacun dans la classe `classroom_id`.
  def learners(count, offset: 0, classroom_id: nil, first: (offset + 100) * 1000)
    rows = Array.new(count) { |index| { week_start: week(offset).monday, user_id: first + index, role: "student", classroom_id: } }
    Orm::AnalyticsWeeklyActive.insert_all!(rows)
  end

  def open_cockpit(**)
    sign_in_as @member
    get team_dashboard_path(**)
    assert_response :success
  end

  test "the North Star counts the learners of the week once, the Sunday 23:59 included, the next Monday excluded" do
    users = Array.new(4) { create_student }
    [ [ 0, Time.utc(2026, 12, 1, 9) ], [ 0, Time.utc(2026, 12, 3, 9) ], [ 1, Time.utc(2026, 12, 6, 23, 59) ],
      [ 2, Time.utc(2026, 11, 30, 0, 0) ], [ 3, Time.utc(2026, 12, 7, 0, 0) ] ].each do |index, at|
      log_event("exercise_completed", at:, user_id: users[index].id, dedup_key: "ex:#{index}:#{at.to_i}")
    end
    Queries::Analytics::RollupWeeklyActives.new.call(weeks: [ week, week.shift(1) ])

    open_cockpit

    assert_select "[data-north-star] [data-value]", text: "3"
    assert_select "main h1", text: "Cockpit"
    assert_select "main header p", text: /Semaine du 30 nov\./
  end

  test "the growth reads +10,0 % vs S-1 for 120 then 132 learners" do
    learners(120, offset: -1)
    learners(132)

    open_cockpit

    assert_select "[data-north-star] [data-value]", text: "132"
    assert_select "[data-north-star]", text: /\+10,0#{NBSP}% vs S-1/
  end

  test "a week without any exercise shows a dash and no growth" do
    learners(120, offset: -1)

    open_cockpit

    assert_select "[data-north-star] [data-value]", text: "—"
    assert_select "[data-north-star]", text: /vs S-1/, count: 0
    assert_select "[data-north-star]", text: /#{Regexp.escape(I18n.t("teams.cockpit.cockpit.north_star.empty"))}/
  end

  test "the goal is 126 for 120 learners the last week, with the gap to reach it" do
    [ -5, -4, -3 ].each { |offset| learners(100, offset:) }
    learners(120, offset: -1)
    learners(100)

    open_cockpit

    assert_select "[data-north-star]", text: /objectif 126 · manque 26/
  end

  test "under four measured weeks the goal waits for them" do
    learners(120, offset: -1)
    learners(130)

    open_cockpit

    assert_select "[data-north-star]", text: /objectif après 4 semaines de mesure/
  end

  test "a holiday week is greyed in the bars and skipped by the comparison and the average growth" do
    Orm::SchoolHoliday.create!(starts_on: week(-1).monday, ends_on: week(-1).sunday, label: "Toussaint")
    learners(100, offset: -2)
    learners(5, offset: -1)
    learners(110)

    open_cockpit

    assert_select "[data-north-star]", text: /\+10,0#{NBSP}% vs S-1/
    assert_select "[data-north-star]", text: /\+10,0#{NBSP}%\/semaine/
    assert_select "[data-north-star] [data-bar-labels] span", text: "vac.", count: 1
    assert_select "[data-north-star] [data-bar-labels] span", 12
    assert_select "[data-north-star] svg[role=img][aria-label][preserveAspectRatio=none]" # les barres remplissent la largeur de la carte à 1440 px
  end

  test "the bars show the twelve weeks and the chosen week from the address, an unknown one falls back to the last closed week" do
    learners(50, offset: -2)
    learners(70)

    open_cockpit(week: week(-2).to_param)
    assert_select "[data-north-star] [data-value]", text: "50"
    assert_select "main header p", text: /Semaine du 16 nov\./
    assert_select "[data-north-star] svg rect", 12

    get team_dashboard_path(week: "nonsense")
    assert_select "[data-north-star] [data-value]", text: "70"
  end

  test "the four levers read their value, their change and link to the tab that explains them" do
    Orm::AnalyticsWeeklyActive.insert_all!(Array.new(164) { |index| { week_start: week.monday, user_id: 50_000 + index, role: "teacher" } })
    Orm::AnalyticsWeeklyActive.insert_all!(Array.new(158) { |index| { week_start: week(-1).monday, user_id: 60_000 + index, role: "teacher" } })
    learners(6, classroom_id: 9001, first: 70_000)
    Orm::AnalyticsStudentFact.create!(user_id: 1, signed_up_on: MONDAY, signed_up_at: MONDAY.to_time(:utc), activated: true)
    Orm::AnalyticsStudentFact.create!(user_id: 2, signed_up_on: MONDAY, signed_up_at: MONDAY.to_time(:utc), activated: false)

    open_cockpit

    assert_select "[data-lever=activated] [data-value]", text: "1"
    assert_select "[data-lever=activated]", text: /50#{NBSP}%/
    assert_select "[data-lever=teachers] [data-value]", text: "164"
    assert_select "[data-lever=teachers]", text: /\+3,8#{NBSP}% vs S-1/
    assert_select "[data-lever=classes] [data-value]", text: "1"
    assert_select "[data-lever=retention] [data-value]", text: "—"
    assert_select "a[data-lever=activated][href='#{team_dashboard_funnel_path}']"
    assert_select "a[data-lever=retention][href='#{team_dashboard_retention_path}']"
    assert_select "a[data-lever=teachers][href='#{team_dashboard_retention_path(population: "teachers")}']"
    assert_select "a[data-lever=classes][href='#{team_dashboard_school_health_path}']"
  end

  test "what moved lists the levers beyond 10 percent in text, three at most, and hides when nothing moved" do
    open_cockpit
    assert_select "[data-moved]", count: 0

    Orm::AnalyticsWeeklyActive.insert_all!(Array.new(150) { |index| { week_start: week.monday, user_id: 50_000 + index, role: "teacher" } })
    Orm::AnalyticsWeeklyActive.insert_all!(Array.new(100) { |index| { week_start: week(-1).monday, user_id: 60_000 + index, role: "teacher" } })
    get team_dashboard_path

    assert_select "[data-moved] li", 1
    assert_select "[data-moved] li", text: /↑/
    assert_select "[data-moved] li a[href='#{team_dashboard_retention_path(population: "teachers")}']"
  end

  test "what moved tells the retention in points, like the lever tile, not in percent" do
    # S (30 nov.) : cohorte inscrite du 23 au 29 nov., 10 élèves dont 4 actifs en S = 40 % ; S-1 : 10 inscrits du 16 au 22, 8 actifs = 80 %.
    { (MONDAY - 6) => [ 1, 4 ], (MONDAY - 13) => [ 11, 8 ] }.each do |signed_up, (first, retained)|
      10.times do |index|
        Orm::AnalyticsStudentFact.create!(user_id: first + index, signed_up_on: signed_up, signed_up_at: signed_up.to_time(:utc))
      end
      Orm::AnalyticsWeeklyActive.insert_all!(Array.new(retained) { |index| { week_start: signed_up + 6, user_id: first + index, role: "student" } })
    end

    open_cockpit

    assert_select "[data-lever=retention] [data-value]", text: "40#{NBSP}%"
    assert_select "[data-lever=retention]", text: /↓ #{MINUS}40 pts/
    assert_select "[data-moved] li", text: /Rétention S\+1 en baisse de 40 pts vs S-1/
    assert_select "[data-moved] li", text: /%/, count: 0
  end

  test "the acquisition lists three sources then a see-more, the revenue says the sale is closed" do
    { "whatsapp" => 9, "ecole" => 5, "tiktok" => 3, nil => 2 }.each do |source, events|
      Orm::AnalyticsDailyCount.create!(day: MONDAY + 1, name: "signup_completed", role: "student", source:, events:)
    end
    Orm::AnalyticsDailyCount.create!(day: MONDAY + 2, name: "card_activated", events: 4)

    open_cockpit

    assert_select "[data-acquisition] ul[data-top] li", 3
    assert_select "[data-acquisition] ul[data-top] li:first-child", text: /WhatsApp\s*9/
    assert_select "[data-acquisition] details li", 1
    assert_select "[data-acquisition]", text: /Voir plus \(1\)/
    assert_select "[data-revenue]", text: /Bêta : vente fermée/
    assert_select "[data-revenue]", text: /4/
  end

  test "a source outside the closed list reads « Autre », never a missing translation" do
    Orm::AnalyticsDailyCount.create!(day: MONDAY + 1, name: "signup_completed", role: "student", source: "<b>zzz</b>", events: 4)

    open_cockpit

    assert_select "[data-acquisition] ul[data-top] li", text: /Autre\s*4/
    assert_select "[data-acquisition]", text: /zzz|translation missing/i, count: 0
  end

  test "an empty acquisition says there is no data yet, the revenue shows a dash" do
    open_cockpit

    assert_select "[data-acquisition]", text: /Pas encore de données sur cette semaine/
    assert_select "[data-revenue] [data-value]", text: "—"
  end

  test "the page ends on the decision, keeps the revision button and the tabs, the Cockpit tab current" do
    open_cockpit

    assert_select "main", text: /Décision permise/
    assert_select "a[href^='#{teams_revision_report_path}']"
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page][href='#{team_dashboard_path}']"
    assert_select "aside nav a[aria-current=page][href='#{team_dashboard_path}']"
    assert_select "select[name=week]"
  end

  test "no style attribute, no literal colour, no status colour" do
    learners(120, offset: -1)
    learners(132)
    open_cockpit
    markup = css_select("main").to_s

    assert_no_match(/\sstyle=/, markup)
    assert_no_match(/#[0-9a-fA-F]{3,8}\b/, markup)
    assert_no_match(/(?:bg|text|border|ring|from|to)-(?:green|emerald|lime|amber|yellow|orange|red|rose|error|success|warning|primary)/, markup)
  end

  test "a read that fails replaces the cards with the error, the page stays usable" do
    sign_in_as @member
    broken = Object.new
    def broken.method_missing(*) = raise(ActiveRecord::StatementInvalid, "boom")
    def broken.respond_to_missing?(*) = true
    repository = Repositories::Analytics::CockpitReadRepository
    repository.singleton_class.send(:define_method, :new) { |*| broken }
    begin
      get team_dashboard_path
    ensure
      repository.singleton_class.send(:remove_method, :new)
    end

    assert_response :internal_server_error
    assert_select "main h1"
    assert_select "[role=alert]", text: /#{Regexp.escape(I18n.t("analytics.dashboard.error.message"))}/
    assert_select "nav[aria-label='Onglets du Cockpit']"
  end

  test "a refusal of the policy is a page not found, whatever the guard before it" do
    sign_in_as @member
    denied = Object.new
    def denied.call(actor:) = Shared::Result.failure(:forbidden)
    policy = Policies::Analytics::ReadCockpitPolicy
    policy.singleton_class.send(:define_method, :new) { |*| denied }
    begin
      get team_dashboard_path
    ensure
      policy.singleton_class.send(:remove_method, :new)
    end

    assert_response :not_found
  end

  test "the page reads at most 12 queries" do
    learners(120, offset: -1)
    learners(132)
    sign_in_as @member
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" || payload[:cached] || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/) }

    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get team_dashboard_path }

    assert_response :success
    assert_operator count, :<=, 12, "#{count} requêtes"
  end
end
