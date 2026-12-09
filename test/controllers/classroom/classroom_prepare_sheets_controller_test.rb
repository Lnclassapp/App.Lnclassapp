require "test_helper"

# sujet-avant-de-commencer, Lot B (UDR feuilles-en-cases-lues-avant-de-commencer §3) : l'enseignant lit, depuis sa classe, le sujet d'une
# feuille de la leçon ; ses bascules d'envoi sont celles de cette classe seulement ; mêmes refus que la page de la leçon dans la classe.
class Classroom::ClassroomPrepareSheetsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @course = create_course(name: "Thalès")
    @notion = create_essential(course: @course, name: "Réciproque", position: 1)
    @ex = create_exercise(essential: @notion, title: "Exercice notion")
    @subject = create_subject(course: @course, title: "Sujet 1", notions: "Thalès")
    @devoir = create_exercise(subject: @subject, course: @course, title: "Devoir 1", position: 40)
    @classroom = create_classroom(name: "3e 1", level: @course.level, series: @course.series)
    @teacher = create_teacher(classrooms: [ @classroom ])
    @sheet = "notion-#{@notion.slug}"
  end

  def toggle_id(classroom, exercise) = "assignment_#{classroom.public_id}_Exercise_#{exercise.public_id}"

  test "the teacher reads the sheet in her classroom: toggles of this classroom only, no batch bar, no « Commencer »" do
    other = create_classroom(name: "3e 2", level: @course.level, series: @course.series, school: @classroom.school)
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom: other)
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_response :success
    assert_select "h1.ps-paper-heading", text: /\AÉPREUVE DE /
    assert_select ".ps-paper-name", text: /Prépare interros n°1/
    assert_select "section.ps-paper-exercise#sheet-exercise-#{@ex.public_id}"
    assert_select "##{toggle_id(@classroom, @ex)}"
    assert_select "[id^='assignment_#{other.public_id}']", 0
    assert_select "#sheet-batch-bar", 0
    assert_select "a.ps-start", 0
    assert_select "a[href=?]", classroom_course_path(@classroom.public_id, @course.slug, anchor: @sheet), text: /Thalès/
  end

  # suivi-classe-lecon (ADR lecture-de-la-classe-par-la-direction, CA-12, CA-13) : la direction lit la réussite, sans agir ; ailleurs, 404.
  test "the school admin of the same school reads the class success, without « Choisir » nor toggle; another school gets 404" do
    sign_in_as create_school_admin(school: @classroom.school)
    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_response :success
    assert_select "#sheet-success-#{@ex.public_id}"
    assert_select "##{toggle_id(@classroom, @ex)}", 0
    assert_select "[data-batch-choice], .ps-btn--choose, #sheet-batch-bar", 0

    sign_in_as create_school_admin(school: create_school(name: "Autre lycée"))
    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_response :not_found
  end

  test "a subject is read the same way" do
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, "sujet-#{@subject.position}")

    assert_response :success
    assert_select "h1.ps-paper-heading", text: /\AÉPREUVE DE /
    assert_select ".ps-paper-name", text: /Prépare devoirs n°1/
    assert_select "##{toggle_id(@classroom, @devoir)}"
  end

  test "the team reads the sheet with the toggle of this classroom only (suivi-classe-lecon CA-16)" do
    sign_in_as create_team_member

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_response :success
    assert_select "[id^=assignment_]", 1
    assert_select "[id^=assignment_#{@classroom.public_id}_]", 1
    # sujet-comme-une-epreuve : l'équipe ne voit plus « Publié » ; seul un brouillon porte sa mention (sheet_paper_test).
    assert_select ".ps-paper-exercise", 1
    assert_select ".ps-paper-exercise-title .ps-status", 0
    assert_select "a.ps-start", 0
  end

  test "an unknown sheet goes back to the lesson of the classroom with « Cette feuille n'existe plus. »" do
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, "sujet-9")

    assert_redirected_to classroom_course_path(@classroom.public_id, @course.slug)
    assert_equal 303, response.status
    assert_equal "Cette feuille n'existe plus.", flash[:alert]
  end

  test "another teacher or a student of the classroom receives 403" do
    [ create_teacher, create_student(classroom: @classroom) ].each do |user|
      sign_in_as user

      get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

      assert_response :forbidden
      sign_out
    end
  end

  test "an unknown classroom or lesson, a lesson of another level: 404" do
    sign_in_as @teacher
    get classroom_course_sheet_path("inconnue", @course.slug, @sheet)
    assert_response :not_found
    get classroom_course_sheet_path(@classroom.public_id, "inconnu", @sheet)
    assert_response :not_found
    sign_out

    other_level = create_classroom(name: "6ème 1")
    sign_in_as create_teacher(classrooms: [ other_level ])
    get classroom_course_sheet_path(other_level.public_id, @course.slug, @sheet)
    assert_response :not_found
  end

  test "an archived classroom has no page, even for its teacher" do
    archived = create_classroom(status: "archived")
    sign_in_as create_teacher(classrooms: [ archived ])

    get classroom_course_sheet_path(archived.public_id, @course.slug, @sheet)

    assert_response :not_found
  end

  test "a signed-out visitor is sent to sign in" do
    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_redirected_to new_session_path
    assert_no_match "Exercice notion", response.body
  end

  def treated(student, exercise, score, assignment)
    session = create_exercise_session(student:, exercise:, status: "completed", score_percent: score, classroom_assignment: assignment)
    create_attempt(session:)
  end

  def stat(exercise) = "#sheet-stat-#{exercise.public_id}"

  # ux-assignation-enseignant, lot C : la carte de l'exercice, vue enseignant.
  test "the teacher reads each exercise as a card: header, folded preview with « Voir plus », action bar" do
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select "section.ps-xcard#sheet-exercise-#{@ex.public_id}[data-controller~='catalog--exercise-card']" do
      assert_select ".ps-xcard-head .ps-xcard-badge", text: "1"
      assert_select ".ps-xcard-head h2", text: /Exercice 1/
      assert_select ".ps-xcard-head .ps-xcard-meta", text: /point.* · .*question/
      assert_select "button.ps-xcard-toggle[aria-expanded=false][hidden]", text: "Voir plus"
      assert_select ".ps-xcard-bar #assignment_#{@classroom.public_id}_Exercise_#{@ex.public_id}"
    end
  end

  test "an exercise not assigned and not done yet reads « Pas encore fait »" do
    create_student(classroom: @classroom)
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select stat(@ex), text: "Pas encore fait"
    assert_select "#{stat(@ex)} a", 0
    assert_select "#{stat(@ex)} [data-medal]", 0
  end

  test "an exercise not assigned but done by some students reads « n/N faits »" do
    awa = create_student(classroom: @classroom)
    create_student(classroom: @classroom)
    create_exercise_session(student: awa, exercise: @ex, status: "completed", score_percent: 80)
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select stat(@ex), text: "1/2 faits"
    assert_select "#{stat(@ex)} [data-medal]", 0
  end

  test "an assigned exercise shows the medals of the students present, linked to the follow-up; a zero medal is not shown" do
    assignment = create_assignment(classroom: @classroom, assignable: @ex)
    other = create_classroom(name: "3e 2", level: @course.level, series: @course.series, school: @classroom.school)
    other_assignment = create_assignment(classroom: other, assignable: @ex)
    [ 90, 95, 72 ].each { |score| treated(create_student(classroom: @classroom), @ex, score, assignment) }
    gone = create_student(classroom: @classroom)
    treated(gone, @ex, 90, assignment)
    Orm::ClassroomStudent.where(student_id: gone.id).update_all(left_at: 1.minute.ago)
    treated(create_student(classroom: other), @ex, 90, other_assignment)
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select "#{stat(@ex)} a[href=?]", classroom_assignment_path(@classroom.public_id, assignment.public_id) do
      assert_select "[data-medal=gold]", text: /2/
      assert_select "[data-medal=silver]", text: /1/
      assert_select "[data-medal=bronze]", 0
    end
    assert_select ".ps-xcard-tags .ps-xcard-tag", text: "3/3 faits"
    assert_select "#{stat(@ex)}", text: /Pas encore fait/, count: 0
  end

  test "the school admin reads the class success as before, without the card" do
    sign_in_as create_school_admin(school: @classroom.school)

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select ".ps-xcard", 0
    assert_select ".ps-xcard-bar", 0
    assert_select "#sheet-success-#{@ex.public_id}"
  end

  test "the team reads the card in the class too, with its bar and the number of students who did it" do
    sign_in_as create_team_member
    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select "section.ps-paper-exercise.ps-xcard .ps-xcard-bar"
    assert_select "section.ps-paper-exercise .ps-xcard-done"
  end
end
