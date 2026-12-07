require "application_system_test_case"

# Salle de révision : aucun défilement horizontal à 390 px (le champ « Nom de la salle » le provoquait).
class Classroom::StudyRoomOverflowTest < ApplicationSystemTestCase
  test "the room home, join and schedule screens fit a 390 px phone" do
    classroom = create_classroom(study_room_pilot: true)
    sign_in_as create_student(classroom:)
    page.current_window.resize_to(390, 844)

    [ study_room_path, study_room_invitation_path, new_study_room_session_path("classe", classroom) ].each do |path|
      visit path
      assert_selector "h1"
      assert page.evaluate_script("document.documentElement.scrollWidth === document.documentElement.clientWidth"), "défilement horizontal sur #{path}"
    end
  end
end
