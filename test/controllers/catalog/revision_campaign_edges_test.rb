require "test_helper"

# Chantier mp-fiches-invitees (ADR-0152, CA-01 à CA-05) : les cas de bord du parcours invité. Notion sans entraînement, numéro
# mal formé, fiche retirée entre deux étapes, robot, freins de débit et jetons de parcours falsifiés, périmés ou d'un autre visiteur.
class Catalog::RevisionCampaignEdgesTest < ActionDispatch::IntegrationTest
  ANSWER = { "0" => { blanks: { "0" => "4,8" } } }.freeze

  setup do
    Rails.cache.clear
    @notion = create_practice_notion(course: create_course)
    @campaign = create_revision_campaign(essential: @notion, short_path: "r1")
  end

  def open_sheet(**headers)
    get("/r1", headers:)
    @digest = css_select("input[name=digest]").first&.[]("value")
    @attempt = css_select("input[name=revision_attempt]").first&.[]("value")
  end

  def correct(**params) = post revision_campaign_practice_path("r1"), params: { digest: @digest, answers: ANSWER, **params }

  def event_names = Orm::AnalyticsEvent.where.not(name: "visit_landed").pluck(:name)

  test "a notion without practice cannot be corrected, even once the limit is reached" do
    create_revision_campaign(essential: create_essential(course: @notion.course), short_path: "r2")

    31.times { post revision_campaign_practice_path("r2"), params: { digest: "x" } }

    assert_response :not_found
  end

  test "a phone that is not a short text is refused" do
    open_sheet
    correct(revision_attempt: @attempt)

    [ { phone: [ "0701020304" ] }, { phone: "0701020304#{' ' * 20}" } ].each do |params|
      post revision_campaign_contact_path("r1"), params: params
      assert_response :unprocessable_entity
    end
    assert_empty Orm::RevisionCampaignContact.all
  end

  test "a sheet withdrawn after the request is not printed" do
    open_sheet
    correct
    post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }
    @notion.update!(sheet: {})

    get revision_campaign_print_path("r1")

    assert_response :not_found
  end

  test "a robot can read, correct, ask and print without leaving any measure" do
    open_sheet("User-Agent" => "Googlebot/2.1")
    correct
    post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }, headers: { "User-Agent" => "Googlebot/2.1" }
    get revision_campaign_print_path("r1"), headers: { "User-Agent" => "Googlebot/2.1" }

    assert_response :success
    assert_empty Orm::AnalyticsEvent.all
  end

  test "a start without attempt is accepted and not counted" do
    post revision_campaign_start_path("r1")

    assert_response :no_content
    assert_empty Orm::AnalyticsEvent.all
  end

  test "a written answer alone completes the practice" do
    written = create_practice_notion(course: create_course, questions: [ written_question ])
    create_revision_campaign(essential: written, short_path: "r2")
    get "/r2"
    digest = css_select("input[name=digest]").first["value"]
    attempt = css_select("input[name=revision_attempt]").first["value"]

    post revision_campaign_practice_path("r2"), params: { digest:, revision_attempt: attempt, answers: { "0" => { text: "Parce que." } } }

    assert_response :success
    assert_equal 1, Orm::AnalyticsEvent.where(name: "notion_practice_completed").count
  end

  test "a correction asked from the practice frame renders only the result" do
    open_sheet
    correct(revision_attempt: @attempt)
    frame = css_select("turbo-frame").first["id"]

    correct(revision_attempt: @attempt)
    assert_select "main", count: 1
    post revision_campaign_practice_path("r1"), params: { digest: @digest, answers: ANSWER }, headers: { "Turbo-Frame" => frame }

    assert_response :success
    assert_select "main", count: 0
  end

  test "past the correction limit, a guest keeps the attempt but no correction is shown without a previous one" do
    open_sheet
    30.times { correct(digest: "ancienne") }
    correct(revision_attempt: @attempt)

    assert_response :too_many_requests
    assert_select "input[name=revision_attempt][value='#{@attempt}']"
    assert_select "input[name=revision_contact]", count: 0
  end

  test "past the correction limit, the previous correction stays readable with its sheet request" do
    open_sheet
    correct(revision_attempt: @attempt)
    29.times { correct(digest: "ancienne") }
    correct(revision_attempt: @attempt)

    assert_response :too_many_requests
    assert_select "input[name=revision_contact]"
  end

  test "past the request limit, a guest without correction is not found and a guest with one keeps the form" do
    6.times { post revision_campaign_contact_path("r1"), params: { phone: "0701020304" } }
    assert_response :not_found

    Rails.cache.clear
    open_sheet
    correct(revision_attempt: @attempt)
    contact = css_select("input[name=revision_contact]").first["value"]
    5.times { post revision_campaign_contact_path("r1"), params: { phone: "0701020304" } }
    post revision_campaign_contact_path("r1"), params: { phone: [ "x" ], revision_contact: contact }

    assert_response :too_many_requests
    assert_select "input[name=revision_contact][value='#{contact}']"
  end

  test "a tampered, foreign or orphan token is not counted" do
    open_sheet
    correct(revision_attempt: "falsifie")
    create_revision_campaign(essential: create_practice_notion(course: create_course), short_path: "r2")
    get "/r2"
    foreign = css_select("input[name=revision_attempt]").first["value"]
    correct(revision_attempt: foreign)
    cookies.delete("lnc_origin")
    correct(revision_attempt: @attempt)
    assert_response :success
    post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }

    assert_response :success
    assert_empty Orm::AnalyticsEvent.where(name: "revision_contact_submitted")
    assert_empty Orm::AnalyticsEvent.where(name: %w[notion_practice_started notion_practice_completed])
  end

  test "a return after the visit window opens a new journey" do
    open_sheet
    travel GrowthArrival::VISIT_WINDOW * 3 do
      open_sheet
    end

    assert_equal 2, Orm::AnalyticsEvent.where(name: "revision_sheet_opened").distinct.count(Arel.sql("properties->>'journey_id'"))
  end

  test "a group click from an unknown place is counted as unknown" do
    open_sheet

    get revision_campaign_group_path("r1", from: "ailleurs")

    assert_response :found
    assert_equal [ "unknown" ], Orm::AnalyticsEvent.where(name: "whatsapp_group_clicked").map { it.properties.fetch("placement") }
  end
end
