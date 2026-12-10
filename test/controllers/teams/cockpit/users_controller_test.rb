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

  def awa_with_figures
    one = student(first_name: "Awa", last_name: "Koné", contact: "0701020304", origin_source: "whatsapp", created: Date.new(2026, 12, 1))
    3.times { create_exercise_session(student: one, status: "completed") }
    create_exercise_session(student: one, status: "started")
    [ Date.current - 3, Date.current - 20 ].each { log_active_day(one.id, on: it) }
    Orm::AnalyticsDailyPresence.create!(user_id: one.id, day: Date.current - 1, seconds: 1800, last_beat_at: Time.current)
    Orm::AnalyticsDailyPresence.create!(user_id: one.id, day: Date.current - 10, seconds: 3600, last_beat_at: Time.current)
  end

  test "a list row shows the exercises, active days, times, origin and sign-up date of that person, not of the next one" do
    student(first_name: "Zoé", last_name: "Diaby", created: Date.new(2026, 6, 15))
    awa_with_figures

    open_users

    cells = ->(name) { css_select("table tbody tr").find { it.text.include?(name) }.css("th, td").map { squash(it.text) } }
    awa = cells.call("Koné")
    assert_equal [ "1 déc.", "4", "3", "30 min", "1 h 30", "whatsapp" ], [ awa[3], awa[5], awa[6], awa[7], awa[8], awa[10] ]
    zoe = cells.call("Diaby")
    assert_equal [ "15 juin", "0", "0", "0 min", "0 min", "—" ], [ zoe[3], zoe[5], zoe[6], zoe[7], zoe[8], zoe[10] ]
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

    class_b = create_classroom(school: @school, name: "4ème B")
    student(classroom: class_b, first_name: "Other")
    get team_dashboard_users_path(school: @school.public_id, classroom: class_b.public_id)
    assert_select "table tbody tr", 1
    assert_select "table tbody tr", text: /Other/
    get team_dashboard_users_path(school: @school.public_id, classroom: @class_a.public_id)
    assert_select "table tbody tr", 1
    assert_select "table tbody tr", text: /Mine/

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

  test "a call list that fails is treated as a refusal: 404, no crash" do
    sign_in_as @member
    stub_any_instance(UseCases::Analytics::BuildCallList, :call, ->(**) { Shared::Result.failure(:forbidden) }) do
      get team_dashboard_users_path
    end

    assert_response :not_found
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
  # --- La fiche (Lot C) ---

  def open_sheet(user) = (sign_in_as @member; get team_dashboard_user_path(user.public_id))

  test "the sheet shows the numbers, the contact, the follow-up and the way back to the role list" do
    one = student(first_name: "Awa", last_name: "Koné", contact: "0701020304")
    log_active_day(one.id, on: Date.current - 1)
    Orm::AnalyticsDailyPresence.create!(user_id: one.id, day: Date.current, seconds: 1800, last_beat_at: Time.current)
    open_sheet(one)

    assert_response :success
    assert_select "h1", "Awa Koné"
    assert_select "a[href='#{team_dashboard_users_path(role: :students)}']", text: /Élèves/
    text = squash(css_select("main").text)
    assert_includes text, "Élève · Lycée Alpha · 3ème A"
    assert_includes text, "07 01 02 03 04"
    assert_includes text, "aujourd'hui"
    assert_includes text, "30 min"
    assert_includes text, "Pas encore contacté"
    assert_select "section#interview form[action='#{team_dashboard_user_interview_path(one.public_id)}'] textarea[name=notes][maxlength='2000']"
    assert_select "section#interview button[name=step][value=contacted]"
    assert_select "section#interview button[name=step][value=interviewed]"
    assert_select "section#interview button[name=step][value=notes]"
  end

  test "the sheet shows each figure under its own label" do
    one = student(first_name: "Awa", last_name: "Koné", contact: "0701020304", origin_source: "whatsapp")
    3.times { create_exercise_session(student: one, status: "completed") }
    [ Date.current - 3, Date.current - 20 ].each { log_active_day(one.id, on: it) }
    Orm::AnalyticsDailyPresence.create!(user_id: one.id, day: Date.current - 1, seconds: 1800, last_beat_at: Time.current)
    Orm::AnalyticsDailyPresence.create!(user_id: one.id, day: Date.current - 10, seconds: 3600, last_beat_at: Time.current)
    open_sheet(one)

    figure = ->(label) { css_select("section#figures dl div, dl div").find { squash(it.css("dt").text) == label }&.css("dd")&.text&.then { squash(it) } }
    assert_equal "4", figure.call("Jours actifs (30 j)")
    assert_equal "3", figure.call("Exercices terminés")
    assert_equal "30 min", figure.call("Temps 7 j")
    assert_equal "1 h 30", figure.call("Temps 30 j")
    assert_equal "whatsapp", figure.call("Origine")
  end

  test "the contact buttons carry the number and the invitation in the student's tutoiement, signed with the team member's first name" do
    one = student(first_name: "Awa", last_name: "Koné", contact: "0701020304")
    @member.update!(first_name: "Fatou")
    open_sheet(one)

    assert_select "a[href='tel:+2250701020304'][aria-label='Appeler Awa Koné']", text: "Appeler"
    link = css_select("a[aria-label='Écrire sur WhatsApp à Awa Koné']").sole
    assert_equal "_blank", link["target"]
    assert_includes link["rel"], "noopener"
    assert link["href"].start_with?("https://wa.me/2250701020304?text=")
    message = CGI.unescape(link["href"].split("text=", 2).last)
    assert_includes message, "Bonjour Awa, c'est Fatou de l'équipe Lnclass."
    assert_includes message, "accepterais-tu un appel de 15 minutes"
    assert_not_includes link["href"], " "
  end

  test "a teacher is addressed with vous and by first and last name" do
    teacher = create_teacher(first_name: "Mariam", last_name: "Traoré", contact: "0505050505")
    open_sheet(teacher)

    link = css_select("a[aria-label^='Écrire sur WhatsApp']").sole
    message = CGI.unescape(link["href"].split("text=", 2).last)
    assert_includes message, "Bonjour Mariam Traoré,"
    assert_includes message, "Vous utilisez Lnclass"
    assert_includes message, "accepteriez-vous un appel de 15 minutes"
  end

  test "without a number there is a sentence and no button" do
    one = student
    one.update_columns(contact: nil)
    open_sheet(one)

    assert_includes squash(css_select("main").text), "Pas de numéro enregistré."
    assert_select "a[href^='tel:']", 0
    assert_select "a[href^='https://wa.me']", 0
  end

  test "the sheet lists at most 30 facts, newest first, in French, without any raw property nor the active day" do
    one = student
    35.times { |i| log_event("exercise_completed", at: Time.current - (i + 1).hours, user_id: one.id, properties: { "exercise_id" => 987_650 + i, "score" => 17 }) }
    log_active_day(one.id, on: Date.current)
    log_event("push_sent", at: Time.current - 1.minute, user_id: one.id, properties: { "motive" => "streak" })
    open_sheet(one)

    items = css_select("section[aria-labelledby=activity-title] ol li")
    assert_equal 30, items.size
    assert_includes items.first.text, "A reçu une notification"
    assert_includes items[1].text, "A terminé un exercice"
    assert_equal items.map { it.at_css("time")["datetime"] }.sort.reverse, items.map { it.at_css("time")["datetime"] }
    assert_not_includes response.body, "987650"
    assert_not_includes response.body, "streak"
    assert_not_includes squash(css_select("section[aria-labelledby=activity-title]").text), "active_day"
  end

  test "an empty journal says so" do
    open_sheet(student)

    assert_includes squash(css_select("main").text), "Aucune action enregistrée ces 90 derniers jours."
  end

  test "the follow-up state and its author are shown" do
    one = student
    Orm::AnalyticsUserInterview.create!(user_id: one.id, contacted_at: Time.current, interviewed_at: Time.current, notes: "Très motivée", updated_by_id: @member.id)
    open_sheet(one)

    assert_includes squash(css_select("section#interview").text), "Entretien fait le 10 déc."
    assert_includes squash(css_select("section#interview").text), "Modifié par #{@member.first_name} le 10 déc. à 10 h 00"
    assert_select "textarea[name=notes]", text: /Très motivée/
    assert_select "button[name=step][value=contacted]", 0
    assert_select "button[name=step][value=interviewed]", 0
  end

  test "an unknown, anonymized or team person is 404, a non-member too" do
    anonymous = create_student(anonymized_at: Time.current)
    sign_in_as @member
    [ "nope", anonymous.public_id, @member.public_id, "x" * 200 ].each do |id|
      get team_dashboard_user_path(id)

      assert_response :not_found
    end
    sign_out
    [ create_teacher, create_school_admin, student ].each do |user|
      sign_in_as user
      get team_dashboard_user_path(student.public_id)

      assert_response :not_found
      sign_out
    end
  end

  test "a read failure on the sheet answers 500 and keeps the header" do
    one = student
    sign_in_as @member
    Queries::Analytics::UserUsageQuery.class_eval { alias_method :__orig_find, :find; define_method(:find) { |**| raise ActiveRecord::StatementInvalid, "boom" } }
    begin
      get team_dashboard_user_path(one.public_id)
    ensure
      Queries::Analytics::UserUsageQuery.class_eval { alias_method :find, :__orig_find; remove_method :__orig_find }
    end

    assert_response :internal_server_error
  end
end
