require "test_helper"

# DS-09, DS-10, DS-11 (ADR-0065, UDR-0052), AD-02 to AD-08 (UDR-0074): the direction's home and the page of a classroom,
# read by the school management of its own school only. Another school's classroom is a 404, any other role a 403, a
# visitor signs in first.
class SchoolAdmin::ClassroomsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @school = create_school(name: "Lycée Moderne de Bouaké")
    @admin = create_school_admin(school: @school)
    @level = create_level(name: "2nde", position: 5)
    @classroom = create_classroom(school: @school, level: @level, name: "2nde C 1")
    @other = create_classroom(school: create_school(name: "Lycée Classique d'Abidjan"), level: @level, name: "Tle D 9")
    create_student(classroom: @other, first_name: "Intrus", last_name: "Ailleurs")
  end

  def tc(key, **) = I18n.t("school_admin.classrooms.#{key}", **)
  def pages = [ school_admin_classrooms_path, school_admin_classroom_path(@classroom.public_id) ]

  def handed_in(student, assignment, score)
    create_exercise_session(student:, status: "completed", score_percent: score, classroom_assignment_id: assignment.id)
  end

  test "DS-11: a student, a teacher, a team member and a detached school admin receive 403" do
    [ create_student, create_teacher(school: @school), create_team_member, create_user(role: "school_admin") ].each do |outsider|
      sign_in_as outsider

      pages.each do |path|
        get path
        assert_response :forbidden, "#{outsider.role} on #{path}"
      end
      sign_out
    end
  end

  test "DS-11: a visitor is sent to sign in" do
    pages.each do |path|
      get path
      assert_redirected_to new_session_path
    end
  end

  test "DS-10: another school's classroom, an unknown one and an archived one give 404" do
    archived = create_classroom(school: @school, level: @level, name: "2nde C 9", status: "archived")
    sign_in_as @admin

    [ @other.public_id, "inconnu", archived.public_id ].each do |public_id|
      get school_admin_classroom_path(public_id)
      assert_response :not_found, public_id
    end
  end

  # CA-12 (entrée), UDR suivi-de-la-classe-sur-une-lecon §3.6 : « Fiches à revoir » sur la page d'une classe de la direction.
  # accueil-enseignant-actions §3.5 : le bloc du lien est celui de l'enseignant ; la direction, qui reçoit déjà le lien d'inscription
  # de sa classe, y lit aussi le code (même accès, aucun droit de plus).
  test "CA-7 : la direction lit le code de sa classe dans le bloc du lien" do
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    assert_select "#classroom_link #classroom_code p.select-all", text: Entities::Classroom::JoinCode.display(@classroom.reload.join_code)
  end

  test "CA-12 : la direction voit les fiches à revoir de sa classe, chaque ligne ouvre la leçon dans la classe" do
    course = create_course(level: @level, name: "Géométrie")
    thales = create_essential(course:, name: "Théorème de Thalès")
    [ "Awa", "Bintou" ].each do |name|
      student = create_student(classroom: @classroom, first_name: name, last_name: "Test")
      source = create_exercise_session(student:, exercise: create_exercise(essential: thales, questions: 1), status: "completed",
                                       score_percent: 30)
      create_gap(student:, essential: thales, source_session: source)
    end
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#classroom_gaps h2", text: I18n.t("classroom.classrooms.gaps.title")
    assert_select "#classroom_gaps li a[href='#{classroom_course_path(@classroom.public_id, course.slug, anchor: "notion-#{thales.slug}")}']",
                  text: "Théorème de Thalès"
    assert_select "#classroom_gaps li", text: /#{I18n.t("classroom.classrooms.gaps.students", count: 2)}/
  end

  test "CA-12 : sans fiche à revoir, la direction n'a pas d'encadré, ni de jours de séance" do
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#classroom_gaps", 0
    assert_select "#classroom_session_days", 0
  end

  def tca(key, **) = tc("adoption.#{key}", **)

  # Students of a classroom, each handing in the first `handed` assignments given this week.
  def fill(klass, students:, assignments:, handed: [])
    teacher = create_teacher(school: @school, classrooms: [ klass ])
    given = Array.new(assignments) { create_assignment(classroom: klass, by: teacher) }
    Array.new(students) do |index|
      create_student(classroom: klass).tap { |student| given.first(handed.fetch(index, 0)).each { handed_in(student, it, 50) } }
    end
  end

  def give(teacher, days_ago)
    log_event("assignment_created", at: Time.current - days_ago.days, user_id: teacher.id, role: "teacher", school_id: @school.id)
  end

  def teacher_with_class(first_name, name: "Test", level: @level)
    klass = create_classroom(school: @school, level:, name: "Classe #{first_name}")
    create_teacher(school: @school, first_name:, last_name: name, classrooms: [ klass ])
  end

  def whatsapp_text(href) = Rack::Utils.parse_query(URI.parse(href).query).fetch("text")

  # Accueil de la direction (UDR accueil-direction-adoption-des-enseignants) : l'adoption d'abord, trois chiffres, des
  # lignes de niveau, « À surveiller » absent sans ligne, les annonces, puis « Chercher un élève ». Aucun rouge.
  test "§3.1: the home greets by first name, names the school and the 7 days, and holds one h1 and its sections in order" do
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_response :success
    assert_select "title", text: "#{tc('index.page_title')} · Direction · Lnclass"
    assert_select "h1", count: 1, text: tc("index.greeting", name: @admin.first_name)
    today = Time.zone.today
    assert_select "header p, main p", text: tc("index.subtitle", school: "Lycée Moderne de Bouaké", from: I18n.l(today - 6, format: "%-d %b"),
                                                                to: I18n.l(today, format: "%-d %b"))
    assert_select "nav a[aria-current=page][href=?]", school_admin_classrooms_path, text: I18n.t("shared.navigation.home")
    ids = css_select("main [id]").map { it["id"] } & %w[direction_home_adoption direction_home_figures direction_home_levels
                                                           direction_home_watch direction_home_student_search]
    assert_equal %w[direction_home_adoption direction_home_figures direction_home_levels direction_home_watch direction_home_student_search], ids
    assert_select "#direction_home_school, #direction_home_activity, #direction_home_level_bubbles, #signal_legend, turbo-frame#direction_home_activity_feed", count: 0
    assert_select "[class*=signal-], [class*=text-error], [class*=bg-error]", count: 0, message: "D3 : plus de rouge dans l'espace direction"
    assert_no_match(/Rien à signaler|Travail des élèves|Faits seul/, response.body)
  end

  test "§3.2: the adoption card says « N sur M ont donné un devoir », in words and in a bar, never a percentage" do
    give(teacher_with_class("Awa"), 1)
    give(teacher_with_class("Koffi"), 6)
    teacher_with_class("Bintou")
    sign_in_as @admin

    get school_admin_classrooms_path

    title = tca("title", count: 2, adopted: 2, total: 3)
    assert_equal "2 sur 3 ont donné un devoir", title
    assert_select "#direction_home_adoption" do
      assert_select "p", text: tca("label")
      assert_select "h2.text-2xl.tabular-nums", text: title
      assert_select "[role=progressbar][aria-label=?][aria-valuenow='2'][aria-valuemax='3']", title
      assert_select "[class*=bg-brand]"
    end
    assert_no_match(/\d+\s?%/, css_select("#direction_home_adoption").text)
  end

  test "§3.2: the title agrees in the singular: « 1 sur 1 a donné un devoir »" do
    give(teacher_with_class("Awa"), 0)
    @school.reload
    assert_equal 1, Orm::TeacherSchool.where(school: @school).count
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_adoption h2", text: "1 sur 1 a donné un devoir"
  end

  test "§3.2: an idle teacher is a row with the gap in weeks, the classes, and « Lui écrire », a WhatsApp link with a ready message and no number" do
    awa = teacher_with_class("Awa", name: "Koné")
    give(awa, 21)
    sign_in_as @admin

    get school_admin_classrooms_path

    row = css_select("#direction_home_adoption li").find { it.text.include?("Awa Koné") }
    assert_not_nil row
    assert_includes row.text.squish, tca("inactive.detail", gap: tca("gap.weeks", count: 3), classes: tca("classes", count: 1))
    assert_includes row.text, "aucun devoir depuis 3 semaines"
    link = row.at_css("a")
    assert_equal tca("write"), link.text.strip
    assert_equal [ "_blank", "noopener" ], [ link["target"], link["rel"] ]
    assert_equal tca("write_message", first_name: "Awa"), whatsapp_text(link["href"])
    assert_match(%r{\Ahttps://wa\.me/\?text=}, link["href"], "a share link, with no phone number")
    assert_no_match(/tel:|wa\.me\/\d/, css_select("#direction_home_adoption").to_s)
    assert_select "#direction_home_adoption li span.bg-warning-soft span.text-warning", text: "AK"
  end

  test "§3.2: a teacher who never gave an assignment reads « jamais », never a number of days" do
    teacher_with_class("Awa", name: "Koné")
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_adoption li", text: /#{Regexp.escape(tca('inactive.never_detail', classes: tca('classes', count: 1)))}/
    assert_match(/jamais/, css_select("#direction_home_adoption li").text)
    assert_no_match(/\d+ jours/, css_select("#direction_home_adoption").text)
  end

  test "§3.2: a teacher without classroom is a row « inscrit, pas encore de classe » with « Envoyer le lien », a POST that records the share" do
    awa = create_teacher(school: @school, first_name: "Awa", last_name: "Koné")
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_adoption li", text: /#{Regexp.escape(tca('without_classroom.detail'))}/
    assert_select "#direction_home_adoption li span.bg-tint-green span.text-ink", text: "AK"
    assert_select "#direction_home_adoption form[action=?][method=post][target=_blank] button", school_admin_school_link_share_path(teacher: awa.public_id),
                  text: tca("send_link")
  end

  test "§3.2: idle teachers come first, then those without classroom; three rows, then « Voir plus (n) » folds the rest" do
    2.times { |index| give(teacher_with_class("Idle#{index}"), 20 + index) }
    2.times { |index| create_teacher(school: @school, first_name: "Sans#{index}", last_name: "Classe") }
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_adoption ul li[hidden]", count: 1
    assert_select "#direction_home_adoption button[data-action='reveal#more']", text: I18n.t("shared.screens.more", count: 1)
    names = css_select("#direction_home_adoption ul li").map { it.text.squish[/Idle\d|Sans\d/] }
    assert_equal %w[Idle1 Idle0 Sans0 Sans1], names
  end

  test "§3.2: when everyone gave an assignment this week, the card has no row" do
    give(teacher_with_class("Awa"), 2)
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_adoption ul", count: 0
  end

  test "§3.5: a school without teacher says « Aucun enseignant inscrit » and invites them; no « 0 sur 0 »" do
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_adoption" do
      assert_select "h2", text: tca("empty.title")
      assert_select "a[href=?]", school_admin_school_path(anchor: "school_link"), text: tca("empty.action")
      assert_select "[role=progressbar]", count: 0
    end
    assert_no_match(/0 sur 0/, response.body)
  end

  test "§3.2: another school's teacher, and a teacher's classes elsewhere, never show" do
    foreign = create_teacher(school: create_school(name: "Lycée Classique d'Abidjan"), first_name: "Intruse", last_name: "Ailleurs")
    give(foreign, 30)
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_no_match(/Intruse|Ailleurs|Lycée Classique/, response.body)
  end

  test "§3.3: three figures: students who worked, assignments handed in, classrooms; each count as « N sur M »" do
    fill(@classroom, students: 3, assignments: 2, handed: [ 2, 1 ])
    create_exercise_session(student: Orm::ClassroomStudent.where(classroom: @classroom).first.student, status: "completed", completed_at: 1.day.ago)
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "ul#direction_home_figures.grid.grid-cols-3 > li.rounded-card.bg-white", count: 3
    assert_select "#direction_home_figures li:nth-child(1)", text: /2 sur 3\s+#{Regexp.escape(tc('figures.students_worked'))}/
    assert_select "#direction_home_figures li:nth-child(2)", text: /3 sur 6\s+#{Regexp.escape(tc('figures.submitted'))}/
    assert_select "#direction_home_figures li:nth-child(3)", text: /1\s+#{Regexp.escape(tc('figures.classrooms', count: 1))}/
  end

  test "§3.3: a denominator at 0 is written « — », never « 0 sur 0 » nor « 0 % »" do
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_figures li:nth-child(1)", text: /—\s+#{Regexp.escape(tc('figures.students_worked'))}/
    assert_select "#direction_home_figures li:nth-child(2)", text: /—\s+#{Regexp.escape(tc('figures.submitted'))}/
    assert_no_match(/0 sur 0|0 %/, css_select("#direction_home_figures").text)
  end

  test "§3.3: the change in students who worked is said in words, a sign and an arrow, against the week before" do
    students = Array.new(4) { create_student(classroom: @classroom) }
    students.first(3).each { create_exercise_session(student: it, status: "completed", completed_at: 1.day.ago) }
    create_exercise_session(student: students.first, status: "completed", completed_at: 9.days.ago)
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_figures li:nth-child(1)", text: /#{Regexp.escape(tc('figures.change.up', count: 2))}/
    assert_equal "↑ 2 de plus", tc("figures.change.up", count: 2)
    assert_equal [ "↓ 1 de moins", "= autant que la semaine d'avant" ], [ tc("figures.change.down", count: 1), tc("figures.change.same") ]
  end

  test "§3.4: one flat row per level with a bar and « N sur M », all the same blue, the whole row leading to the level" do
    fill(create_classroom(school: @school, level: create_level(name: "6ème", position: 1), name: "6ème 1"), students: 2, assignments: 1, handed: [ 1, 1 ])
    fill(@classroom, students: 4, assignments: 2, handed: [ 1 ])
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "section#direction_home_levels h2", text: tc("levels.title")
    assert_select "#direction_home_levels ul > li", count: 2 do |rows|
      assert_equal [ "6ème", "2nde" ], rows.map { it.text.squish[/6ème|2nde/] }
    end
    assert_select "#direction_home_levels a[href=?]", school_admin_level_path("6eme"), text: /6ème.*2 sur 2/m
    assert_select "#direction_home_levels a[href=?]", school_admin_level_path("2nde"), text: /2nde.*1 sur 8/m
    assert_select "#direction_home_levels [role=progressbar]", count: 2
    assert_select "#direction_home_levels [class*=signal], #direction_home_levels svg.text-warning", count: 0
  end

  test "§3.4: only the weakest level carries a detail, a count and no judgement" do
    fill(create_classroom(school: @school, level: create_level(name: "6ème", position: 1), name: "6ème 1"), students: 2, assignments: 1, handed: [ 1, 1 ])
    fill(@classroom, students: 4, assignments: 10, handed: [ 2 ])
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_levels li", text: /#{Regexp.escape(tc('levels.weakest', level: '2nde', count: 2, submitted: 2, expected: 40))}/
    assert_equal "2nde : 2 devoirs rendus sur 40 attendus ces 7 jours", tc("levels.weakest", level: "2nde", count: 2, submitted: 2, expected: 40)
    assert_select "#direction_home_levels li", text: /attendus ces 7 jours/, count: 1
  end

  test "§3.4: a level with no assignment this week reads « — » and has no detail" do
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_levels li", text: /2nde.*—/m
    assert_no_match(/attendus ces/, css_select("#direction_home_levels").text)
  end

  test "§3.4: more than three levels fold behind « Voir plus (n) »" do
    %w[6ème 5ème 4ème].each_with_index { |name, index| create_classroom(school: @school, level: create_level(name:, position: index + 1), name: "#{name} 1") }
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_levels li", count: 4
    assert_select "#direction_home_levels li[hidden]", count: 1
    assert_select "#direction_home_levels button", text: I18n.t("shared.screens.more", count: 1)
  end

  test "§3.4: without an active classroom this year, « Niveaux » says so and leads to « Établissement »" do
    @classroom.update!(status: "archived", archived_at: Time.current)
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_response :success
    assert_select "ul#direction_home_figures li:nth-child(3)", text: /0\s+#{tc('figures.classrooms', count: 0)}/
    assert_select "#direction_home_levels" do
      assert_select "ul", count: 0
      assert_select "p", text: tc("levels.empty.title")
      assert_select "a[href=?]", school_admin_school_path, text: tc("levels.empty.action")
    end
  end

  test "§3.5: « À surveiller » lists the class alerts, a neutral icon for a finding, with the link where the direction acts" do
    create_student(classroom: @classroom)
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "section#direction_home_watch h2", text: tc("watch.title")
    assert_select "#alert_without_teacher", text: /#{Regexp.escape(tc('watch.alerts.without_teacher', count: 1, names: '2nde C 1'))}/
    assert_select "#alert_without_teacher a[href=?]", school_admin_school_path(anchor: "school_link"), text: tc("watch.links.invite")
    assert_select "#alert_without_teacher svg.text-mute[aria-hidden=true]"
    assert_select "#alert_idle_classrooms", text: /#{Regexp.escape(tc('watch.alerts.idle_classrooms', count: 1, names: '2nde C 1'))}/
    assert_select "#alert_idle_classrooms svg.text-warning[aria-hidden=true]"
    assert_select "#alert_idle_classrooms a[href=?]", school_admin_classroom_path(@classroom.public_id), text: tc("watch.links.classroom")
  end

  test "§3.5: an empty classroom leads to its page (its code); several idle classrooms lead to the level of the first" do
    second = create_classroom(school: @school, level: @level, name: "2nde C 2")
    create_student(classroom: @classroom)
    create_student(classroom: second)
    create_classroom(school: @school, level: @level, name: "2nde C 3")
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#alert_without_students a[href=?]", school_admin_classroom_path(Orm::Classroom.find_by!(name: "2nde C 3").public_id), text: tc("watch.links.classroom")
    assert_select "#alert_idle_classrooms a[href=?]", school_admin_level_path(@level.slug), text: tc("watch.links.level")
  end

  test "§3.5: an alert names three classrooms at most, then « et N autres »; two or three read as a sentence" do
    %w[2nde\ C\ 2 2nde\ C\ 3 2nde\ C\ 4 2nde\ C\ 5].each { create_classroom(school: @school, level: @level, name: it) }
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#alert_without_teacher", text: /5 classes sans enseignant : 2nde C 1, 2nde C 2, 2nde C 3 et 2 autres/

    Orm::Classroom.where(name: [ "2nde C 4", "2nde C 5" ]).destroy_all
    Rails.cache.clear
    get school_admin_classrooms_path

    assert_select "#alert_without_teacher", text: /3 classes sans enseignant : 2nde C 1, 2nde C 2 et 2nde C 3/
    assert_equal "a, b et 1 autre", tc("watch.alerts.names_more", names: "a, b", count: 1)
  end

  test "§3.5: an inactive school alerts first and leads to the « Établissement » page" do
    @school.update!(status: "inactive")
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_response :success
    assert_select "#direction_home_watch li:first-child#alert_inactive" do
      assert_select "span", text: /#{Regexp.escape(tc('watch.alerts.inactive'))}/
      assert_select "a[href=?]", school_admin_school_path, text: tc("watch.links.school")
    end
  end

  test "§3.5: without any alert, « À surveiller » is absent, and nothing says « Rien à signaler »" do
    fill(@classroom, students: 2, assignments: 1, handed: [ 1 ])
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_watch", count: 0
    assert_no_match(/Rien à signaler/, response.body)
  end

  test "§3.6: « Chercher un élève » is a plain grey field with a placeholder and an accessible name, and no visible button" do
    sign_in_as @admin

    get school_admin_classrooms_path

    assert_select "#direction_home_student_search" do
      assert_select "form[role=search][method=get][action=?]", school_admin_student_search_path
      assert_select "input[type=search][name=q].bg-line.min-h-tap[aria-label=?][placeholder=?]", I18n.t("school_admin.student_searches.form.home_label"),
                    I18n.t("school_admin.student_searches.form.home_placeholder")
      assert_select "input.border, input[class*=border-]", count: 0
      assert_select "button.sr-only"
    end
  end

  test "§3.7: when the figures cannot be read, the error is reported and the page says so, with the arrivals and the search still there" do
    create_school_admin(school: @school, first_name: "Aya")
    sign_in_as @admin

    report = assert_error_reported(ActiveRecord::ConnectionTimeoutError) do
      stub_any_instance(Queries::School::DirectionHomeQuery, :call, ->(**) { raise ActiveRecord::ConnectionTimeoutError, "pool épuisé" }) do
        get school_admin_classrooms_path
      end
    end

    assert report.handled
    assert_response :success
    assert_select "[role=alert]", text: /#{Regexp.escape(tc('index.error.title'))}/
    assert_select "[role=alert] a[href=?]", school_admin_classrooms_path, text: tc("index.error.retry")
    assert_select "#staff_arrivals", count: 1
    assert_select "#direction_home_student_search form", count: 1
    assert_select "#direction_home_adoption, #direction_home_figures, #direction_home_levels", count: 0
    assert_select "h1", text: tc("index.greeting", name: @admin.first_name)
  end

  test "§3.1: the rank without the gesture to invite still reads the card, the figures and the levels" do
    give(teacher_with_class("Awa"), 21)
    sign_in_as create_school_admin(school: @school, position: "secretary")

    get school_admin_classrooms_path

    assert_response :success
    assert_select "#direction_home_adoption, #direction_home_figures, #direction_home_levels", count: 3
  end

  test "DS-09: the classroom page shows its figures, then each student handed in over given and their medals" do
    teacher = create_teacher(school: @school)
    given = create_assignment(classroom: @classroom, by: teacher)
    create_assignment(classroom: @classroom, by: teacher)
    aya = create_student(classroom: @classroom, first_name: "Aya", last_name: "Bamba")
    koffi = create_student(classroom: @classroom, first_name: "Koffi", last_name: "Diallo")
    session = handed_in(aya, given, 72)
    create_badge(student: aya, exercise: session.exercise, level: "silver", session:)
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "main nav[aria-label=?] a[href=?]", I18n.t("components.back_link.label"), school_admin_level_path("2nde"),
                  text: "2nde"
    assert_select "h1", count: 1, text: "2nde C 1"
    assert_select "p", text: tc("show.subtitle", level: "2nde", count: 2)
    assert_select "nav a[aria-current=page]", text: I18n.t("shared.navigation.home")
    assert_select "ul#classroom_figures li", count: 3
    assert_select "ul#classroom_figures li", text: /2\s+#{tc('show.figures.assignments')}/
    assert_select "ul#classroom_figures li", text: /1 sur 4\s+#{tc('show.figures.submitted')}/
    assert_select "ul#classroom_figures li", text: /1 Argent\s+#{tc('show.figures.medals')}/
    assert_select "#classroom_students caption.sr-only", text: tc("show.caption", classroom: "2nde C 1")
    assert_select "#classroom_students th[scope=col]", count: 4
    assert_select "#classroom_students tbody tr", count: 2
    assert_select "tr#student_#{aya.public_id}" do
      assert_select "th[scope=row] p", text: "Aya Bamba"
      assert_select "td", text: "1 / 2"
      assert_select "td", text: /1 Argent/
    end
    assert_no_match(/72|%|moyenne|score moyen|taux de rendu/i, css_select("main").text)
    assert_select "tr#student_#{koffi.public_id}" do
      assert_select "th[scope=row] p", text: "Koffi Diallo"
      assert_select "td", text: "0 / 2"
      assert_select "td", text: "Pas encore"
    end
    assert_no_match(/#{aya.contact}/, response.body)
    assert_select "main form#student-work-search input[name=q]", count: 1
    assert_select "form#student-work-search button#student-work-search-submit-#{@classroom.public_id}[data-turbo-permanent]"
  end

  # Memo of remediation-comptee-faite: Aya fails X at 25 %, a gap opens on the fiche (ADR-0043), she then does Y in
  # remediation at 80 % (StartExerciseSession#new_session). Y is handed in on both pages, and the 80 % is in her average.
  test "an exercise done in remediation is handed in, and its score counts in the student's average" do
    teacher = create_teacher(school: @school)
    essential = create_essential
    x, y = Array.new(2) { create_exercise(essential:) }
    given_x, given_y = [ x, y ].map { create_assignment(classroom: @classroom, assignable: it, by: teacher) }
    aya = create_student(classroom: @classroom, first_name: "Aya", last_name: "Bamba")
    failed = create_exercise_session(student: aya, exercise: x, status: "completed", score_percent: 25,
                                     classroom_assignment_id: given_x.id)
    create_exercise_session(student: aya, exercise: y, status: "completed", score_percent: 80, classroom_assignment_id: given_y.id,
                            gap: create_gap(student: aya, essential:, source_session: failed))
    sign_in_as @admin

    get school_admin_level_path(@level.slug)

    assert_select "li#classroom_#{@classroom.public_id} li", text: /#{I18n.t('school_admin.levels.classroom_card.submitted', count: 2, total: 2)}/

    get school_admin_classroom_path(@classroom.public_id)

    assert_select "ul#classroom_figures li", text: /2 sur 2\s+#{tc('show.figures.submitted')}/
    assert_select "tr#student_#{aya.public_id}" do
      assert_select "th[scope=row] p", text: "Aya Bamba"
      assert_select "td", text: "2 / 2"
      assert_select "td", text: "Pas encore"
    end
  end

  test "a classroom without student keeps its figures and says it is empty" do
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "ul#classroom_figures li", count: 3
    assert_select "#classroom_students table", count: 0
    assert_select "#classroom_students", text: /#{tc('show.empty')}/
  end

  # AD-13 (UDR-0074 §3.9): the back link of a classroom leads to the page of its level, named after it.
  test "AD-13, FU-10, FU-11: the classroom page returns to its level by the common back link, never an arrow button" do
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    assert_select "main a", minimum: 1 do |links|
      assert_equal school_admin_level_path("2nde"), links.first["href"]
      assert_equal "2nde", links.first.text.strip
    end
    assert_select "main nav[aria-label=?] + div h1", I18n.t("components.back_link.label"), text: "2nde C 1"
    assert_no_match(/arrow-left/, response.body)
  end

  test "FU-06: both pages name the tab « Page · Direction · Lnclass »" do
    sign_in_as @admin

    get school_admin_classrooms_path
    assert_select "title", text: "#{tc('index.page_title')} · Direction · Lnclass"

    get school_admin_classroom_path(@classroom.public_id)
    assert_select "title", text: "2nde C 1 · Direction · Lnclass"
  end

  test "FU-21: the classroom page explains its figures and the medals" do
    create_student(classroom: @classroom, first_name: "Aya", last_name: "Bamba")
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    assert_select "ul#classroom_figures details div", text: tc("tips.submission_rate")
    assert_select "ul#classroom_figures details div", text: I18n.t("shared.info_tips.badges")
    assert_select "#classroom_students th[scope=col]", text: /#{tc('show.columns.medals')}/ do
      assert_select "details summary span.sr-only", text: "Aide : #{tc('show.columns.medals')}"
      assert_select "details div", text: I18n.t("shared.info_tips.badges")
    end
  end

  test "FU-49: the search lists only the matching students of this classroom, without case nor accents" do
    teacher = create_teacher(school: @school)
    given = create_assignment(classroom: @classroom, by: teacher)
    aya = create_student(classroom: @classroom, first_name: "Aya", last_name: "Bamba")
    create_student(classroom: @classroom, first_name: "Fanta", last_name: "Diabaté")
    create_student(classroom: @classroom, first_name: "Koffi", last_name: "Diallo")
    handed_in(aya, given, 72)
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id, q: "  DIABATE ")

    assert_response :success
    assert_select "form#student-work-search[method=get][role=search][aria-label=?][data-controller=search]",
                  tc("show.search.label") do |form|
      assert_equal "student_work_students", form.first["data-turbo-frame"]
      assert_select "input[name=q][value=DIABATE][data-action~='search#queue']"
      assert_select "[data-search-target=button]"
    end
    assert_select "turbo-frame#student_work_students" do
      assert_select "[aria-live=polite]", text: tc("show.search.count", count: 1)
      assert_select "tbody tr", count: 1
      assert_select "tbody th[scope=row] p", text: "Fanta Diabaté"
    end
    assert_select "p", text: tc("show.subtitle", level: "2nde", count: 3)
    assert_select "ul#classroom_figures li", text: /1 sur 3\s+#{tc('show.figures.submitted')}/
    assert_no_match(/Aya Bamba|Koffi Diallo|Intrus/, response.body)
  end

  test "FU-49: the search matches the start of a first name and never a student of another classroom" do
    create_student(classroom: @classroom, first_name: "Aya", last_name: "Bamba")
    create_student(classroom: @classroom, first_name: "Koffi", last_name: "Diallo")
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id, q: "int")

    assert_select "turbo-frame#student_work_students" do
      assert_select "[aria-live=polite]", text: tc("show.search.count", count: 0)
      assert_select "table", count: 0
      assert_select "h2, h3, p", text: tc("show.search.empty")
      assert_select "a[href=?][data-turbo-frame=_top]", school_admin_classroom_path(@classroom.public_id),
                    text: tc("show.search.clear")
    end
    assert_no_match(/Intrus/, response.body)

    get school_admin_classroom_path(@classroom.public_id, q: "aya")

    assert_select "#student_work_students tbody tr", count: 1
    assert_select "#student_work_students tbody th[scope=row] p", text: "Aya Bamba"
  end

  test "FU-49: a classroom without student offers no search" do
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id, q: "aya")

    assert_select "form#student-work-search", count: 0
    assert_select "#classroom_students", text: /#{tc('show.empty')}/
  end

  # IL-12, IL-13, IL-14 from the direction's page (ADR-0085 §4.5, UDR-0081 §3.6, §3.7): the link block above the three tiles,
  # then on the numbered lines the new arrivals, their arrival channel and « Retirer de la classe » in the line's ⋮ menu. The
  # gestures are those of the teacher's page (Lots C and D), under ManageClassroomMembersPolicy: its own school only.
  def tl(key, **) = I18n.t("classroom.classrooms.link.#{key}", **)
  def tr(key, **) = I18n.t("classroom.classrooms.roster.#{key}", **)
  def membership(student, classroom: @classroom) = Orm::ClassroomStudent.find_by!(classroom:, student:)

  test "IL-12: the link block sits above the three tiles, without its address in clear, even in an empty classroom" do
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    url = join_classroom_url(@classroom.reload.link_token)
    assert_response :success
    assert_operator response.body.index('id="classroom_link"'), :<, response.body.index('id="classroom_figures"')
    # The page fetched again after a removal is morphed: the block keeps « Copier le lien », shown by its controller.
    assert_select "#classroom_link_block_#{@classroom.public_id}[data-turbo-permanent] > #classroom_link"
    assert_select "#classroom_link" do
      assert_select "p#classroom_link_label", text: tl("label")
      assert_select "[data-clipboard-text-value=?] button[aria-label=?]", url, tl("copy_label"), text: tl("copy")
      assert_select "form[method=post][target=_blank][action$='/link-shares'] button#classroom_whatsapp_share", text: tl("whatsapp")
      assert_select "p", text: tl("hint")
      assert_select "button[aria-label=?]", tl("more_label")
      assert_select "[role=menuitem][aria-controls=change-classroom-link]", text: tl("change")
      assert_select "dialog#change-classroom-link form#change-classroom-link-form[action=?] input[name=_method][value=patch]",
                    classroom_link_path(@classroom.public_id)
    end
    assert_no_match url, css_select("#classroom_link").map(&:text).join
    assert_select "#classroom_students h2#classroom_roster_title", text: tr("title", count: 0)
    assert_select "#classroom_students", text: /#{tc('show.empty')}/
  end

  test "IL-12: the direction changes the link of its school's classroom; without JavaScript, it comes back to its page" do
    old = @classroom.reload.link_token
    sign_in_as @admin

    patch classroom_link_path(@classroom.public_id), as: :turbo_stream

    assert_response :success
    assert_not_equal old, @classroom.reload.link_token
    assert_select "turbo-stream[action=replace][target=classroom_link] template #classroom_link [data-clipboard-text-value=?]",
                  join_classroom_url(@classroom.link_token)

    page = school_admin_classroom_url(@classroom.public_id)
    patch classroom_link_path(@classroom.public_id), headers: { "HTTP_REFERER" => page }

    assert_redirected_to page
    follow_redirect!
    assert_select "#classroom_link [data-clipboard-text-value=?]", join_classroom_url(@classroom.reload.link_token)
  end

  test "IL-12: another school's classroom is a 404 for its page, its link and its students; nothing changes" do
    intruder = Orm::ClassroomStudent.find_by!(classroom: @other).student
    token = @other.reload.link_token
    sign_in_as @admin

    get school_admin_classroom_path(@other.public_id)
    assert_response :not_found
    patch classroom_link_path(@other.public_id), as: :turbo_stream
    assert_response :not_found
    delete classroom_student_path(@other.public_id, intruder.public_id), as: :turbo_stream
    assert_response :not_found

    assert_equal token, @other.reload.link_token
    assert_nil membership(intruder, classroom: @other).removed_at
    assert_no_match(/Intrus/, response.body)
  end

  test "IL-13: « Nouveau » and the arrival channel under each name, « 1 nouveau » in the list title, newcomers first" do
    koffi = create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao", joined_at: 2.days.ago)
    awa = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba", joined_via: "link", joined_at: 10.days.ago)
    ali = create_student(classroom: @classroom, first_name: "Ali", last_name: "Cissé", joined_via: "code", joined_at: 1.year.ago)
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    assert_select "#classroom_students h2#classroom_roster_title[tabindex='-1']", text: /#{tr('title', count: 3)}/ do
      assert_select "span", text: tr("new_count", count: 1)
    end
    assert_select "tr#student_#{koffi.public_id} th[scope=row]" do
      assert_select "p", text: "Koffi Yao"
      assert_select "span", text: tr("new")
      assert_select "p.text-xs.text-mute", text: tr("via.standard")
    end
    assert_select "tr#student_#{awa.public_id} th[scope=row]" do
      assert_select "span", text: tr("new"), count: 0
      assert_select "p.text-xs.text-mute", text: tr("via.link")
    end
    assert_select "tr#student_#{ali.public_id} th[scope=row]" do
      assert_select "span", text: tr("new"), count: 0
      assert_select "p", count: 1, text: "Ali Cissé"
    end
    # UDR-0081 §3.7 (challenger de la phase 5, E3) : le nouveau d'abord, puis les autres par nom, comme chez l'enseignant.
    assert_equal [ koffi, awa, ali ].map { "student_#{it.public_id}" }, css_select("#classroom_students tbody tr").map { it["id"] }
  end

  test "IL-14: each line's ⋮ menu removes its student after a confirmation naming them; the page then counts one less" do
    koffi = create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao")
    awa = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    sign_in_as @admin

    get school_admin_classroom_path(@classroom.public_id)

    dialog = "remove-student-#{koffi.public_id}"
    assert_select "#classroom_students th[scope=col] .sr-only", text: tc("show.columns.actions")
    assert_select "tr#student_#{koffi.public_id}" do
      assert_select "button[aria-haspopup=menu][aria-label=?]", tr("actions_label", name: "Koffi Yao")
      assert_select "[role=menuitem]", count: 1
      assert_select "[role=menuitem][aria-controls=?]", dialog, text: tr("remove")
      assert_select "dialog##{dialog}" do
        assert_select "h2", text: tr("remove_title", name: "Koffi Yao")
        assert_select "p", text: tr("remove_warning", name: "Koffi Yao")
        assert_select "form##{dialog}-form[action=?][data-turbo-frame=_top] input[name=_method][value=delete]",
                      classroom_student_path(@classroom.public_id, koffi.public_id)
        assert_select "button[type=submit][form=?]", "#{dialog}-form", text: tr("remove_confirm")
        assert_select "button", text: tr("cancel")
      end
    end
    # ADR-0085 §4.5: a student's public_id is on the line of the gesture, nowhere else.
    [ koffi, awa ].each do |student|
      assert_operator response.body.scan(student.public_id).size, :>, 0
      assert_equal response.body.scan(student.public_id).size, css_select("tr#student_#{student.public_id}").to_s.scan(student.public_id).size
    end

    delete classroom_student_path(@classroom.public_id, koffi.public_id), as: :turbo_stream

    assert_response :success
    assert_select "turbo-stream[action=remove][target=student_#{koffi.public_id}]"
    assert_select "turbo-stream[action=refresh]"
    assert_equal @admin.id, membership(koffi).removed_by_id

    get school_admin_classroom_path(@classroom.public_id)

    assert_select "p", text: tc("show.subtitle", level: "2nde", count: 1)
    assert_select "#classroom_students h2#classroom_roster_title", text: /\A\s*#{tr('title', count: 1)}\s+#{tr('new_count', count: 1)}\s*\z/
    assert_select "#classroom_students tbody tr", count: 1
    assert_no_match(/Koffi/, response.body)
  end

  # ID-10 (ADR-0077 §4.4, UDR-0070 §3.3, UDR-0074 §3.2): the arrival banner, between the greeting and the home's sections.
  def arrival(name, date, via) = tc("index.arrivals.line", name:, date:, via: tc("index.arrivals.via.#{via}"))
  def day(time) = I18n.l(time.to_date, format: :long).sub(/\A1 /, "1er ")

  test "ID-10: Kofi (10 days) reads the arrivals of Aya (2 days) and of the invited admin above the home's sections; Aya not hers" do
    kofi = create_school_admin(school: @school, first_name: "Kofi", last_name: "Yao", joined_via: "code", joined_at: 10.days.ago)
    aya = create_school_admin(school: @school, first_name: "Aya", last_name: "Koné", joined_via: "code", joined_at: 2.days.ago)
    create_school_admin(school: @school, first_name: "Gone", last_name: "Archivé", joined_via: "code", joined_at: 1.day.ago,
                        archived_at: 1.hour.ago)
    create_school_admin(school: create_school, first_name: "Zadi", last_name: "Ailleurs", joined_via: "code", joined_at: 1.day.ago)

    sign_in_as kofi
    get school_admin_classrooms_path

    assert_response :success
    assert_select "#staff_arrivals[role=status].mb-6.rounded-ln.bg-school\\/10.px-4.py-3.text-sm.text-ink + div.grid > #direction_home_adoption"
    assert_select "#staff_arrivals p", 2
    assert_select "#staff_arrivals p:nth-of-type(1)", text: arrival("#{@admin.first_name} #{@admin.last_name}", day(Time.current), :invitation)
    assert_select "#staff_arrivals p:nth-of-type(2)", text: arrival("Aya Koné", day(2.days.ago), :code)
    assert_select "#staff_arrivals button, #staff_arrivals a", 0
    [ "Archivé", "Ailleurs" ].each { assert_not_includes response.body, it }
    sign_out

    sign_in_as aya
    get school_admin_classrooms_path

    assert_select "#staff_arrivals p", 1
    assert_select "#staff_arrivals", text: /Aya Koné|Kofi Yao/, count: 0
  end

  test "ID-10: an arrival on the first of the month reads « 1er »" do
    travel_to Time.zone.local(2026, 10, 4, 9) do
      create_school_admin(school: @school, first_name: "Aya", last_name: "Koné", joined_via: "code", joined_at: Time.zone.local(2026, 10, 1, 8))

      sign_in_as @admin
      get school_admin_classrooms_path

      assert_select "#staff_arrivals p", text: arrival("Aya Koné", "1er octobre 2026", :code)
    end
  end

  test "ID-10: no arrival within 7 days, no banner" do
    Orm::SchoolStaff.where(user_id: @admin.id).update_all(created_at: 8.days.ago)
    create_school_admin(school: @school, joined_via: "code", joined_at: 8.days.ago)

    sign_in_as @admin
    get school_admin_classrooms_path

    assert_response :success
    assert_select "#staff_arrivals", 0
  end
end
