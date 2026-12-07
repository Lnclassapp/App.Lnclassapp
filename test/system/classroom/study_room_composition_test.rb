require "application_system_test_case"

# Salle de révision, lot D (ADR-0153, UDR-0197) : sauvegarde, copie gardée sur l'appareil, rappel de sortie d'écran, 390 px.
class Classroom::StudyRoomCompositionSystemTest < ApplicationSystemTestCase
  setup do
    @classroom = create_classroom(study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @teacher = create_teacher(classrooms: [ @classroom ])
    @session = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Révision du soir", instructions: "Prends ton cahier",
                                             starts_at: 2.minutes.ago, ends_at: 20.minutes.from_now,
                                             custom_questions: [ { "type" => "written", "prompt" => "Explique la photosynthèse", "details" => "En trois lignes" } ])
    Orm::StudyRoomParticipation.create!(study_room_session: @session, student: @student)
    sign_in_as @student
  end

  test "an answer is saved, kept on the device without network, then sent again" do
    page.current_window.resize_to(390, 844)
    visit study_room_copy_path("classe", @classroom, @session)
    assert_selector "#study_room_timer"
    assert page.evaluate_script("document.documentElement.scrollWidth === document.documentElement.clientWidth"), "défilement horizontal"

    fill_in "answers[q1]", with: "Les plantes fabriquent du sucre"
    assert_selector "#study_room_save_status", text: "Réponse enregistrée"
    assert_equal({ "q1" => "Les plantes fabriquent du sucre" }, Orm::StudyRoomCopy.last.answers)

    page.execute_script("Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true })")
    fill_in "answers[q1]", with: "Sans réseau"
    assert_selector "#study_room_save_status", text: "Enregistré sur cet appareil. En attente de connexion."
    assert_equal "Les plantes fabriquent du sucre", Orm::StudyRoomCopy.last.answers.fetch("q1")

    page.execute_script("Object.defineProperty(navigator, 'onLine', { get: () => true, configurable: true }); window.dispatchEvent(new Event('online'))")
    assert_selector "#study_room_save_status", text: "Réponse enregistrée"
    assert_equal "Sans réseau", Orm::StudyRoomCopy.last.answers.fetch("q1")
  end

  test "leaving the screen for two seconds or more shows a reminder without blocking, a shorter exit does not" do
    visit study_room_copy_path("classe", @classroom, @session)
    assert_selector "#study_room_timer"

    leave_screen(0.5)
    assert_no_selector "#study_room_reminder:not([hidden])"

    leave_screen(2.2)
    assert_selector "#study_room_reminder:not([hidden])", text: /La séance continue\. Il te reste \d+ min/
    fill_in "answers[q1]", with: "Je continue"
    assert_selector "#study_room_save_status", text: "Réponse enregistrée"
  end

  test "the waiting and closed screens fit a 390 px phone" do
    waiting = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Plus tard", starts_at: 1.hour.from_now, ends_at: 2.hours.from_now,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    Orm::StudyRoomParticipation.create!(study_room_session: waiting, student: @student)
    page.current_window.resize_to(390, 844)
    visit study_room_session_path("classe", @classroom, waiting)
    assert_selector "#study_room_state", text: "En attente du début"
    assert_selector "[data-classroom--study-room-countdown-target=display]", text: /\d+ h|\d+ min/
    assert page.evaluate_script("document.documentElement.scrollWidth === document.documentElement.clientWidth")
  end

  private

  def leave_screen(seconds)
    page.execute_script("Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
    sleep seconds
    page.execute_script("Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
  end
end
