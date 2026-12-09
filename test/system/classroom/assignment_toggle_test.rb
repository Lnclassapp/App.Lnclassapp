require "application_system_test_case"

# ux-assignation-enseignant, lot D : sur la carte de l'exercice, l'enseignant assigne en un appui à la date écrite sous le bouton,
# peut annuler pendant 5 s, retirer par ✕ puis réassigner ; sans jours de séance, le premier appui ouvre le panneau des jours.
class Classroom::AssignmentToggleTest < ApplicationSystemTestCase
  DAYS_MODAL = "turbo-frame#modal dialog[open]".freeze

  setup do
    travel_to Time.zone.local(2026, 10, 5, 10)
    @course = create_course(name: "Génétique", material: create_material(name: "SVT", category: "science"))
    # UDR-0013, amendement du 2026-10-01 : un contenu ne s'assigne qu'à une classe de son niveau.
    @classroom = create_classroom(name: "6ème 1", level: @course.level)
    @teacher = create_teacher(classrooms: [ @classroom ])
    @meiose = create_essential(course: @course, name: "Méiose")
    @phases = create_exercise(essential: @meiose, title: "Les phases")
    @bilan = create_exercise(essential: @meiose, title: "Le bilan")
  end

  def toggle(exercise) = "#assignment_#{@classroom.public_id}_Exercise_#{exercise.public_id}"
  def lesson_path = classroom_course_sheet_path(@classroom.public_id, @course.slug, "notion-#{@meiose.slug}")
  def remove_button = "button[aria-label^='Retirer']"
  def rows(exercise) = Orm::ClassroomAssignment.where(assignable_type: "Exercise", assignable_id: exercise.id).order(:id)

  def know_days(weekdays = [ 1, 4 ])
    Repositories::Classroom::SessionDaysRepository.new.replace(teacher_id: @teacher.id, classroom_id: @classroom.id, weekdays:,
                                                                at: Time.current)
  end

  def sign_in_teacher
    sign_in_as @teacher
    assert_current_path teacher_home_path
  end

  test "one press assigns for the date written under the button, « Annuler » takes it back, ✕ and one press again" do
    know_days
    sign_in_teacher
    visit lesson_path
    assert_no_selector "[data-batch-choice], #sheet-batch-bar"

    assert_no_page_reload do
      within(toggle(@phases)) do
        assert_text "pour jeu. 8 oct."
        click_on "Assigner"
      end
      assert_toast "Assigné à la 6ème 1 · pour jeu. 8 oct."
      within(toggle(@phases)) { assert_text "Assigné" }
      assert_equal [ Date.new(2026, 10, 8) ], rows(@phases).pluck(:due_on)

      within("#toasts") { click_on "Annuler" }
      within(toggle(@phases)) { assert_text "Assigner" }
      assert_equal [ "archived" ], rows(@phases).pluck(:status)

      within(toggle(@phases)) { click_on "Assigner" }
      within(toggle(@phases)) { find(remove_button).click }
      within(toggle(@phases)) { assert_text "Assigner" }
    end
    assert_equal [ "archived", "archived" ], rows(@phases).pluck(:status)
  end

  test "without session days the first press opens the days panel, then assigns" do
    sign_in_teacher
    visit lesson_path

    within(toggle(@phases)) { click_on "Assigner" }
    within DAYS_MODAL do
      assert_text "Quels jours voyez-vous la 6ème 1 ?"
      find("label", text: "Lun.").click
      find("label", text: "Jeu.").click
      assert_text "jeudi 8 oct."
      click_on "Assigner"
    end

    assert_toast "Assigné à la 6ème 1 · pour jeu. 8 oct."
    assert_equal [ 1, 4 ], Orm::ClassroomSessionDay.where(teacher_id: @teacher.id).order(:weekday).pluck(:weekday)
    assert_equal [ [ "active", Date.new(2026, 10, 8) ] ], rows(@phases).pluck(:status, :due_on)
  end

  test "on a phone the pill and the medals hold on one line, the pill is 44 px tall, and one press assigns" do
    know_days
    create_assignment(classroom: @classroom, assignable: @bilan, by: @teacher, due_on: Date.new(2026, 10, 8))
    student = create_student(classroom: @classroom)
    session = create_exercise_session(student:, exercise: @bilan, status: "completed", score_percent: 100,
                                      classroom_assignment: Orm::ClassroomAssignment.find_by!(assignable_id: @bilan.id))
    create_attempt(session:)
    sign_in_teacher
    with_mobile_viewport([ 390, 844 ]) do
      visit lesson_path

      bar = find("#sheet-exercise-#{@bilan.public_id} .ps-xcard-bar")
      pill = bar.find(".ps-xcard-up").rect
      assert_operator pill.height, :>=, 44
      stat = bar.find(".ps-xcard-stat").rect
      assert_in_delta pill.y, stat.y, 30, "la pilule et les médailles ne tiennent pas sur une ligne"
      within(toggle(@phases)) { click_on "Assigner" }
      assert_toast "Assigné à la 6ème 1 · pour jeu. 8 oct."
      assert_equal page.evaluate_script("document.documentElement.clientWidth"),
                   page.evaluate_script("document.documentElement.scrollWidth"), "la page défile en largeur"
    end
  end
end
