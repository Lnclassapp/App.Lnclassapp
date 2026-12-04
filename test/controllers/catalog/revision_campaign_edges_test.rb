require "test_helper"

# Chantier mp-fiches-invitees (ADR-0152, CA-01 à CA-05) : les cas de bord du parcours invité que ne couvrent ni
# guest_revision_practice_test ni revision_campaign_analytics_test. Notion sans entraînement, robot, freins de débit,
# jetons de parcours falsifiés, d'une autre campagne ou sans cookie d'origine, retour après la fenêtre de visite.
class Catalog::RevisionCampaignEdgesTest < ActionDispatch::IntegrationTest
  ANSWER = { "0" => { blanks: { "0" => "4,8" } } }.freeze
  ROBOT = { "User-Agent" => "Googlebot/2.1" }.freeze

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

  def correct(headers: {}, **params)
    post revision_campaign_practice_path("r1"), params: { digest: @digest, answers: ANSWER, **params }, headers:
  end

  def completed = Orm::AnalyticsEvent.where(name: "notion_practice_completed").count

  test "a notion without practice cannot be corrected, before and after the limit" do
    create_revision_campaign(essential: create_essential(course: @notion.course), short_path: "r2")

    post revision_campaign_practice_path("r2"), params: { digest: "x" }
    assert_response :not_found
    30.times { post revision_campaign_practice_path("r2"), params: { digest: "x" } }

    assert_response :not_found
  end

  test "a robot can read, correct, ask and print without leaving any measure" do
    open_sheet(**ROBOT)
    correct(headers: ROBOT, revision_attempt: @attempt)
    assert_response :success
    post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }, headers: ROBOT
    assert_response :success
    get revision_campaign_print_path("r1"), headers: ROBOT

    assert_response :success
    assert_empty Orm::AnalyticsEvent.all
  end

  test "a start without attempt is accepted and not counted" do
    post revision_campaign_start_path("r1")

    assert_response :no_content
    assert_empty Orm::AnalyticsEvent.all
  end

  test "past the correction limit, a guest keeps the attempt but no correction is shown without a previous one" do
    open_sheet
    30.times { correct(digest: "ancienne") }
    correct(revision_attempt: @attempt)

    assert_response :too_many_requests
    assert_select "input[name=revision_attempt][value='#{@attempt}']"
    assert_select "input[name=revision_contact]", count: 0
  end

  test "past the request limit, a guest with a correction keeps the form and its journey token" do
    open_sheet
    correct(revision_attempt: @attempt)
    contact = css_select("input[name=revision_contact]").first["value"]
    5.times { post revision_campaign_contact_path("r1"), params: { phone: "0701020304" } }
    post revision_campaign_contact_path("r1"), params: { phone: [ "x" ], revision_contact: contact }

    assert_response :too_many_requests
    assert_select "input[name=revision_contact][value='#{contact}']"
  end

  test "only the visitor's own attempt for this campaign is counted" do
    open_sheet
    correct(revision_attempt: "falsifie")
    create_revision_campaign(essential: create_practice_notion(course: create_course), short_path: "r2")
    get "/r2"
    correct(revision_attempt: css_select("input[name=revision_attempt]").first["value"])
    assert_equal 0, completed

    correct(revision_attempt: @attempt)
    assert_equal 1, completed
    next_attempt = css_select("input[name=revision_attempt]").first["value"]
    cookies.delete("lnc_origin")
    correct(revision_attempt: next_attempt)
    assert_response :success
    post revision_campaign_contact_path("r1"), params: { phone: "0701020304" }

    assert_response :success
    assert_equal 1, completed
    assert_empty Orm::AnalyticsEvent.where(name: "revision_contact_submitted")
  end

  test "a return after the visit window opens a new journey" do
    open_sheet
    travel GrowthArrival::VISIT_WINDOW * 3 do
      open_sheet
    end

    assert_equal 2, Orm::AnalyticsEvent.where(name: "revision_sheet_opened").distinct.count(Arel.sql("properties->>'journey_id'"))
  end
end
