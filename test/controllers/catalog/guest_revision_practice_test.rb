require "test_helper"

class Catalog::GuestRevisionPracticeTest < ActionDispatch::IntegrationTest
  setup { Rails.cache.clear }
  teardown { Rails.cache.clear }

  setup do
    @course = create_course
    @notion = create_practice_notion(course: @course)
    @campaign = create_revision_campaign(essential: @notion, short_path: "r1")
  end

  test "CA-01 and CA-03: shows only the campaign notion and reveals the correction after a guest answer" do
    create_practice_notion(course: @course, name: "Une autre notion")
    get "/r1"

    assert_response :success
    assert_select "form[action=?]", revision_campaign_practice_path("r1")
    assert_includes response.body, "AN (cm)"
    assert_not_includes response.body, "Une autre notion"
    assert_not_includes response.body, PracticeHelper::EXPLANATION
    assert_no_difference -> { Orm::ExerciseSession.count } do
      submit(digest_from_page)
    end

    assert_response :success
    assert_select "[data-verdict=correct]", minimum: 1
    assert_includes response.body, PracticeHelper::EXPLANATION
    assert_select "a[href=?]", revision_campaign_group_path("r1", from: "result")
  end

  test "CA-02: closing a campaign prevents correction after the sheet is opened" do
    get "/r1"
    digest = digest_from_page
    @campaign.update!(status: "closed")

    submit(digest)

    assert_response :not_found
  end

  test "CA-04: a changed training returns a conflict and leaves the solution hidden" do
    get "/r1"
    digest = digest_from_page
    sheet = @notion.sheet.deep_dup
    sheet["practice"]["questions"].first["answers"].first["content"] = "5,3"
    @notion.update!(sheet:)

    submit(digest)

    assert_response :conflict
    assert_not_includes response.body, PracticeHelper::EXPLANATION
  end

  test "CA-05: grants the printable sheet after correction and a valid contact, with no duplicate contact" do
    get revision_campaign_print_path("r1")
    assert_response :not_found
    post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }
    assert_response :not_found

    get "/r1"
    submit(digest_from_page)
    assert_response :success
    assert_select "input[type=tel]"
    post revision_campaign_contact_path("r1"), params: { phone: "07" }
    assert_response :unprocessable_entity
    assert_select "#revision_phone_error"

    assert_difference -> { Orm::RevisionCampaignContact.count }, 1 do
      post revision_campaign_contact_path("r1"), params: { phone: "+225 07 01 02 03 04" }
    end
    assert_response :success
    assert_select "a[href=?]", revision_campaign_print_path("r1")
    assert_equal "0701020304", Orm::RevisionCampaignContact.sole.phone
    assert_no_difference -> { Orm::RevisionCampaignContact.count } do
      post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }
    end

    get revision_campaign_print_path("r1")
    assert_response :success
    assert_select "a[href=?]", revision_campaign_group_url("r1", from: "print")
    assert_select "form", count: 0
  end

  test "CA-12: keeps the unlocked correction after the check rate limit" do
    get "/r1"
    digest = digest_from_page
    30.times { submit(digest) }
    assert_response :success

    submit(digest)
    assert_response :too_many_requests
    assert_includes response.body, PracticeHelper::EXPLANATION
    assert_select "[role=alert]", text: /Patiente/
  end

  test "CA-12: limits requests for the printable sheet" do
    get "/r1"
    submit(digest_from_page)
    5.times { post revision_campaign_contact_path("r1"), params: { phone: "0701020304" } }
    assert_response :success

    assert_no_difference -> { Orm::RevisionCampaignContact.count } do
      post revision_campaign_contact_path("r1"), params: { phone: "0701020305" }
    end
    assert_response :too_many_requests
    assert_select "#revision_phone_error", text: /Trop de tentatives/
  end

  test "a practice Turbo Frame displays the result without the page layout" do
    get "/r1"
    digest = digest_from_page

    post revision_campaign_practice_path("r1"), params: { digest:, answers: { "0" => { blanks: { "0" => "4,8" } } } },
                                               headers: { "Turbo-Frame" => "practice_#{@notion.slug}" }

    assert_response :success
    assert_select "[data-verdict=correct]", minimum: 1
    assert_select "turbo-frame#practice_#{@notion.slug}"
    assert_select "main", count: 0
  end

  test "an invalid contact payload cannot create a contact" do
    get "/r1"
    submit(digest_from_page)

    assert_no_difference -> { Orm::RevisionCampaignContact.count } do
      [ [ "0701020304" ], "0701020304#{' ' * 20}" ].each do |phone|
        post revision_campaign_contact_path("r1"), params: { phone: }
        assert_response :unprocessable_entity
        assert_select "#revision_phone_error"
      end
    end
  end

  test "a training that disappears after the campaign lookup cannot be corrected" do
    get "/r1"
    digest = digest_from_page

    stub_any_instance(Repositories::Catalog::EssentialRepository, :practice_for, ->(**) { nil }) do
      submit(digest)

      assert_response :not_found
    end
  end

  test "the print and correction paths refuse a sheet withdrawn after the practice was unlocked" do
    get "/r1"
    digest = digest_from_page
    submit(digest)
    post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }

    stub_any_instance(Queries::Catalog::RevisionSheetQuery, :call, ->(**) { Queries::Catalog::RevisionSheetQuery::EMPTY }) do
      get revision_campaign_print_path("r1")
      assert_response :not_found

      submit(digest)
      assert_response :not_found
    end
  end

  test "a draft withdrawn between lookups is not exposed to a guest" do
    snapshot = Repositories::Catalog::RevisionCampaignRepository.new.find(public_id: @campaign.public_id)
    @notion.update!(status: "draft", published_at: nil)

    stub_any_instance(Repositories::Catalog::RevisionCampaignRepository, :find_by_short_path, ->(**) { snapshot }) do
      get revision_campaign_path("r1")
      assert_response :not_found
    end
  end

  test "the contact limit does not expose the form to a guest without a grant" do
    6.times { post revision_campaign_contact_path("r1"), params: { phone: "0701020304" } }

    assert_response :not_found
    assert_select "input[type=tel]", count: 0
  end

  private

  def digest_from_page
    css_select("input[name=digest]").first["value"]
  end

  def submit(digest)
    post revision_campaign_practice_path("r1"), params: { digest:, answers: { "0" => { blanks: { "0" => "4,8" } } } }
  end
end
