require "application_system_test_case"

# TR-09, CA-25 (UDR-0018), pilotage produit vague 2 Lot H: a team member signs in for real, lands on the team home, reads what waits for
# them in « À traiter » (two lines unfolded, the others under « Voir plus »), the pulse and the figures, then opens « Nouvelle fiche
# de cours » in the modal. On a phone, nothing scrolls sideways.
class Teams::TeamHomeTest < ApplicationSystemTestCase
  setup do
    5.times { |index| create_join_request(school: create_school(name: "Lycée numéro #{index}"), created_at: (index + 1).days.ago) }
    log_event("exercise_completed", at: Time.current, user_id: 1)
  end

  def tl(key, **) = I18n.t("teams.homes.#{key}", **)

  test "the team member reads « À traiter », the pulse and the figures, folds and unfolds the rest, then opens a new course in the modal" do
    sign_in_as create_team_member(first_name: "Aya")

    assert_current_path team_home_path
    assert_selector "h1", text: tl("show.greeting", name: "Aya")
    within("#team_home_inbox") do
      assert_selector "h2", text: tl("show.inbox.title_count", count: 5)
      assert_selector "ul:not(#team_home_inbox_more ul) > li", count: 3
      assert_no_selector "#team_home_inbox_more li"
      find("#team_home_inbox_more summary").click
      assert_selector "#team_home_inbox_more li", count: 2
    end
    within("#team_home_pulse_card") { assert_selector "[data-value]", text: "1" }
    within("#team_home_figures") { assert_selector "[data-figure]", count: 3 }
    assert_selector "#team_home_search a", count: 3

    assert_no_page_reload do
      within("#team_home_create") { click_link tl("show.create.new_course") }
      assert_selector "turbo-frame#modal dialog[open] form#course-form"
      assert_current_path team_home_path
    end
  end

  test "on a phone, a line of the inbox opens the school that validates the teacher, and nothing scrolls sideways" do
    school = create_school(name: "Lycée de Korhogo")
    create_join_request(school:, created_at: 10.days.ago)
    sign_in_as create_team_member(first_name: "Aya")

    with_mobile_viewport do
      visit team_home_path

      assert page.evaluate_script("document.documentElement.scrollWidth <= window.innerWidth"), "la page défile sur le côté"
      within("#team_home_inbox") { click_link tl("show.inbox.kinds.pending_teacher.action"), match: :first }
      assert_current_path school_path(school.public_id)
    end
  end

  test "with nothing to treat, « Rien à traiter » leads to the Cockpit" do
    Orm::SchoolJoinRequest.delete_all
    sign_in_as create_team_member(first_name: "Aya")

    within("#team_home_inbox_empty") do
      assert_text tl("show.inbox.empty")
      click_link tl("show.inbox.cockpit")
    end

    assert_current_path team_dashboard_path
  end
end
