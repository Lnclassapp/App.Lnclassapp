require "test_helper"

# Pilotage produit, Lot I (UDR « accueil enseignant ») : « À faire aujourd'hui », la liste de démarrage, « Mes classes » sans retard orange,
# l'invite « Installer » après la première classe active. Le jour est figé : mercredi 9 décembre 2026 (année scolaire 2026-2027).
class Classroom::TeacherHomesGuidanceTest < ActionDispatch::IntegrationTest
  NOW = Time.zone.local(2026, 12, 9, 10, 0)

  setup do
    travel_to NOW
    @school = create_school(name: "Lycée Classique d'Abidjan")
    @svt = create_material(name: "SVT", category: "science")
    @tle = create_level(name: "Tle", position: 7)
    @classroom = create_classroom(school: @school, level: @tle, series: create_series(name: "D"), name: "Tle D 1", school_year: "2026-2027")
    @teacher = create_teacher(school: @school, material: @svt, classrooms: [ @classroom ])
    @course = create_course(material: @svt, level: @tle)
    @essential = create_essential(course: @course)
    @students = Array.new(4) { create_student(classroom: @classroom) }
  end

  def tl(key, **) = I18n.t("classroom.teacher_homes.#{key}", **)
  def including(text) = /#{Regexp.escape(text)}/
  def today = Date.current

  def assign(due:, classroom: @classroom, title: "Compter les syllabes #{due}", **)
    exercise = create_exercise(essential: @essential, title:)
    create_assignment(classroom:, assignable: exercise, by: @teacher, due_on: due, assigned_at: (due - 1).in_time_zone.change(hour: 10), **)
  end

  def hand_in(student, assignment) = create_exercise_session(student:, exercise: Orm::Exercise.find(assignment.assignable_id), status: "completed",
                                                           classroom_assignment: assignment)

  def log(name, user: @teacher, role: "teacher", on: today, classroom: @classroom, **properties)
    log_event(name, at: on, user_id: user.id, role:, school_id: @school.id, classroom_id: classroom&.id, properties:)
  end

  def get_home
    sign_in_as @teacher
    get teacher_home_path
    assert_response :success
  end

  # Une classe avec un devoir donné et rendu par tous : ni geste, ni liste de démarrage.
  def settle
    done = assign(due: today + 5)
    @students.each { hand_in(it, done) }
  end

  # ---- « À faire aujourd'hui » -----------------------------------------------------------------------------------------------

  test "chase: « Relancer 3 élèves de Tle D 1 », the assignment and when it was due, a WhatsApp POST button; the title is visible at every width" do
    assignment = assign(due: today - 2, title: "Compter les syllabes de vers")
    hand_in(@students.first, assignment)

    get_home

    assert_select "section#teacher_home_today h2#teacher_home_today_title:not(.sr-only)", text: "À faire aujourd'hui · 1"
    assert_select "li#today_chase_#{@classroom.public_id}" do
      assert_select "*", text: including("Relancer 3 élèves de Tle D 1")
      assert_select "*", text: including("« Compter les syllabes de vers » · échu lundi")
      assert_select "span.bg-warning-soft", text: "3"
      assert_select "form[action=?][method=post][target=_blank]", classroom_assignment_reminder_path(@classroom.public_id, assignment.public_id) do
        assert_select "button.min-h-tap", text: "WhatsApp"
      end
    end
  end

  test "chase: an assignment due more than 7 days ago reads « échu le 1 déc. »" do
    assign(due: today - 8)

    get_home

    assert_select "li#today_chase_#{@classroom.public_id}", text: including("échu le 1 déc.")
  end

  test "chase: after a reminder today the gesture is gone on reload; the day after it is back" do
    assignment = assign(due: today - 1)
    log("reminder_sent", assignment_id: assignment.id, count: 4, channel: "whatsapp")

    get_home

    assert_select "#teacher_home_today", 0
    travel_to NOW + 1.day
    get teacher_home_path
    assert_select "li#today_chase_#{@classroom.public_id}"
  end

  test "remediate: « Revoir la question 2 avec Tle D 1 », a link « Préparer » to the follow-up, no button to give it" do
    assignment = assign(due: today - 1)
    questions = Orm::Exercise.find(assignment.assignable_id).questions.order(:position).to_a
    @students.each do |student|
      session = hand_in(student, assignment)
      create_attempt(session:, question: questions.first, correct: true)
      create_attempt(session:, question: questions.second, correct: student == @students.first)
    end
    create_exercise(essential: @essential)

    get_home

    assert_select "li#today_remediate_#{@classroom.public_id}" do
      assert_select "a[href=?]", classroom_assignment_path(@classroom.public_id, assignment.public_id, anchor: "class_remediation") do
        assert_select "*", text: including("Revoir la question 2 avec Tle D 1")
        assert_select "*", text: including("3 élèves sur 4 se trompent · exercice de remédiation prêt")
        assert_select "span.bg-tint-pink", text: "Q2"
        assert_select "*", text: including("Préparer")
      end
      assert_select "form", 0
      assert_select "button", 0
    end
  end

  test "remediate: gone once the teacher opened the follow-up after the due date" do
    assignment = assign(due: today - 3)
    question = Orm::Exercise.find(assignment.assignable_id).questions.order(:position).first
    @students.each { create_attempt(session: hand_in(it, assignment), question:, correct: false) }
    create_exercise(essential: @essential)
    log("followup_viewed", object: "assignment", assignment_id: assignment.id, on: today - 1)

    get_home

    assert_select "#teacher_home_today", 0
  end

  test "assign next: « Donner le prochain devoir à Tle D 1 », 9 days since the last one, « Choisir » to the catalogue of the level" do
    assign(due: today - 8, status: "archived")

    get_home

    assert_select "li#today_assign_next_#{@classroom.public_id}" do
      assert_select "a[href=?]", courses_path(level: "tle", series: "d", material: "svt") do
        assert_select "*", text: including("Donner le prochain devoir à Tle D 1")
        assert_select "*", text: including("dernier devoir il y a 9 jours")
        assert_select "span.bg-tint-indigo", text: "Tle D"
        assert_select "*", text: including("Choisir")
      end
    end
  end

  test "one gesture per classroom, three shown, « Voir plus (n) » for the others, the title counts them all; no gesture for an empty classroom" do
    Array.new(4) do |index|
      create_classroom(school: @school, level: @tle, name: "Tle C #{index + 1}", school_year: "2026-2027").tap do |classroom|
        Orm::TeacherClassroom.create!(teacher: @teacher, classroom:)
        create_student(classroom:)
        assign(due: today - 1, classroom:)
      end
    end
    assign(due: today - 1)
    empty = create_classroom(school: @school, level: @tle, name: "Tle C 9", school_year: "2026-2027")
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom: empty)
    assign(due: today - 1, classroom: empty)

    get_home

    assert_select "h2#teacher_home_today_title", text: "À faire aujourd'hui · 5"
    assert_select "#teacher_home_today li[id^=today_chase_]", 5
    assert_select "#teacher_home_today li[id^=today_chase_][hidden]", 2
    assert_select "#teacher_home_today button[data-reveal-target=button]", text: "Voir plus (2)"
    assert_select "li#today_chase_#{empty.public_id}", 0
  end

  test "no gesture, no section: never « rien à faire »" do
    settle

    get_home

    assert_select "#teacher_home_today", 0
    assert_no_match(/rien à faire/i, response.body)
  end

  test "error: the list failed to load, the error is reported, an error state with a link back to the home replaces it, the other sections stay" do
    settle
    reported = []
    subscriber = Class.new { define_method(:report) { |error, **| reported << error } }.new
    Rails.error.subscribe(subscriber)
    sign_in_as @teacher

    stub_any_instance(Repositories::Classroom::TeacherGuidanceReadRepository, :today, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get teacher_home_path
    end

    assert_response :success
    assert_equal 1, reported.size
    assert_select "section#teacher_home_today [role=alert]" do
      assert_select "*", text: including(tl("today.error_title"))
      assert_select "a[href=?]", teacher_home_path, text: tl("today.retry")
    end
    assert_select "#teacher_home_classrooms li[id^=classroom_]", 1
  ensure
    Rails.error.unsubscribe(subscriber) if subscriber
  end

  test "refusal: a classroom of the school the teacher is not attached to gives no gesture" do
    stranger = create_classroom(school: @school, level: @tle, name: "Tle D 9", school_year: "2026-2027")
    create_student(classroom: stranger)
    settle
    assign(classroom: stranger, due: today - 2, title: "Devoir de l'autre classe")

    get_home

    assert_select "#teacher_home_today", 0
    assert_select "*", text: including("Tle D 9"), count: 0
  end

  test "refusal: an assignment of a subject the teacher does not teach in the school gives neither chase nor remediation" do
    settle
    maths = create_material(name: "Maths")
    foreign = create_exercise(essential: create_essential(course: create_course(material: maths, level: @tle)), title: "Devoir de maths")
    create_assignment(classroom: @classroom, assignable: foreign, by: @teacher, due_on: today - 2, assigned_at: (today - 3).in_time_zone.change(hour: 10))

    get_home

    assert_select "#teacher_home_today", 0
    assert_select "*", text: including("Devoir de maths"), count: 0
  end

  test "error: the getting-started list failed to load, the error is reported, the list is not shown, the other sections stay" do
    reported = []
    subscriber = Class.new { define_method(:report) { |error, **| reported << error } }.new
    Rails.error.subscribe(subscriber)
    sign_in_as @teacher

    stub_any_instance(Repositories::Classroom::TeacherGuidanceReadRepository, :getting_started, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get teacher_home_path
    end

    assert_response :success
    assert_equal 1, reported.size
    assert_select "#teacher_home_getting_started", 0
    assert_select "#teacher_home_classrooms li[id^=classroom_]", 1
  ensure
    Rails.error.unsubscribe(subscriber) if subscriber
  end

  # ---- liste de démarrage ----------------------------------------------------------------------------------------------------

  test "getting started: four steps for a new teacher, in order, before the other sections; the state is said in words, not by colour" do
    get_home

    assert_equal %w[teacher_home_getting_started teacher_home_classrooms teacher_home_courses],
                 css_select("#teacher_home_getting_started, #teacher_home_today, #teacher_home_classrooms, #teacher_home_courses").map { it["id"] }
    assert_select "section#teacher_home_getting_started" do
      assert_select "h2", text: "Lancez votre première classe"
      assert_select "p", text: "1 étape sur 4"
      assert_select "li", 4
      assert_select "li:nth-of-type(1)", text: including("Choisir vos classes") do
        assert_select ".bg-success-soft", text: "Fait"
        assert_select "a", 0
      end
      assert_select "li:nth-of-type(2)", text: including("Partager le lien de la classe sur WhatsApp") do
        assert_select "form[action=?][target=_blank] button", classroom_link_shares_path(@classroom.public_id), text: "Partager"
      end
      assert_select "li:nth-of-type(3)", text: including("5 élèves inscrits") do
        assert_select ".bg-brand-soft", text: "4 / 5"
        assert_select "*", text: including("Affichez le QR code en classe")
        assert_select "a[href=?]", classroom_path(@classroom.public_id, anchor: "classroom_link"), text: "QR code"
      end
      assert_select "li:nth-of-type(4)", text: including("Donner un premier devoir") do
        assert_select ".bg-brand-soft", text: "À faire"
        assert_select "a[href=?]", courses_path(level: "tle", series: "d", material: "svt"), text: "Choisir"
      end
    end
  end

  test "getting started: the steps done from the events that exist, « 3 étapes sur 4 » with the fifth student" do
    log("class_link_shared", channel: "copy", kind: "classroom")
    create_student(classroom: @classroom)

    get_home

    assert_select "#teacher_home_getting_started p", text: "3 étapes sur 4"
    assert_select "#teacher_home_getting_started li:nth-of-type(2) .bg-success-soft", text: "Fait"
    assert_select "#teacher_home_getting_started li:nth-of-type(2) form", 0
    assert_select "#teacher_home_getting_started li:nth-of-type(3) .bg-success-soft", text: "Fait"
    assert_select "#teacher_home_getting_started li:nth-of-type(3) a", 0
  end

  test "getting started: gone for good at the first assignment, whatever the steps 2 and 3, and never replayed" do
    log("assignment_created", exercises: 1)

    get_home

    assert_select "#teacher_home_getting_started", 0
    get teacher_home_path
    assert_select "#teacher_home_getting_started", 0
  end

  test "getting started: a teacher without a classroom sees it in place of « Ajoutez vos classes », with « Choisir » to the declaration, no share and no QR" do
    @school.update!(sigle: "CSMT")
    sign_in_as create_teacher(school: @school, material: @svt)

    get teacher_home_path

    assert_select "#teacher_home_getting_started li:nth-of-type(1) a[href=?]", teacher_classrooms_path, text: "Choisir"
    assert_select "#teacher_home_getting_started li:nth-of-type(2) form", 0
    assert_select "#teacher_home_getting_started li:nth-of-type(3) a", 0
    assert_select "#teacher_home_getting_started li:nth-of-type(4) a[href=?]", courses_path(material: "svt"), text: "Choisir"
    assert_select "#teacher_home_classrooms", 0
    assert_select "#add_classroom", 0
  end

  test "a teacher without a classroom this year but who gave assignments before keeps one door: « Ajoutez vos classes »" do
    other = create_teacher(school: @school, material: @svt)
    create_assignment(classroom: @classroom, assignable: create_exercise(essential: @essential), by: other)
    sign_in_as other

    get teacher_home_path

    assert_select "#teacher_home_getting_started", 0
    assert_select "#teacher_home_classrooms #add_classroom a[href=?]", teacher_classrooms_path
  end

  # ---- « Mes classes » -------------------------------------------------------------------------------------------------------

  test "classrooms: a tinted sigle, « 1 rendu sur 4 · 4 élèves » with a bar, a chevron; the lateness is no longer there and nothing is orange" do
    assignment = assign(due: today + 2)
    hand_in(@students.first, assignment)
    other = create_classroom(school: @school, level: @tle, name: "Tle D 2", school_year: "2026-2027")
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom: other)
    create_student(classroom: other)

    get_home

    assert_select "li#classroom_#{@classroom.public_id}" do
      assert_select "a[href=?]", classroom_path(@classroom.public_id)
      assert_select "span.bg-tint-indigo", text: "TD1"
      assert_select "*", text: including("1 rendu sur 4 · 4 élèves")
      assert_select "[role=progressbar][aria-valuenow='1'][aria-valuemax='4'] .bg-brand"
      assert_select "svg"
    end
    assert_select "li#classroom_#{other.public_id}" do
      assert_select "span.bg-tint-green", text: "TD2"
      assert_select "*", text: including("1 élève")
      assert_select "[role=progressbar]", 0
    end
    assert_select "#teacher_home_classrooms .bg-warning-soft, #teacher_home_classrooms .text-warning", 0
    assert_no_match(/élèves en retard/, response.body)
  end

  test "classrooms: the returns of the week add up over the assignments of the classroom" do
    first = assign(due: today + 2)
    second = assign(due: today + 3)
    2.times { |index| hand_in(@students[index], first) }
    hand_in(@students.last, second)

    get_home

    assert_select "li#classroom_#{@classroom.public_id}", text: including("3 rendus sur 8 · 4 élèves")
  end

  # ---- invite « Installer » --------------------------------------------------------------------------------------------------

  test "install invitation: not during the getting started, not before the first active class; after both, it is there" do
    get_home
    assert_select "dialog#install_banner", 0

    @students << create_student(classroom: @classroom)
    5.times { |index| log("exercise_completed", user: @students[index], role: "student") }
    get teacher_home_path
    assert_select "dialog#install_banner", 0, "the getting started is still on screen"

    log("assignment_created", exercises: 1)
    get teacher_home_path
    assert_select "dialog#install_banner"
  end

  test "install invitation: a teacher who gave a first assignment but has no active class yet does not get it" do
    log("assignment_created", exercises: 1)

    get_home

    assert_select "dialog#install_banner", 0
  end
end
