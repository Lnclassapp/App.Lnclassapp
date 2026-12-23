require "application_system_test_case"

# ADR-0030, ADR-0036, UDR-0006, UDR-0036 (SC-03 to SC-07): the team edits a school from its page, then
# deactivates it, without a page reload. The list, its filters and the deletion: test/controllers/teams/schools_controller_test.rb.
class Teams::SchoolsTest < ApplicationSystemTestCase
  # The team home belongs to a later lot: until it is merged, a stand-in answers where the sign-in lands, as in
  # test/system/teams/import_flow_test.rb. A merged controller is autoloadable, so the stand-in steps aside by itself.
  unless Object.const_defined?("Teams::HomesController")
    Teams.const_set(:HomesController, Class.new(Teams::BaseController) { def show = render(html: "home", layout: true) })
  end

  setup do
    @abidjan = create_drena(name: "Abidjan 1")
    create_drena(name: "Bouaké")
    sign_in_as create_team_member
    assert_current_path team_home_path
  end

  def header_scope = "teams.schools.header"

  test "SC-05, SC-06, SC-09: edit a school from its page — the header changes, the classrooms stay — then deactivate it" do
    school = create_school(drena: @abidjan, name: "Lycée Classique", school_type: "public", cycle: "both")
    create_school(drena: @abidjan, name: "Lycée Moderne")
    classroom = create_classroom(school:, level: create_level(name: "Tle"), name: "Tle D 1")
    visit_school_page school_path(school.public_id)
    assert_selector "#classroom_#{classroom.public_id}", text: "Tle D 1"

    assert_no_page_reload do
      click_menu_action("#school_header", I18n.t("#{header_scope}.edit"))
      within "turbo-frame#modal dialog[open]" do
        fill_in "school[name]", with: "Lycée Moderne"
        click_on I18n.t("teams.schools.edit.submit")

        assert_selector "#school_name_error",
                        text: I18n.t("activemodel.errors.models.dtos/school/school_input.attributes.name.taken")
        fill_in "school[name]", with: "Lycée Classique d'Abidjan"
        assert_no_select "school[cycle]"
        assert_checked_field I18n.t("teams.schools.cycles.both")
        choose I18n.t("teams.schools.cycles.first")
        select "Bouaké", from: "school[drena_public_id]"
        click_on I18n.t("teams.schools.edit.submit")
      end

      assert_toast I18n.t("teams.schools.update.done", name: "Lycée Classique d'Abidjan")
      assert_no_selector "turbo-frame#modal dialog[open]"
      within "#school_header" do
        assert_selector "h1", text: "Lycée Classique d'Abidjan"
        assert_text "Bouaké"
        assert_text I18n.t("teams.schools.cycles.first")
      end
      assert_selector "#classroom_#{classroom.public_id}", text: "Tle D 1"

      click_menu_action("#school_header", I18n.t("#{header_scope}.deactivate"))
      within("#school_header dialog[open]") { click_on I18n.t("#{header_scope}.confirm_deactivate") }

      assert_toast I18n.t("teams.schools.deactivate.done", name: "Lycée Classique d'Abidjan")
      within "#school_header" do
        assert_text I18n.t("school_statuses.inactive")
        assert_no_link I18n.t("#{header_scope}.add_classroom")
        find("button[aria-haspopup=menu]").click
        within("[role=menu]") do
          assert_link I18n.t("#{header_scope}.edit")
          assert_no_button I18n.t("#{header_scope}.deactivate")
        end
      end
    end
    assert_equal 1, Orm::Classroom.where(school_id: school.id).count
  end
end
