require "test_helper"

# PRD « Onglet Utilisateurs » (Lot B) : /teams/dashboard/users : liste des élèves avec numéros en clair, rôles, filtres, segments, pagination,
# « 10 à appeler », 404 hors équipe, paramètres forgés sans effet.
class Teams::Cockpit::UsersControllerTest < ActionDispatch::IntegrationTest
  setup do
    travel_to Time.zone.local(2026, 12, 10, 10)
    @member = create_team_member
    @school = create_school(name: "Lycée Alpha")
    @class_a = create_classroom(school: @school, name: "3ème A")
  end

  def student(classroom: @class_a, created: Date.current - 200, **) = create_student(classroom:, created_at: created.to_time(:utc) + 8.hours, **)

  def open_users(**)
    sign_in_as @member unless @signed_in
    @signed_in = true
    get team_dashboard_users_path(**)
    assert_response :success
  end

  def squash(text) = text.gsub(/[ \t\r\n ]+/, " ").strip

  test "the controller is a child of the Cockpit tabs controller" do
    assert_equal Teams::Cockpit::BaseController, Teams::Cockpit::UsersController.superclass
  end

  test "the team sees the students with the number in clear, the open tab is current" do
    one = student(first_name: "Awa", last_name: "Koné", contact: "0701020304")
    log_active_day(one.id, on: Date.current - 1)

    open_users

    assert_select "main h1", "Utilisateurs"
    assert_select "title", /Utilisateurs/
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page]", text: "Utilisateurs"
    assert_select "table caption", /Élèves/
    assert_select "table tbody tr", 1
    assert_select "table a[href='#{team_dashboard_user_path(one.public_id)}']", text: /Koné/
    assert_select "table a[href='tel:+2250701020304']", text: "07 01 02 03 04"
    assert_includes squash(css_select("table tbody tr").text), "Lycée Alpha · 3ème A"
    assert_includes squash(css_select("table tbody tr").text), "hier"
    assert_includes squash(css_select("main").text), "1 élève"
    assert_select "main", text: /Décision permise/
  end

  test "a teacher, a direction, a student get a 404, a visitor is sent to log in" do
    [ create_teacher, create_school_admin, student ].each do |user|
      sign_in_as user
      get team_dashboard_users_path

      assert_response :not_found
      sign_out
    end
    get team_dashboard_users_path

    assert_redirected_to new_session_path
  end

  test "the teachers and directions tabs, a teacher of two schools once with + 1" do
    teacher = create_teacher(school: @school, first_name: "Moussa")
    add_teacher_school(teacher, create_school(name: "Collège Beta"))
    create_school_admin(school: @school, first_name: "Fatou")

    open_users(role: "teachers")

    assert_select "table tbody tr", 1
    assert_includes squash(css_select("table tbody tr").text), "Lycée Alpha + 1"
    assert_select "[role=group][aria-label='Rôle'] a[aria-current=true]", text: "Enseignants"

    get team_dashboard_users_path(role: "school_admins")

    assert_select "table tbody tr", 1
    assert_select "table tbody tr", text: /Fatou/
  end

  test "anonymized accounts and the team are not listed" do
    gone = student
    gone.update_columns(anonymized_at: Time.current)

    open_users

    assert_select "table", 0
    assert_select "main", text: /Aucun élève pour l'instant/
  end

  test "filters by school, class, segment and app; the class picker needs a school" do
    other_school = create_school(name: "Collège Beta")
    other_class = create_classroom(school: other_school, name: "6ème A")
    mine = student(first_name: "Mine")
    student(classroom: other_class, first_name: "Theirs")
    mine.update_columns(app_opened_at: Time.current)

    open_users
    assert_select "select[name=school] option", 3
    assert_select "select[name=classroom]", 0

    get team_dashboard_users_path(school: @school.public_id)
    assert_select "table tbody tr", 1
    assert_select "table tbody tr", text: /Mine/
    assert_select "select[name=classroom] option", 2

    get team_dashboard_users_path(school: @school.public_id, classroom: @class_a.public_id, app: "installed")
    assert_select "table tbody tr", 1
    assert_select "a", text: "Effacer les filtres"

    get team_dashboard_users_path(app: "not_installed")
    assert_select "table tbody tr", 1
    assert_select "table tbody tr", text: /Theirs/

    get team_dashboard_users_path(segment: "heavy")
    assert_select "table", 0
    assert_select "main", text: /Personne ne correspond à ces filtres/
  end

  test "forged parameters change nothing and break nothing" do
    student

    sign_in_as @member
    [ { role: "team" }, { role: [ "x" ] }, { role: { a: 1 } }, { segment: "drop table" }, { segment: [ "heavy" ] }, { app: "x" }, { app: { a: 1 } },
      { school: "NOPE" }, { school: [ "a" ] }, { classroom: "NOPE" }, { school: @school.public_id, classroom: { a: 1 } }, { page: "-3" }, { page: "abc" },
      { page: [ 2 ] }, { page: "99999999999999999999" } ].each do |forged|
      get team_dashboard_users_path(**forged)

      assert_response :success, forged.inspect
      assert_select "table tbody tr", 1
    end
    assert_select "[role=group][aria-label='Rôle'] a[aria-current=true]", text: "Élèves"
  end

  test "pagination: 51 students, 50 on the first page, 1 on the second, filters kept" do
    51.times { student }

    open_users
    assert_select "table tbody tr", 50
    assert_includes squash(css_select("nav[aria-label=Pagination]").text), "Page 1 sur 2"
    assert_select "nav[aria-label=Pagination] a[href*='page=2']", text: /Page suivante/

    get team_dashboard_users_path(page: 2, school: @school.public_id)
    assert_select "table tbody tr", 1
    assert_select "nav[aria-label=Pagination] a[href*='page=1'][href*='school=']", text: /Page précédente/
  end

  test "the call card: ten people, stable in the week, reasons, nothing without candidates" do
    open_users
    assert_select "section[aria-labelledby]", text: /10 personnes à appeler/, count: 0

    12.times { student(created: Date.current - 2) }
    open_users
    first = css_select("section[aria-labelledby] ul li a").map { it["href"] }

    assert_equal 10, first.size
    assert_select "section[aria-labelledby] li", text: /Nouveau/
    get team_dashboard_users_path
    assert_equal first, css_select("section[aria-labelledby] ul li a").map { it["href"] }
  end

  test "fewer than ten candidates says so" do
    3.times { student(created: Date.current - 2) }

    open_users

    assert_includes squash(css_select("section[aria-labelledby]").text), "3 personnes seulement cette semaine"
  end

  test "time spent: not measured says so, measured shows the start date" do
    one = student
    open_users
    assert_select "header p", text: /Temps passé : pas encore mesuré/

    Orm::AnalyticsDailyPresence.create!(user_id: one.id, day: Date.current - 1, seconds: 2700, last_beat_at: Time.current)
    get team_dashboard_users_path

    assert_select "header p", text: /Temps passé mesuré depuis le 9 déc\./
    assert_includes squash(css_select("table tbody tr").text), "45 min"
  end

  test "a read that fails keeps the header, tabs and filters and says so with a 500" do
    sign_in_as @member
    stub_any_instance(Repositories::Analytics::UserUsageReadRepository, :page, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get team_dashboard_users_path
    end

    assert_response :internal_server_error
    assert_select "[role=alert]"
    assert_select "nav[aria-label='Onglets du Cockpit']"
    assert_select "form[action='#{team_dashboard_users_path}']"
    assert_select "table", 0
  end

  test "a page costs a handful of queries" do
    5.times { student(created: Date.current - 2) }
    sign_in_as @member
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" || payload[:cached] || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/) }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get team_dashboard_users_path }

    assert_response :success
    assert_operator count, :<=, 12, "#{count} requêtes"
  end

  test "a policy that refuses answers 404 without reading anything" do
    sign_in_as @member
    policy = Policies::Analytics::ReadCockpitPolicy
    policy.singleton_class.send(:define_method, :new) { |*| Class.new { def call(actor:) = Shared::Result.failure(:forbidden) }.new }
    begin
      get team_dashboard_users_path
    ensure
      policy.singleton_class.send(:remove_method, :new)
    end

    assert_response :not_found
  end
end
