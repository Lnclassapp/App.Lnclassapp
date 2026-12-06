require "application_system_test_case"

# prepare-interros-cahier, Lot D (CA-8), UDR feuilles-prepare-interros-et-devoirs §3 (Vue enseignant) : l'enseignant lit la feuille sans champ
# ni « Vérifier ma réponse », clique « Assigner à <classe> » et lit « ✓ Assigné à <classe> » sans rechargement ; l'équipe lit la feuille sans « Assigner ».
class Catalog::PrepareInterrosTest < ApplicationSystemTestCase
  setup do
    @course = create_course(name: "Thalès")
    @notion = create_essential(course: @course, name: "Le théorème", position: 1)
    @exercise = create_exercise(essential: @notion, title: "Calculer une longueur")
    @wide = create_lesson_wide_exercise(course: @course, title: "Bilan de la leçon")
    @classroom = create_classroom(name: "3e 1", level: @course.level, series: @course.series)
    @teacher = create_teacher(material: @course.material, classrooms: [ @classroom ])
    Repositories::Classroom::SessionDaysRepository.new.replace(teacher_id: @teacher.id, classroom_id: @classroom.id, weekdays: [ 1, 4 ],
                                                                at: Time.current)
  end

  def frame(exercise) = "#sheet-exercise-#{exercise.public_id}"
  def notion_sheet = course_sheet_path(@course.slug, "notion-#{@notion.slug}")

  test "the teacher reads the sheet without field nor check, and assigns an exercise to their classroom without reloading the page" do
    sign_in_as @teacher
    visit course_path(@course.slug)
    click_link "Interro 1 · Le théorème"
    page.execute_script("window.lnclassNotReloaded = true")

    within ".ps-sheet" do
      assert_selector ".ps-paper-heading", text: /\AÉPREUVE DE /
      assert_selector ".ps-paper-name", text: "Prépare interros n°1 · Le théorème"
      within frame(@exercise) do
        assert_no_selector "input:not([name='weekdays[]']):not([type=hidden]), textarea, [role=radio], [role=radiogroup]"
        assert_no_button "Vérifier ma réponse"
        assert_no_button "Indice"
        click_button "Choisir"
      end
      click_button "Assigner à 3e 1"
      within("dialog[open]") { click_on "Assigner 1 exercice" }
      within(frame(@exercise)) { assert_selector "[role=status]", text: "Assigné" }
    end
    assert_no_selector "a.ps-start"

    assert page.evaluate_script("window.lnclassNotReloaded")
    assert_equal 1, Orm::ClassroomAssignment.where(assignable_id: @exercise.id, classroom_id: @classroom.id, status: "active").count
  end

  test "the teacher withdraws an assigned exercise from the sheet, and the label comes back" do
    create_assignment(classroom: @classroom, assignable: @exercise, by: @teacher)
    sign_in_as @teacher
    visit notion_sheet

    within frame(@exercise) do
      assert_selector "[role=status]", text: "Assigné"
      click_button "Retirer"
      assert_button "Choisir"
      assert_no_selector "[role=status]"
    end
  end

  test "the team reads the sheet without any « Assigner »" do
    sign_in_as create_team_member
    visit notion_sheet

    within ".ps-sheet" do
      assert_selector ".ps-paper-heading", text: /\AÉPREUVE DE /
      assert_selector ".ps-paper-name", text: "Prépare interros n°1 · Le théorème"
      assert_selector frame(@exercise)
      assert_no_button "Assigner", exact: false
      assert_no_button "Vérifier ma réponse"
      assert_no_selector "input, textarea, [role=radio]"
    end
  end

  # Lot C : un exercice de toute la leçon se lit dans la dernière feuille, sans quitter la page.
  test "a student reads the whole-lesson exercise in the « Toute la leçon » sheet, with « Vérifier ma réponse »" do
    sign_in_as create_student_for(@course)

    visit fill_course_sheet_path(@course.slug, "toute-la-lecon")
    within("#toute-la-lecon") do
      assert_selector frame(@wide)
      within(frame(@wide)) { assert_button "Vérifier ma réponse" }
    end
  end
end
