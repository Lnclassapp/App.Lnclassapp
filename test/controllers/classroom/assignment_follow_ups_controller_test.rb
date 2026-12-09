require "test_helper"

# Lot E of fonctions-espace-eleve (UDR-0062 §3.5, ADR-0072 §4.4, §4.5): the follow-up of an assigned exercise. Its
# teacher and the team read the three counts and the names of the students who handed it in late; a student, another
# teacher and the school's direction get 403, a visitor goes to the sign-in page. The policy runs before any reading.
# Lot B of rapports-exercices (ADR-0079, UDR-0072 §3.5, §3.5 bis, §3.6): the « Compréhension » section, its categories
# as links in a Turbo Frame (?category=), and the students not done yet, named.
# Lot K of mvp-teacher-student (UDR enseignant §3.8, CA-I4, CA-I5): « 20 / 27 faits », the late pill hidden at zero, five boxes by badge
# that filter the list of the students (?badge=, Turbo Frame), the next step said in badges. The big circle is gone.
# Lot C of rapports-de-classe (ADR-0097 §4.6, §4.9, UDR-0109): every name leads to the student's file in this classroom
# (out of the frame of the categories), and a « next step » sentence heads the « Compréhension » section.
# ux-compte-enseignant, Lot C (maquette devoir.html, validée le 2026-12-05) : bugfix des compteurs (faits + pas encore faits = élèves,
# plus de case « Pas encore » ni de médaille à 0, un « prochain geste » qui relance au lieu de féliciter), questions les moins réussies,
# « Remédiation à faire en classe » (un exercice de la même fiche, sa correction pour l'enseignant seul, aucun bouton), élèves filtrés.
class Classroom::AssignmentFollowUpsControllerTest < ActionDispatch::IntegrationTest
  DUE_ON = Date.new(2026, 10, 8)

  setup do
    @school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school: @school, name: "3ème B")
    svt = create_material(name: "SVT", category: "science", shortname: "SVT")
    @teacher = create_teacher(school: @school, material: svt, classrooms: [ @classroom ])
    @exercise = create_exercise(essential: create_essential(course: create_course(material: svt)), title: "La méiose")
    @assignment = travel_to(Time.zone.local(2026, 10, 2, 9)) do
      create_assignment(classroom: @classroom, assignable: @exercise, by: @teacher, due_on: DUE_ON)
    end
    @late = [ [ %w[Koffi Yao], 60 ], [ %w[Awa Bamba], 90 ] ].map do |(first_name, last_name), score_percent|
      create_student(classroom: @classroom, first_name:, last_name:).tap { hand_in(it, Time.zone.local(2026, 10, 9, 10), score_percent:) }
    end
    @on_time = create_student(classroom: @classroom, first_name: "Jean", last_name: "Kouassi")
    hand_in(@on_time, Time.zone.local(2026, 10, 8, 18))
    @pending = create_student(classroom: @classroom, first_name: "Zoé", last_name: "Pas-Encore")
  end

  # A readable classroom on a new assignment of three questions: best scores 90, 72, 90, 65, 40, 30, each copy with answers and its
  # recorded medal: 2 Or, 1 Argent, 3 Bronze (Bronze from one answer given, ADR medals read at closing).
  def build_quiz
    @quiz_exercise = create_exercise(essential: @exercise.essential, questions: 3)
    @quiz = create_assignment(classroom: @classroom, assignable: @quiz_exercise, by: @teacher)
    @questions = @quiz_exercise.questions.order(:position).to_a
    {
      %w[Ali Progres] => [ [ 30, { 1 => true, 2 => false } ], [ 90, { 1 => false, 2 => true } ] ],
      %w[Léa Stable] => [ [ 72, { 1 => true } ], [ 72, { 1 => false } ] ],
      %w[Marc Baisse] => [ [ 90, { 1 => true } ], [ 40, { 1 => false } ] ],
      %w[Fanta Fragile] => [ [ 60, { 1 => true, 2 => false } ], [ 65, { 1 => true, 2 => true } ] ],
      %w[Inès Difficile] => [ [ 40, {} ] ],
      %w[Omar Difficile] => [ [ 30, {} ] ]
    }.each_with_index do |((first_name, last_name), sessions), rank|
      student = create_student(classroom: @classroom, first_name:, last_name:)
      sessions.each_with_index do |(score_percent, answers), index|
        session = create_exercise_session(student:, exercise: @quiz_exercise, status: "completed", score_percent:, classroom_assignment: @quiz,
                                          completed_at: Time.zone.local(2026, 10, 3 + index, 8 + rank))
        record_medal(session)
        answers.each { |position, correct| create_attempt(session:, question: @questions[position - 1], correct:) }
      end
    end
  end

  def scope = "classroom.assignment_follow_ups.show"
  def follow_up_path(assignment = @assignment, **params) = classroom_assignment_path(@classroom.public_id, assignment.public_id, **params)
  def file_path(student, classroom: @classroom) = classroom_student_path(classroom.public_id, student.public_id)

  def hand_in(student, at, assignment: @assignment, score_percent: 100)
    create_exercise_session(student:, exercise: Orm::Exercise.find(assignment.assignable_id), status: "completed", score_percent:,
                            classroom_assignment: assignment, completed_at: at).tap { record_medal(it) }
  end

  def names(selector) = css_select(selector).map { it.at_css("a .min-w-0 > span").text.strip }

  test "the classroom's teacher reads an inner header: back arrow, the whole title, the subtitle and « Voir l'exercice »" do
    sign_in_as @teacher

    travel_to(Time.zone.local(2026, 10, 12, 9)) { get follow_up_path }

    assert_response :success
    assert_select "title", text: "La méiose · Enseignant · Lnclass"
    assert_select "nav[aria-label=Retour] a#inner_back[href='#{classroom_path(@classroom.public_id)}']"
    assert_select "nav[aria-label=Retour] h1", 0
    assert_select "h1", text: "La méiose"
    assert_select "#inner_subtitle", text: "3ème B · SVT · 2 questions · à rendre jeu. 8 oct."
    assert_select "body", text: /#{I18n.t("#{scope}.assigned_on", date: "2 oct.")}/
    assert_select "a[href='#{exercise_path(@exercise.public_id)}']", text: I18n.t("#{scope}.see_exercise")
  end

  test "a report that disappears after the material check returns 404 without loading comprehension" do
    sign_in_as @teacher

    stub_any_instance(Queries::Classroom::AssignmentFollowUpQuery, :call, ->(**) { nil }) do
      stub_any_instance(Queries::Assessment::ComprehensionDetailQuery, :call, ->(**) { flunk "report is missing" }) do
        get follow_up_path
      end
    end

    assert_response :not_found
  end

  test "a classroom teacher needs the assignment material in the current school before any report is read" do
    teacher = create_teacher(school: @school, classrooms: [ @classroom ])
    other_school = create_school
    add_teacher_school(teacher, other_school, materials: [ @exercise.course.material ])
    sign_in_as teacher

    stub_any_instance(Queries::Classroom::AssignmentFollowUpQuery, :call, ->(**) { flunk "a forbidden request read the report" }) do
      get follow_up_path
      assert_response :forbidden
      assert_no_match(/La méiose|Koffi Yao/, response.body)
    end
  end

  test "a teacher with no declared material cannot read the follow-up" do
    sign_in_as create_teacher(school: @school, materials: [], classrooms: [ @classroom ])

    get follow_up_path

    assert_response :forbidden
  end

  test "the teacher sees links only to follow-ups of their own materials" do
    own_due = Time.zone.today + 2
    own_exercise = create_exercise(essential: @exercise.essential)
    own = create_assignment(classroom: @classroom, assignable: own_exercise, by: @teacher, due_on: own_due)
    foreign = create_assignment(classroom: @classroom, assignable: create_exercise(title: "Autre matière"), by: @teacher, due_on: own_due)
    sign_in_as @teacher

    [ classroom_path(@classroom.public_id), teacher_home_path, file_path(@pending) ].each do |path|
      get path
      assert_response :success
      assert_select "a[href='#{follow_up_path(own)}']", minimum: 1
      assert_select "a[href='#{follow_up_path(foreign)}']", 0
    end
  end

  test "the meta line says « Maths », never « Math »; one question reads in the singular; no due date says « sans date limite »" do
    maths = create_material(name: "Mathématiques", category: "science", shortname: "Maths")
    set_teacher_materials(@teacher, @school, [ @exercise.course.material, maths ])
    exercise = create_exercise(essential: create_essential(course: create_course(material: maths)), questions: 1)
    dated = travel_to(Time.zone.local(2026, 10, 26, 9)) do
      create_assignment(classroom: @classroom, assignable: exercise, by: @teacher, due_on: Date.new(2026, 10, 30))
    end
    open = create_assignment(classroom: @classroom, assignable: create_exercise(essential: @exercise.essential), by: @teacher)
    sign_in_as @teacher

    get follow_up_path(dated)
    assert_select "#inner_subtitle", text: "3ème B · Maths · 1 question · à rendre ven. 30 oct."

    get follow_up_path(open)
    assert_select "#inner_subtitle", text: /sans date limite/
    assert_no_match(/En retard/, document_root_element.text)
  end

  # --- Bugfix : des compteurs qui s'additionnent ---------------------------------------------------------------------------------

  test "the counters add up: 3 done + 1 not yet done = 4 students, one bar, no medal box, no « Pas encore » at 0" do
    sign_in_as @teacher

    travel_to(Time.zone.local(2026, 10, 12, 9)) { get follow_up_path }

    assert_select "#follow_up_progress dl > div", 3
    assert_select "#follow_up_progress dd", text: "3"
    assert_select "#follow_up_progress dd", text: "1"
    assert_select "#follow_up_progress dd", text: "4"
    assert_select "#follow_up_progress dt", text: "faits"
    assert_select "#follow_up_progress dt", text: "pas encore fait"
    assert_select "#follow_up_progress dt", text: "élèves"
    assert_select "#follow_up_progress [role=progressbar][aria-valuenow='3'][aria-valuemax='4']"
    assert_select "nav[aria-label='Élèves par médaille']", 0
    assert_select "#follow_up_progress", text: /Pas encore(?! fait)|Pas encore 0/, count: 0
  end

  test "an overdue assignment with students who did not hand in: the next step chases them, never « a atteint l'Argent »" do
    build_quiz
    sign_in_as @teacher

    travel_to(Time.zone.local(2026, 10, 12, 9)) { get follow_up_path(@quiz) }

    assert_select "#follow_up_progress dd", text: "6"
    assert_select "#follow_up_progress dd", text: "4"
    assert_select "#follow_up_progress dd", text: "10"
    assert_no_match(/a atteint l'Argent/, document_root_element.text)
    assert_select "#follow_up_progress form[target=_blank] button#comprehension_remind", text: "Relancer les 4 sur WhatsApp"
  end

  test "the medals are said in one sentence, the highest first, only the ones that exist" do
    build_quiz
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "#comprehension_next_step", text: /Parmi les 6 copies : 2 en Or, 1 en Argent, 3 en Bronze\./
  end

  test "the overdue sentence names the students left and the due date; before the date, « pas encore »" do
    sign_in_as @teacher

    travel_to(Time.zone.local(2026, 10, 12, 9)) { get follow_up_path }
    assert_select "#comprehension_next_step", text: /1 élève n'a pas rendu ce devoir, échu depuis le jeu\. 8 oct\./

    travel_to(Time.zone.local(2026, 10, 7, 9)) { get follow_up_path }
    assert_select "#comprehension_next_step", text: /1 élève n'a pas encore rendu ce devoir\./
    assert_select "#comprehension_next_step", text: /échu/, count: 0
  end

  test "everybody did it: no chase button, no « pas encore », the sentence tells the medals and the step" do
    hand_in(@pending, Time.zone.local(2026, 10, 7, 10))
    sign_in_as @teacher

    get follow_up_path

    assert_select "#follow_up_progress dd", text: "4", count: 2
    assert_select "#follow_up_progress dd", text: "0"
    assert_select "button#comprehension_remind", 0
    assert_no_match(/Pas encore fait/, document_root_element.text)
    assert_select "nav a", text: /Pas encore faits/, count: 0
  end

  test "a student whose only session on the assignment is a remediation is done, not « pas encore fait »" do
    remediated = create_student(classroom: @classroom, first_name: "Ali", last_name: "Remédié")
    create_exercise_session(student: remediated, exercise: @exercise, status: "completed", classroom_assignment: @assignment,
                            completed_at: Time.zone.local(2026, 10, 7, 10), gap: create_gap(student: remediated, essential: @exercise.essential))
    sign_in_as @teacher

    get follow_up_path, params: { filter: "done" }

    assert_select "#follow_up_progress dd", text: "4"
    assert_select "#follow_up_progress dd", text: "5"
    assert_select "#comprehension_students li", text: /Ali Remédié\s*Fait le 7 oct\./
  end

  test "a classroom without any present student: the empty state, no list, no chase button" do
    classroom = create_classroom(school: @school)
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom:)
    assignment = create_assignment(classroom:, assignable: create_exercise(essential: @exercise.essential), by: @teacher)
    gone = create_student(classroom:, first_name: "Gone", last_name: "Parti")
    hand_in(gone, 1.hour.ago, assignment:)
    Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)
    sign_in_as @teacher

    get classroom_assignment_path(classroom.public_id, assignment.public_id)

    assert_response :success
    assert_select "#follow_up_progress p", text: "Personne n'a encore fait cet exercice."
    assert_select "#follow_up_progress dl, #comprehension_students, button#comprehension_remind", 0
    assert_no_match(/Parti/, response.body)
  end

  # --- Questions les moins réussies ---------------------------------------------------------------------------------------------

  test "the questions run from the least to the most successful, « 2/4 » with « justes » under, whatever the student filter" do
    build_quiz
    sign_in_as @teacher

    get follow_up_path(@quiz), params: { filter: "gold" }

    assert_select "#comprehension_questions_title", text: "Questions les moins réussies"
    assert_select "#comprehension_questions li", 2 do |items|
      assert_match(%r{Question 1.*2/4\s*justes}m, items[0].text.squish)
      assert_match(%r{Question 2.*2/2\s*justes}m, items[1].text.squish)
    end
    assert_select "#comprehension_questions", text: /Question 3/, count: 0
  end

  test "more than 3 questions: three shown, then « Voir plus (n) » reveals the rest already rendered" do
    quiz_exercise = create_exercise(essential: @exercise.essential, questions: 5)
    quiz = create_assignment(classroom: @classroom, assignable: quiz_exercise, by: @teacher)
    session = hand_in(@on_time, 1.hour.ago, assignment: quiz)
    quiz_exercise.questions.order(:position).each_with_index { |question, index| create_attempt(session:, question:, correct: index.odd?) }
    sign_in_as @teacher

    get follow_up_path(quiz)

    assert_select "#comprehension_questions li", 5
    assert_select "#comprehension_questions li[hidden]", 2
    assert_select "#comprehension_questions button[data-action='reveal#more']", text: "Voir plus (2)"
  end

  test "a statement in LaTeX keeps its delimiters, rendered by KaTeX (ADR-0051)" do
    build_quiz
    @questions.first.update!(content: '<p>Calculer $\lim_{x \to 0} \frac{\sin x}{x}$.</p>')
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "#comprehension_questions li[data-controller~=math]", text: /Calculer \$\\lim_\{x \\to 0\} \\frac\{\\sin x\}\{x\}\$\./
  end

  test "nobody answered any question: no list of questions" do
    sign_in_as @teacher

    get follow_up_path

    assert_select "#comprehension_questions", 0
  end

  # --- Élèves : filtres chiffrés et liste plate --------------------------------------------------------------------------------

  test "the students: « Pas encore faits » is the default filter, then « Faits » and the medals that exist, each with its count" do
    build_quiz
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "nav[aria-label='Filtrer les élèves'] a", 5
    assert_select "nav a[aria-current=true]", text: "Pas encore faits 4"
    { "pending" => "Pas encore faits 4", "done" => "Faits 6", "gold" => "Or 2", "silver" => "Argent 1", "bronze" => "Bronze 3" }.each do |key, label|
      assert_select "nav a[href='#{follow_up_path(@quiz, filter: key)}']", text: label
    end
    assert_select "nav a", text: /Diamant|Pas encore 0/, count: 0
    assert_equal [ "Awa Bamba", "Jean Kouassi", "Zoé Pas-Encore", "Koffi Yao" ].sort, names("#comprehension_students li").sort
  end

  test "?filter=done lists who did it, alphabetical, with « Fait le … » and the medal, never a grade or a score" do
    build_quiz
    sign_in_as @teacher

    get follow_up_path(@quiz), params: { filter: "done" }

    assert_equal [ "Marc Baisse", "Inès Difficile", "Omar Difficile", "Fanta Fragile", "Ali Progres", "Léa Stable" ], names("#comprehension_students li")
    assert_select "nav a[aria-current=true]", text: "Faits 6"
    assert_select "#comprehension_students li", text: /Inès Difficile\s*Fait le 3 oct\.\s*Bronze/
    assert_select "#comprehension_students", text: %r{%|/20|baisse|progrès}, count: 0
  end

  test "?filter=gold lists the students with that medal only; the questions above keep the whole class" do
    build_quiz
    sign_in_as @teacher

    get follow_up_path(@quiz), params: { filter: "gold" }

    assert_equal [ "Marc Baisse", "Ali Progres" ], names("#comprehension_students li")
    assert_select "nav a[aria-current=true]", text: "Or 2"
  end

  test "an unknown filter, the old ?badge= or an array is ignored: the default list" do
    sign_in_as @teacher

    [ { filter: "platinum" }, { badge: "bronze" }, { filter: [ "gold" ] }, { filter: { x: 1 } } ].each do |params|
      get follow_up_path, params: params

      assert_response :success
      assert_select "nav a[aria-current=true]", text: "Pas encore faits 1"
    end
  end

  test "every name leads to the student's file, out of the frame; the ones not done yet too" do
    sign_in_as @teacher

    get follow_up_path, params: { filter: "pending" }
    assert_select "#comprehension_frame #comprehension_students li a[href='#{file_path(@pending)}']", text: /Zoé Pas-Encore/

    get follow_up_path, params: { filter: "done" }
    [ *@late, @on_time ].each do |student|
      assert_select "#comprehension_frame #comprehension_students li a[href='#{file_path(student)}']", text: /#{student.first_name} #{student.last_name}/
    end
  end

  test "the students not done yet, by last name then first name: a started session too, never one who left or was anonymized; 3 shown then « Voir plus (n) »" do
    assignment = create_assignment(classroom: @classroom, assignable: create_exercise(essential: @exercise.essential), by: @teacher)
    hand_in(@on_time, 1.hour.ago, assignment:)
    started = create_student(classroom: @classroom, first_name: "Sali", last_name: "Commencé")
    create_exercise_session(student: started, exercise: Orm::Exercise.find(assignment.assignable_id), classroom_assignment: assignment)
    create_student(classroom: @classroom, first_name: "Paul", last_name: "Attente")
    create_student(classroom: @classroom, first_name: "Rita", last_name: "Attente")
    create_student(classroom: @classroom, first_name: "Moussa", last_name: "Diallo")
    create_student(classroom: @classroom, first_name: "Gone", last_name: "Parti").then { Orm::ClassroomStudent.where(student: it).update_all(left_at: Time.current) }
    create_student(classroom: @classroom, first_name: "Anon", last_name: "Yme").update_columns(anonymized_at: Time.current)
    sign_in_as @teacher

    get follow_up_path(assignment)

    assert_equal [ "Paul Attente", "Rita Attente", "Awa Bamba", "Sali Commencé", "Moussa Diallo", "Zoé Pas-Encore", "Koffi Yao" ],
                 names("#comprehension_students li")
    assert_select "#comprehension_students li[hidden]", 4
    assert_select "#comprehension_students button[data-action='reveal#more']", text: "Voir plus (4)"
    assert_select "#comprehension_students", text: /Parti|Yme/, count: 0
    assert_select "#comprehension_students li", text: /Pas encore fait/, count: 7
  end

  test "late students carry « En retard » once the due date has passed, not before, not without a due date" do
    sign_in_as @teacher

    travel_to(Time.zone.local(2026, 10, 9, 8)) { get follow_up_path }
    assert_select "#comprehension_students li", text: /En retard/, count: 1

    travel_to(Time.zone.local(2026, 10, 8, 20)) { get follow_up_path }
    assert_no_match(/En retard/, document_root_element.text)
  end

  # --- Droits : l'enseignant de la classe et l'équipe seulement ---------------------------------------------------------------

  test "the team reads it too, and comes back to the classroom" do
    sign_in_as create_team_member

    get follow_up_path

    assert_response :success
    assert_select "#comprehension_students li", 1
    assert_select "a#inner_back[href='#{classroom_path(@classroom.public_id)}']"
    assert_select "button#comprehension_remind", 0
  end

  test "an archived assignment, or one of another classroom, answers 404" do
    archived = create_assignment(classroom: @classroom, assignable: create_exercise(essential: @exercise.essential), status: "archived")
    elsewhere = create_classroom(school: @school)
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom: elsewhere)
    sign_in_as @teacher

    get follow_up_path(archived)
    assert_response :not_found

    get classroom_assignment_path(elsewhere.public_id, @assignment.public_id)
    assert_response :not_found

    get classroom_assignment_path("inconnue", @assignment.public_id)
    assert_response :not_found
  end

  test "an archived classroom: 404 for its teacher, a filter changes nothing" do
    classroom = create_classroom(school: @school, status: "archived")
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom:)
    assignment = create_assignment(classroom:, assignable: create_exercise(essential: @exercise.essential), by: @teacher)
    student = create_student(classroom:, first_name: "Élève", last_name: "N3")
    create_exercise_session(student:, exercise: Orm::Exercise.find(assignment.assignable_id), status: "completed", score_percent: 60,
                            classroom_assignment: assignment)
    sign_in_as @teacher

    [ {}, { filter: "bronze" } ].each do |params|
      get classroom_assignment_path(classroom.public_id, assignment.public_id), params: params

      assert_response :not_found
      assert_no_match "Élève N3", response.body
    end
  end

  test "a student of the classroom gets 403, without any name" do
    sign_in_as @late.first

    get follow_up_path

    assert_response :forbidden
    assert_no_match(/Bamba|Kouassi|Pas-Encore/, response.body)
  end

  test "a teacher of another classroom gets 403, without any name" do
    sign_in_as create_teacher(school: @school, classrooms: [ create_classroom(school: @school) ])

    get follow_up_path

    assert_response :forbidden
    assert_no_match(/\b(?:Yao|Bamba|Kouassi)\b/, response.body)
  end

  test "the school's direction gets 403: neither the late students nor any student identifier (UDR-0052)" do
    sign_in_as create_school_admin(school: @school)

    get follow_up_path

    assert_response :forbidden
    assert_no_match(/\b(?:Yao|Bamba|Kouassi)\b/, response.body)
    [ *@late, @on_time, @pending ].each { assert_no_match(/#{it.public_id}/, response.body) }
  end

  test "a student, a teacher of another classroom and the direction asking for a filter get 403, and a body without any reading" do
    build_quiz
    asker = Orm::User.find_by!(first_name: "Fanta", last_name: "Fragile")
    {
      asker => /\b(?:Progres|Stable|Baisse|Difficile|Yao|Bamba|Kouassi|Pas-Encore)\b/,
      create_teacher(school: @school, classrooms: [ create_classroom(school: @school) ]) => /\b(?:Progres|Stable|Baisse|Fragile|Difficile|Yao|Bamba)\b/,
      create_school_admin(school: @school) => /\b(?:Progres|Stable|Baisse|Fragile|Difficile|Yao|Bamba)\b/
    }.each do |actor, forbidden_names|
      sign_in_as actor

      get follow_up_path(@quiz), params: { filter: "bronze" }

      assert_response :forbidden
      assert_select "#follow_up_progress, #comprehension_students, #comprehension_questions, #class_remediation", 0
      assert_no_match(forbidden_names, response.body)
      sign_out
    end
  end

  test "a visitor is sent to the sign-in page" do
    get follow_up_path

    assert_redirected_to new_session_path
  end

  # --- Relance WhatsApp ---------------------------------------------------------------------------------------------------------

  # ADR-XXXX-evenements-d-usage-v2 : la relance est un POST qui redirige ; le lien wa.me est l'emplacement de la réponse.
  def remind_href
    post classroom_assignment_reminder_path(@classroom.public_id, request.path.split("/").last)
    response.location
  end

  test "CA-9 : the chase button is a wa.me link with the assignment, its due date and the exercise link; no student name in it" do
    sign_in_as @teacher

    get follow_up_path

    assert_select "button#comprehension_remind", 1
    uri = URI.parse(remind_href)
    assert_equal [ "https", "wa.me" ], [ uri.scheme, uri.host ]
    message = CGI.parse(uri.query).fetch("text").first
    assert_equal I18n.t("assessment.comprehension.remind.message", classroom: "3ème B", exercise: "La méiose",
                                                                   due: I18n.l(DUE_ON, format: :due_short),
                                                                   link: exercise_url(@exercise.public_id)), message
    assert_no_match(/Zoé|Pas-Encore/, message)
  end

  test "CA-9 : one student left reads « Relancer l'élève sur WhatsApp »; without a due date the message does not say « à rendre »" do
    assignment = create_assignment(classroom: @classroom, assignable: create_exercise(essential: @exercise.essential, title: "Sans date"), by: @teacher)
    hand_in(@on_time, Time.zone.local(2026, 10, 8, 18), assignment:)
    sign_in_as @teacher

    get follow_up_path(assignment)

    message = CGI.parse(URI.parse(remind_href).query).fetch("text").first
    assert_match(/Sans date/, message)
    assert_no_match(/à rendre/, message)

    hand_in(@pending, Time.zone.local(2026, 10, 8, 19), assignment:)
    Orm::ExerciseSession.where(classroom_assignment: assignment, student: [ *@late ]).delete_all
    get follow_up_path(assignment)
    assert_select "button#comprehension_remind", text: "Relancer les 2 sur WhatsApp"
  end

  # --- Hors connexion -----------------------------------------------------------------------------------------------------------

  test "B2 : the row carries « Corrigé reçu avant » when the copy was handed in after the pack delivery, and only that one" do
    delivered = Time.zone.local(2026, 10, 3, 9)
    [ @on_time, @late.first ].each do |student|
      Orm::OfflinePackDelivery.create!(student:, exercise: @exercise, first_delivered_at: delivered, last_delivered_at: delivered)
    end
    Orm::ExerciseSession.where(student_id: @on_time.id).update_all(completed_at: delivered + 1.hour)
    Orm::ExerciseSession.where(student_id: @late.first.id).update_all(completed_at: delivered - 1.hour)
    sign_in_as @teacher

    travel_to(Time.zone.local(2026, 10, 12, 9)) { get follow_up_path, params: { filter: "done" } }

    assert_select "span[data-pack-mark]", count: 1
    assert_select "span[data-pack-mark]", text: I18n.t("offline.teacher.pack_before_short")
    assert_select "span[data-pack-mark][title='#{I18n.t('offline.teacher.pack_before', delivered: I18n.l(delivered, format: :short))}']"
    assert_select "li", text: /Jean Kouassi.*#{Regexp.escape(I18n.t('offline.teacher.pack_before_short'))}/m
  end

  test "B2 : without a pack delivery, no mark" do
    sign_in_as @teacher

    travel_to(Time.zone.local(2026, 10, 12, 9)) { get follow_up_path, params: { filter: "done" } }

    assert_select "span[data-pack-mark]", 0
  end

  # --- Remédiation à faire en classe ---------------------------------------------------------------------------------------------

  # The assigned exercise has 3 questions on one sheet; two of the class's copies miss questions 2 and 3; two students carry the gap.
  # Another exercise of the same sheet is the one to propose.
  def build_remediation(pitfall: "Conclure « 0/0 = 0 ».")
    build_quiz
    essential = create_essential(course: @exercise.course)
    @quiz_exercise.update!(essential:)
    essential.update!(name: "Lever une forme indéterminée", sheet: { "pitfall" => pitfall })
    @remedial = create_exercise(essential:, title: "S'entraîner aux formes 0/0", questions: 2)
    first, second = @remedial.questions.order(:position).to_a
    first.update!(content: "<p>Calculez la limite de (x² − 9)/(x − 3) quand x → 3.</p>", explanation: "Forme 0/0 : on factorise x² − 9.")
    first.answers.find_by!(position: 1).update!(content: "6")
    second.update!(explanation: "Quantité conjuguée.")
    Orm::Answer.where(question: second, position: 1).update_all(content: "0")
    %w[Progres Stable].each do |last_name|
      student = Orm::User.find_by!(last_name:)
      create_gap(student:, essential:, source_session: Orm::ExerciseSession.find_by!(student:, exercise: @quiz_exercise))
    end
  end

  test "the remediation: an exercise of the same sheet, why, the pitfall, then each question with its correct answer and explanation" do
    build_remediation
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "#class_remediation_title", text: "Remédiation à faire en classe"
    assert_select "#class_remediation" do
      assert_select "p", text: "Exercice proposé"
      assert_select "h3", text: "S'entraîner aux formes 0/0"
      assert_select "p", text: /Même fiche que le devoir, pour reprendre la question 1, la moins réussie : 2 sur 10 ont la lacune « Lever une forme indéterminée »\./
      assert_select "span", text: "2 questions"
      assert_select "span", text: "Corrigé détaillé"
      assert_select "p", text: "Erreur fréquente : Conclure « 0/0 = 0 »."
      assert_select "ol > li", 2
      assert_select "ol > li:first-child" do
        assert_select "p", text: /Calculez la limite de/
        assert_select "strong", text: "6"
        assert_select "p", text: "Forme 0/0 : on factorise x² − 9."
      end
    end
  end

  test "the remediation renders the inline Markdown of the pitfall, the statement and the explanation, and keeps any HTML escaped" do
    build_remediation(pitfall: "Dire que la limite **informe** est *nulle* <script>alert(1)</script>.")
    @remedial.questions.order(:position).first.update!(content: "<p>Calculez **la limite** de (x² − 9)/(x − 3).</p>", explanation: "On **factorise** x² − 9.")
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "#class_remediation" do
      assert_select "p.text-warning b", text: "informe"
      assert_select "p.text-warning i", text: "nulle"
      assert_select "p.text-warning script", 0
      assert_select "ol > li:first-child p b", text: "la limite"
      assert_select "ol > li:first-child p b", text: "factorise"
    end
    assert_no_match(/\*\*/, css_select("#class_remediation").text)
    assert_includes response.body, "&lt;script&gt;alert(1)&lt;/script&gt;"
    assert_not_includes response.body, "<script>alert(1)"
  end

  test "the least successful questions render their inline Markdown" do
    build_quiz
    @questions.first.update!(content: "<p>Pourquoi **informe** ?</p>")
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "#comprehension_questions li b", text: "informe"
    assert_no_match(/\*\*/, css_select("#comprehension_questions").text)
  end

  test "the remediation has no button at all: no link, no form, no « projeter », no « assigner »" do
    build_remediation
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "#class_remediation a, #class_remediation form, #class_remediation input", 0
    assert_select "#class_remediation button:not([data-action='reveal#more'])", 0
    assert_select "#class_remediation", text: /Projeter|Assigner|Générer/i, count: 0
  end

  test "the remediation shows 2 questions then « Voir plus (n) »" do
    build_remediation
    create_kind_question(exercise: @remedial, question_type: "numeric", answers: [ "12" ], explanation: "On factorise.")
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "#class_remediation ol > li", 3
    assert_select "#class_remediation ol > li[hidden]", 1
    assert_select "#class_remediation button[data-action='reveal#more']", text: "Voir plus (1)"
  end

  test "the remediation never proposes the assigned exercise itself: the sheet has no other exercise, no section" do
    build_remediation
    @remedial.update_columns(status: "draft")
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_response :success
    assert_select "#class_remediation_title", 0
    assert_select "#class_remediation", 0
  end

  test "no gap on the sheet, nobody who did it, or only fully successful questions: no section, never an empty one" do
    build_remediation
    Orm::KnowledgeGap.delete_all
    sign_in_as @teacher

    get follow_up_path(@quiz)
    assert_select "#class_remediation", 0

    get follow_up_path
    assert_select "#class_remediation", 0
  end

  test "the remediation without a sheet pitfall says nothing about it" do
    build_remediation(pitfall: "")
    sign_in_as @teacher

    get follow_up_path(@quiz)

    assert_select "#class_remediation", text: /Erreur fréquente/, count: 0
  end

  test "a proposed exercise that can no longer be loaded hides the remediation instead of failing" do
    build_remediation
    sign_in_as @teacher
    Repositories::Assessment::ExerciseRepository.class_eval { alias_method :__find, :find_by_public_id; define_method(:find_by_public_id) { |**| nil } }

    begin
      get follow_up_path(@quiz)
    ensure
      Repositories::Assessment::ExerciseRepository.class_eval { alias_method :find_by_public_id, :__find; remove_method :__find }
    end

    assert_response :success
    assert_select "#class_remediation", 0
  end

  test "the team reads the remediation with its correction too" do
    build_remediation
    sign_in_as create_team_member

    get follow_up_path(@quiz)

    assert_select "#class_remediation strong", text: "6"
  end

  # Menace (menace-lot-c.md, M1) : la correction n'est lue que par l'enseignant de la classe et l'équipe.
  test "M1 : a student never receives the correction of the remediation, nor its exercise title" do
    build_remediation
    sign_in_as Orm::User.find_by!(last_name: "Progres")

    get follow_up_path(@quiz)

    assert_response :forbidden
    assert_no_match(/on factorise|Quantité conjuguée|S'entraîner aux formes|Erreur fréquente/, response.body)
  end

  test "M1 : the teacher of another classroom and the direction never receive the correction either" do
    build_remediation
    [ create_teacher(school: @school, classrooms: [ create_classroom(school: @school) ]), create_school_admin(school: @school) ].each do |actor|
      sign_in_as actor

      get follow_up_path(@quiz)

      assert_response :forbidden
      assert_no_match(/on factorise|Quantité conjuguée|S'entraîner aux formes/, response.body)
      sign_out
    end
  end

  test "M2 : the correction is read only after RevealAnswersPolicy: a refusal hides the whole section, never a half-section" do
    build_remediation
    sign_in_as @teacher

    stub_any_instance(Policies::Assessment::RevealAnswersPolicy, :call, ->(**) { Shared::Result.failure(:forbidden) }) do
      get follow_up_path(@quiz)
    end

    assert_response :success
    assert_select "#class_remediation", 0
    assert_no_match(/on factorise|Quantité conjuguée|S'entraîner aux formes/, response.body)
  end
end
