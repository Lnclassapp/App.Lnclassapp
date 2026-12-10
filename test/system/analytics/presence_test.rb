require "application_system_test_case"

# ADR « temps passé et suivi des entretiens » §4 : le battement part seulement onglet visible et après une interaction récente.
# L'intervalle du contrôleur (60 s en production) est réglé à 300 ms par sa value Stimulus : le test n'attend pas une minute.
class PresenceTest < ApplicationSystemTestCase
  FAST = "document.body.setAttribute('data-presence-interval-value', '300')".freeze

  setup do
    @student = create_student
    sign_in_as @student
    visit root_path
    page.execute_script(FAST)
  end

  def seconds = Orm::AnalyticsDailyPresence.where(user_id: @student.id).sum(:seconds)

  test "no beat without an interaction" do
    sleep 1.2

    assert_equal 0, seconds
  end

  test "a touch of the screen adds 60 s to the day" do
    page.find("body").click

    assert_equal 60, wait_for_seconds
  end

  test "a hidden tab sends nothing even after an interaction" do
    page.execute_script("Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })")
    page.find("body").click
    sleep 1.2

    assert_equal 0, seconds
  end

  test "beats arriving every 300 ms add one minute only, the server holds the 50 s gap" do
    page.find("body").click
    wait_for_seconds
    sleep 1.2

    assert_equal 60, seconds
  end

  test "no beat once the interaction is older than the window" do
    page.execute_script("document.body.setAttribute('data-presence-interaction-window-value', '600')")
    page.execute_script("window.__beats = 0; const f = window.fetch; window.fetch = (...args) => { window.__beats += 1; return f(...args) }")
    page.find("body").click
    wait_for_seconds
    sleep 1.2
    beats = page.evaluate_script("window.__beats")

    assert_operator beats, :>=, 1
    sleep 1.2

    assert_equal beats, page.evaluate_script("window.__beats")
  end

  private

  def wait_for_seconds
    Timeout.timeout(5) { sleep 0.1 until seconds.positive? }
    seconds
  end
end
