require "application_system_test_case"

# Chantier ux-salle-de-revision, lot Y : l'onglet Messages s'ouvre sur le message le plus récent (page, puis fenêtre centrale).
class Classroom::StudyRoomScrollSystemTest < ApplicationSystemTestCase
  setup do
    @classroom = create_classroom(study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    40.times { |index| Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "Message numéro #{index}", author_id: @student.id) }
    sign_in_as @student
  end

  test "on a phone the thread opens on the latest message" do
    page.current_window.resize_to(390, 800)
    visit study_room_recreation_path("classe", @classroom)

    assert_selector "#room-messages li", count: 40
    assert_becomes_true "document.querySelector('#room-messages li:last-child').getBoundingClientRect().bottom <= window.innerHeight"
    assert_becomes_true "window.scrollY > 0"
  end

  test "in the central window the thread opens on the latest message too" do
    page.current_window.resize_to(1440, 900)
    visit study_room_path
    click_on @classroom.name
    click_on "Messages"

    assert_selector "dialog[open] #room-messages", visible: :all
    assert_equal 40, page.all("dialog[open] #room-messages li", visible: :all).size
    assert_becomes_true %(document.querySelector("#study_room_window_dialog .overflow-y-auto").scrollTop > 0)
  end

  private

  # Le défilement part une image après l'affichage du dernier message (scroll_end_controller) : on l'attend, comme tout élément de la page.
  def assert_becomes_true(script)
    page.document.synchronize(Capybara.default_max_wait_time, errors: [ Capybara::ExpectationNotMet ]) do
      page.evaluate_script(script) || raise(Capybara::ExpectationNotMet, "toujours faux : #{script}")
    end
    assert true
  end
end
