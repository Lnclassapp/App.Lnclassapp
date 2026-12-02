require "application_system_test_case"

# Chantier dashboard-aarrr, Lot G (UDR-XXXX tableau de bord AARRR) : l'équipe ouvre « Tableau de bord » depuis sa navigation, lit les
# tuiles, change la période sans recharger la page, ouvre une marche de l'entonnoir et les cohortes, puis lit une période sans données ;
# à 390 px la page ne défile pas de côté.
class Teams::AarrrDashboardTest < ApplicationSystemTestCase
  setup do
    Rails.cache.clear
    @school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school: @school, name: "Tle D 1")
    2.times do
      student = create_student(classroom: @classroom)
      log_signup(student.id, at: Date.current - 20, school_id: @school.id, classroom_id: @classroom.id, properties: { source: "whatsapp" })
      log_event("exercise_completed", at: Date.current - 19, user_id: student.id, school_id: @school.id, classroom_id: @classroom.id,
                                      dedup_key: "ex:#{student.id}")
    end
    @member = create_team_member
  end

  test "the team reads the figures, changes the period inside the frame, opens a step and the cohorts" do
    sign_in_as @member
    within("aside nav[aria-label='#{I18n.t('shared.navigation.sidebar.label')}']") { click_link I18n.t("shared.navigation.dashboard") }

    assert_selector "h1", text: "Tableau de bord"
    assert_selector "#tile_acquisition", text: "WhatsApp 2"
    assert_selector "#funnel ol li", count: 6
    assert_selector "#funnel", text: "Actifs de J8 à J14"
    # Le cadre des cohortes est paresseux : il ne se charge qu'une fois dans la fenêtre.
    execute_script("document.querySelector('#cohorts').scrollIntoView()")
    assert_selector "#cohorts table", text: "Inscrits", wait: 10
    assert_selector "#schools", text: "Lycée Classique d'Abidjan"

    # Changer la période ne recharge que le cadre : un marqueur posé sur le titre survit.
    execute_script("document.querySelector('h1').dataset.marker = 'kept'")
    select "90 jours", from: "Période"
    assert_no_selector "turbo-frame#aarrr_content[aria-busy=true]"
    assert_selector "turbo-frame#aarrr_content #tile_acquisition"
    assert_select "Période", selected: "90 jours"
    assert_equal "kept", evaluate_script("document.querySelector('h1').dataset.marker")
    assert_match(/period=90d/, current_url)

    within("#funnel") { click_link(text: /Inscrits/) }
    assert_selector "turbo-frame#funnel_by_class table", text: "Tle D 1"

    execute_script("document.querySelector('#cohorts').scrollIntoView()")
    assert_selector "#cohorts a", text: "Chaque semaine S1→S12", wait: 10
    within("#cohorts") { click_link "Chaque semaine S1→S12" }
    assert_selector "#cohorts a[aria-current=true]", text: "Chaque semaine S1→S12"
    assert_selector "#cohorts th", text: "S1"
  end

  test "a period without data says so instead of showing zeros" do
    sign_in_as @member
    visit team_dashboard_path(period: "7d")

    assert_selector "#tile_acquisition", text: "Pas encore de données sur cette période"
    assert_selector "#funnel", text: "Pas encore de données sur cette période"
    assert_no_selector "#funnel ol"
  end

  test "at 390 px the page never scrolls sideways" do
    sign_in_as @member

    with_mobile_viewport do
      visit team_dashboard_path

      execute_script("document.getElementById('cohorts').scrollIntoView()")
      assert_selector "#cohorts table"
      assert_operator evaluate_script("document.documentElement.scrollWidth"), :<=, evaluate_script("document.documentElement.clientWidth")
    end
  end
end
