require "application_system_test_case"

# PRD « Onglet Utilisateurs » (Lot C) : parcours nominal de l'équipe : liste → fiche → contacté → entretien fait avec notes → badge dans la liste.
class Teams::Cockpit::UsersSystemTest < ApplicationSystemTestCase
  setup do
    @member = create_team_member(first_name: "Fatou")
    @student = create_student(classroom: create_classroom(school: create_school(name: "Lycée Alpha"), name: "3ème A"), first_name: "Awa", last_name: "Koné", contact: "0701020304")
    log_active_day(@student.id, on: Date.current - 1)
  end

  test "the team opens a sheet from the list, marks contacted, then interviewed with notes, and the list shows the badge" do
    sign_in_as @member
    visit team_dashboard_users_path
    click_link "Awa Koné"

    assert_selector "h1", text: "Awa Koné"
    assert_selector "a[href='tel:+2250701020304']", text: "Appeler"
    assert_text "Pas encore contacté"

    click_button "Marquer contacté"

    assert_text "Suivi enregistré"
    assert_text(/Contacté le \d+ /)
    assert_no_button "Marquer contacté"

    fill_in "Notes d'entretien", with: "Utilise les quiz le soir"
    click_button "Entretien fait"

    assert_text(/Entretien fait le \d+ /)
    assert_field "Notes d'entretien", with: "Utilise les quiz le soir"
    assert_text "Modifié par Fatou"

    click_link "← Élèves"

    assert_selector "tbody tr", text: /Awa Koné.*Entretien fait/m
  end
end
