require "application_system_test_case"

class Catalog::StudentRevisionSheetsTest < ApplicationSystemTestCase
  setup do
    course = create_course(name: "Dérivées")
    @sheet = create_essential(course:, name: "Nombre dérivé", sheet: { "remember" => "Le nombre dérivé mesure la variation." })
    student = create_student_for(course)
    subscribe_student(student)
    sign_in_as student
  end

  test "CA-10: opens revision sheets from Plus on a phone and follows the link to the lesson sheet" do
    with_mobile_viewport do
      visit student_home_path
      dismiss_first_exercise_prompt
      find("#student_more_button").click
      within "#student_more_sheet" do
        click_link "Fiches de révision"
      end

      assert_current_path student_revision_sheets_path
      click_link "Dérivées"
      assert_current_path course_fiche_path(@sheet.course.slug, from: "revision_sheets")
      assert_text "Nombre dérivé"
      find("#inner_back").click
      assert_current_path student_revision_sheets_path
    end
  end

  test "CA-10: opens revision sheets from the desktop sidebar and shows an empty state" do
    @sheet.destroy!
    visit student_home_path
    dismiss_first_exercise_prompt
    within "#sidebar_secondary" do
      click_link "Fiches de révision"
    end

    assert_current_path student_revision_sheets_path
    assert_text "Aucune fiche de révision disponible"
  end
end
