require "application_system_test_case"

# ADR-0039, UDR-0006: a team member follows an import to its end, without a page reload. The upload itself is played by the
# tests of each kind (catalog/import_course_tree, school/import_schools).
class Teams::ImportFlowTest < ApplicationSystemTestCase
  # The team home belongs to a later lot: until it is merged, a stand-in answers where the sign-in lands, as in
  # test/system/identity/sign_in_test.rb. A merged controller is autoloadable, so the stand-in steps aside by itself.
  unless Object.const_defined?("Teams::HomesController")
    Teams.const_set(:HomesController, Class.new(Teams::BaseController) { def show = render(html: "home", layout: true) })
  end

  setup do
    sign_in_as create_team_member
    assert_current_path team_home_path
  end

  # IM-12 (ADR-0068) : le suivi se recharge chaque seconde ; la fin se voit en moins de deux secondes.
  test "the tracking frame reloads itself every second while the import runs, then stops" do
    report = create_import_report(status: "importing", processed_count: 100)
    visit teams_import_path(report.public_id)

    assert_no_page_reload do
      assert_text "Import en cours"
      report.update!(status: "completed", total_count: 3, imported_count: 3, finished_at: Time.current)

      using_wait_time(2) { assert_selector "turbo-frame#import_status", text: "Terminé" }
      assert_selector "#import_counter_imported", text: "3"
    end
  end
end
