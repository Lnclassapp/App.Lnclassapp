require "application_system_test_case"

# Chantier ux-salle-de-revision, lot W : sur ordinateur la salle s'ouvre en fenêtre centrale par-dessus la liste
# (l'adresse change, Échap et le retour du navigateur ferment) ; sur téléphone, l'écran complet.
class Classroom::StudyRoomWindowSystemTest < ApplicationSystemTestCase
  setup do
    @classroom = create_classroom(study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    sign_in_as @student
  end

  test "on a desktop the room opens in a window over the list, and Escape closes it" do
    page.current_window.resize_to(1440, 900)
    visit study_room_path
    click_on @classroom.name

    assert_selector "dialog#study_room_window_dialog[open] h1", text: @classroom.name
    assert_current_path study_room_sessions_path("classe", @classroom)
    assert page.evaluate_script("document.getElementById('study_room_window_dialog').matches(':modal')")
    assert_equal @classroom.name, page.evaluate_script("document.getElementById('study_room_window_dialog').getAttribute('aria-label')")

    click_on "Messages"
    assert_current_path study_room_recreation_path("classe", @classroom)
    assert_selector "dialog[open] #study_room_composer"

    page.driver.browser.action.send_keys(:escape).perform
    assert_no_selector "dialog#study_room_window_dialog[open]"
    assert_current_path study_room_path
    assert_selector "a", text: @classroom.name
  end

  test "the browser back button closes the window" do
    page.current_window.resize_to(1440, 900)
    visit study_room_path
    click_on @classroom.name
    assert_selector "dialog[open] h1", text: @classroom.name

    page.go_back
    assert_current_path study_room_path
    assert_no_selector "dialog[open]"
    assert_selector "h1", text: "Révisions"
  end

  test "the close button of the window returns to the list" do
    page.current_window.resize_to(1440, 900)
    visit study_room_path
    click_on @classroom.name
    find("dialog[open] button[aria-label='Fermer']").click

    assert_no_selector "dialog[open]"
    assert_current_path study_room_path
  end

  test "after sending a message in the window, Escape still returns to the list" do
    page.current_window.resize_to(1440, 900)
    visit study_room_path
    click_on @classroom.name
    click_on "Messages"
    fill_in "recreation-message", with: "On révise ce soir ?"
    find("#study_room_composer button[type=submit]").click
    assert_selector "dialog[open]", text: "On révise ce soir ?"

    page.driver.browser.action.send_keys(:escape).perform
    assert_no_selector "dialog#study_room_window_dialog[open]"
    assert_current_path study_room_path
    assert_selector "h1", text: "Révisions"
  end

  test "the browser back button after switching to Messages returns to the list" do
    page.current_window.resize_to(1440, 900)
    visit study_room_path
    click_on @classroom.name
    click_on "Messages"
    assert_selector "dialog[open] #study_room_composer"

    page.go_back
    assert_no_selector "dialog[open]"
    assert_current_path study_room_path
    assert_selector "h1", text: "Révisions"
  end

  test "the browser back button after sending a message returns to the list" do
    page.current_window.resize_to(1440, 900)
    visit study_room_path
    click_on @classroom.name
    click_on "Messages"
    fill_in "recreation-message", with: "On révise ce soir ?"
    find("#study_room_composer button[type=submit]").click
    assert_selector "dialog[open]", text: "On révise ce soir ?"

    page.go_back
    assert_no_selector "dialog#study_room_window_dialog[open]"
    assert_current_path study_room_path
    assert_selector "h1", text: "Révisions"
  end

  test "an address opened directly is the full screen, with no window" do
    page.current_window.resize_to(1440, 900)
    visit study_room_sessions_path("classe", @classroom)

    assert_selector "h1", text: @classroom.name
    assert_no_selector "dialog[open]"
  end

  test "on a phone the room is a full screen, with no window" do
    page.current_window.resize_to(390, 844)
    visit study_room_path
    click_on @classroom.name

    assert_current_path study_room_sessions_path("classe", @classroom)
    assert_selector "h1", text: @classroom.name
    assert_no_selector "dialog[open]"
    assert page.evaluate_script("document.documentElement.scrollWidth === document.documentElement.clientWidth")
  end
end
