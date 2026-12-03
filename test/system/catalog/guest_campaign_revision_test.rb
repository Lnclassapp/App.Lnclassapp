require "application_system_test_case"

class Catalog::GuestCampaignRevisionTest < ApplicationSystemTestCase
  test "an invited student can answer, see the correction and open the printable sheet on a phone" do
    course = create_course
    notion = create_practice_notion(course:)
    create_revision_campaign(essential: notion, short_path: "r1")

    with_mobile_viewport do
      visit "/r1"
      assert_no_text PracticeHelper::EXPLANATION
      find("input[name='answers[0][blanks][0]']").set("4,8")
      find("form[action$='/corriger'] button[type=submit]").click
      assert_text PracticeHelper::EXPLANATION
      fill_in "Ton numéro WhatsApp", with: "07"
      click_button "Obtenir la fiche imprimable"
      assert_text "Saisis un numéro ivoirien valide."
      assert_text PracticeHelper::EXPLANATION
      fill_in "Ton numéro WhatsApp", with: "0701020304"
      click_button "Obtenir la fiche imprimable"
      click_link "Ouvrir la fiche à imprimer"

      assert_current_path revision_campaign_print_path("r1")
      assert_selector "a[href$='/groupe?from=print']"
    end
  end
end
