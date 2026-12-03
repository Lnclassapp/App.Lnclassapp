require "test_helper"

class Catalog::RevisionCampaignAnalyticsTest < ActionDispatch::IntegrationTest
  setup do
    Rails.cache.clear
    @notion = create_practice_notion(course: create_course)
    @campaign = create_revision_campaign(essential: @notion, short_path: "r1")
  end

  test "guest journey counts one arrival and deduplicates submissions and print refreshes" do
    get "/r1", params: { src: "tiktok", utm_campaign: "fractions", utm_content: "video-1" }
    assert_response :success
    digest = css_select("input[name=digest]").first["value"]
    attempt = css_select("input[name=revision_attempt]").first["value"]
    post revision_campaign_start_path("r1"), params: { revision_attempt: attempt }
    assert_response :no_content
    assert_equal 1, Orm::AnalyticsEvent.where(name: "notion_practice_started").count
    2.times do
      post revision_campaign_practice_path("r1"), params: { digest:, revision_attempt: attempt, answers: { "0" => { blanks: { "0" => "4,8" } } } }
      assert_response :success
    end
    2.times do
      post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }
      get revision_campaign_print_path("r1")
      assert_response :success
    end
    get revision_campaign_group_path("r1", from: "result")
    assert_response :found

    names = %w[visit_landed revision_sheet_opened notion_practice_started notion_practice_completed revision_contact_submitted revision_pdf_requested whatsapp_group_clicked]
    events = Orm::AnalyticsEvent.where(name: names)
    assert_equal names.sort, events.pluck(:name).sort
    assert_equal 1, events.distinct.count(:visitor_id)
    assert_equal [ "tiktok" ], events.pluck(:properties).map { it.fetch("source") }.uniq
    assert_equal "result", events.find_by!(name: "whatsapp_group_clicked").properties.fetch("placement")
    assert_equal @campaign.destinations.last.public_id, events.find_by!(name: "whatsapp_group_clicked").properties.fetch("destination_id")
    assert_not_includes events.pluck(:properties).to_json, "0701020304"
  end

  # Turbo précharge un lien au survol (au toucher sur téléphone) avec Sec-Purpose: prefetch, que la mesure ignore ; le clic
  # réutilise ensuite la page préchargée sans rappeler le serveur. Le lien de la fiche imprimable n'est donc jamais préchargé.
  test "the printable sheet link is never prefetched, so opening it is measured" do
    get "/r1", params: { src: "tiktok" }
    digest = css_select("input[name=digest]").first["value"]
    attempt = css_select("input[name=revision_attempt]").first["value"]
    post revision_campaign_practice_path("r1"), params: { digest:, revision_attempt: attempt, answers: { "0" => { blanks: { "0" => "4,8" } } } }
    post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }

    assert_select "a[href='#{revision_campaign_print_path('r1')}'][data-turbo-prefetch='false']"
  end

  test "a contact posted from an older tab and its printable sheet keep that tab's source" do
    get "/r1", params: { src: "tiktok" }
    digest = css_select("input[name=digest]").first["value"]
    attempt = css_select("input[name=revision_attempt]").first["value"]
    get "/r1", params: { src: "facebook" }

    post revision_campaign_practice_path("r1"), params: { digest:, revision_attempt: attempt, answers: { "0" => { blanks: { "0" => "4,8" } } } }
    contact = css_select("input[name=revision_contact]").first["value"]
    post revision_campaign_contact_path("r1"), params: { revision_contact: contact, phone: "0701020304" }
    get revision_campaign_print_path("r1")

    assert_response :success
    names = %w[notion_practice_completed revision_contact_submitted revision_pdf_requested]
    assert_equal [ "tiktok" ] * 3, Orm::AnalyticsEvent.where(name: names).pluck(Arel.sql("properties->>'source'"))
  end

  test "preview requests do not start a measurable journey" do
    %w[Sec-Purpose X-Sec-Purpose Purpose].each do |header|
      get "/r1", headers: { header => "prefetch" }
      assert_response :success
      assert_nil cookies[:lnc_origin]
    end
    assert_empty Orm::AnalyticsEvent.where(name: %w[visit_landed revision_sheet_opened])
  end
  test "a group click without a placement is recorded as unknown" do
    get "/r1"
    get revision_campaign_group_path("r1")

    assert_response :found
    click = Orm::AnalyticsEvent.find_by!(name: "whatsapp_group_clicked")
    assert_equal "unknown", click.properties.fetch("placement")
  end

  test "prefetching an unlocked printable sheet does not record a print event" do
    travel_to Time.current.beginning_of_hour do
      get "/r1"
      digest = css_select("input[name=digest]").first["value"]
      post revision_campaign_practice_path("r1"), params: { digest: }
      post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }
      assert_response :success

      get revision_campaign_print_path("r1"), headers: { "Sec-Purpose" => "prefetch" }
      assert_response :success
      assert_empty Orm::AnalyticsEvent.where(name: "revision_pdf_requested")
    end
  end

  test "an expired visit is replaced on a later group click" do
    get "/r1", params: { src: "tiktok" }

    travel 2.hours do
      get revision_campaign_group_path("r1", from: "sheet")
      assert_response :found
    end

    click = Orm::AnalyticsEvent.find_by!(name: "whatsapp_group_clicked")
    assert_equal "direct", click.properties.fetch("source")
  end

  test "practice starts without a matching visitor or campaign are ignored" do
    get "/r1"
    attempt = css_select("input[name=revision_attempt]").first["value"]
    other = create_revision_campaign(essential: @notion, short_path: "r2")

    assert_no_difference -> { Orm::AnalyticsEvent.where(name: "notion_practice_started").count } do
      open_session.post revision_campaign_start_path("r1"), params: { revision_attempt: attempt }
      post revision_campaign_start_path(other.short_path), params: { revision_attempt: attempt }
      post revision_campaign_start_path("r1"), params: { revision_attempt: "expired" }
      assert_response :no_content
    end
  end

  test "losing the attribution cookie leaves the printable sheet available but untracked" do
    get "/r1"
    digest = css_select("input[name=digest]").first["value"]
    post revision_campaign_practice_path("r1"), params: { digest: }
    stub_any_instance(Catalog::RevisionCampaignsController, :readable_origin, -> { nil }) do
      assert_no_difference -> { Orm::AnalyticsEvent.where(name: "revision_contact_submitted").count } do
        post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }
        assert_response :success
        assert_select "a[href=?]", revision_campaign_print_path("r1")
      end
    end
  end

  test "a browser without an attribution visit can still unlock and print" do
    get "/r1", headers: { "Sec-Purpose" => "prefetch" }
    digest = css_select("input[name=digest]").first["value"]

    assert_no_difference -> { Orm::AnalyticsEvent.where(name: %w[revision_contact_submitted revision_pdf_requested]).count } do
      post revision_campaign_practice_path("r1"), params: { digest: }
      post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }
      get revision_campaign_print_path("r1")
      assert_response :success
    end
  end

  test "a written answer starts and completes a measured attempt" do
    @notion.update!(sheet: @notion.sheet.merge("practice" => { "questions" => [ written_question ] }))
    get "/r1"
    digest = css_select("input[name=digest]").first["value"]
    attempt = css_select("input[name=revision_attempt]").first["value"]

    post revision_campaign_practice_path("r1"), params: { digest:, revision_attempt: attempt, answers: { "0" => { text: "Les termes restent additionnés." } } }

    assert_response :success
    assert_equal [ "notion_practice_completed", "notion_practice_started" ],
                 Orm::AnalyticsEvent.where(name: %w[notion_practice_started notion_practice_completed]).order(:name).pluck(:name)
  end

  test "rate limiting keeps a compatible correction and retires it when the training changes" do
    get "/r1"
    digest = css_select("input[name=digest]").first["value"]
    attempt = css_select("input[name=revision_attempt]").first["value"]
    payload = { digest:, revision_attempt: attempt, answers: { "0" => { blanks: { "0" => "4,8" } } } }
    30.times { post revision_campaign_practice_path("r1"), params: payload }

    post revision_campaign_practice_path("r1"), params: payload
    assert_response :too_many_requests
    assert_select "input[name=revision_contact]"

    post revision_campaign_contact_path("r1"), params: { revision_contact: css_select("input[name=revision_contact]").first["value"], phone: "" }
    assert_response :unprocessable_entity
    assert_select "input[name=revision_contact]"

    sheet = @notion.sheet.deep_dup
    sheet["practice"]["questions"].first["answers"].first["content"] = "5,3"
    @notion.update!(sheet:)

    post revision_campaign_practice_path("r1"), params: payload
    assert_response :too_many_requests
    assert_not_includes response.body, PracticeHelper::EXPLANATION
    assert_select "input[name=revision_contact]", count: 0

    stub_any_instance(Repositories::Catalog::EssentialRepository, :practice_for, ->(**) { nil }) do
      post revision_campaign_practice_path("r1"), params: payload
      assert_response :not_found
    end
  end

  test "a new check counts a new attempt and replacing the group preserves distinct destinations" do
    get "/r1"
    digest = css_select("input[name=digest]").first["value"]
    2.times do
      attempt = css_select("input[name=revision_attempt]").first["value"]
      post revision_campaign_practice_path("r1"), params: { digest:, revision_attempt: attempt, answers: { "0" => { blanks: { "0" => "4,8" } } } }
      assert_response :success
    end
    assert_equal 2, Orm::AnalyticsEvent.where(name: "notion_practice_completed").count

    get revision_campaign_group_path("r1", from: "sheet")
    assert_response :found
    destination = @campaign.destinations.create!(url: "https://chat.whatsapp.com/ZyXwVuTsRqPoNmLkJi9876", author: @campaign.author)
    get revision_campaign_group_path("r1", from: "sheet")
    assert_redirected_to destination.url
    clicks = Orm::AnalyticsEvent.where(name: "whatsapp_group_clicked").order(:id).pluck(:properties)
    assert_equal [ "sheet", "sheet" ], clicks.map { it.fetch("placement") }
    assert_equal [ @campaign.destinations.first.public_id, destination.public_id ], clicks.map { it.fetch("destination_id") }
  end
end
