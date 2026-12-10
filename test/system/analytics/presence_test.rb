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

  # Turbo Drive remplace <body> : le contrôleur se reconnecte à chaque visite. Des visites plus rapprochées que l'intervalle ne doivent pas
  # empêcher le battement (le nouveau <body> reçoit l'intervalle court par turbo:before-render).
  test "the beat still goes out when the student changes page faster than the interval" do
    page.execute_script("document.addEventListener('turbo:before-render', (e) => e.detail.newBody.setAttribute('data-presence-interval-value', '300'))")
    page.find("body").click
    6.times do
      page.execute_script("Turbo.visit(window.location.pathname + '?v=' + Date.now())")
      sleep 0.12
    end

    assert_equal 60, wait_for_seconds
  end

  private

  def wait_for_seconds
    Timeout.timeout(5) { sleep 0.1 until seconds.positive? }
    seconds
  end
end
