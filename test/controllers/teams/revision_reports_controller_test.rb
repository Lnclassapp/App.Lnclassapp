require "test_helper"

class Teams::RevisionReportsControllerTest < ActionDispatch::IntegrationTest
  test "only the team can open the revision report" do
    sign_in_as create_student
    get teams_revision_report_path
    assert_response :not_found
    get contacts_teams_revision_report_path
    assert_response :not_found
  end

  test "the report shows the selected period and an empty state" do
    sign_in_as create_team_member
    get teams_revision_report_path(period: "7d", source: "whatsapp")
    assert_response :success
    assert_select "#revision-report"
    assert_select "#revision-report-empty"
  end
  test "a return through WhatsApp counts once only after a previous different notion" do
    visitor = SecureRandom.uuid
    prior = create_revision_campaign
    current = create_revision_campaign
    old_time = 10.days.ago
    recent_time = 1.day.ago
    event("revision_sheet_opened", prior, at: old_time, visitor:, source: "facebook", journey: "old")
    event("visit_landed", current, at: recent_time, visitor:, source: "whatsapp", journey: "new")
    event("revision_sheet_opened", current, at: recent_time + 1.second, visitor:, source: "whatsapp", journey: "new")
    2.times do |i|
      event("notion_practice_completed", current, at: recent_time + (10 + i).seconds, visitor:, source: "whatsapp", journey: "new")
    end
    event("whatsapp_group_clicked", current, at: recent_time + 15.seconds, visitor:, source: "whatsapp", journey: "new", placement: "result")
    event("notion_practice_completed", current, at: recent_time, visitor: SecureRandom.uuid, source: "facebook", journey: "other")
    sign_in_as create_team_member

    get teams_revision_report_path(period: "7d", campaign: current.public_id, source: "whatsapp", notion: current.essential.slug)

    assert_response :success
    assert_select "[data-metric=visit_landed]", text: "1"
    assert_select "[data-metric=notion_practice_completed]", text: "2"
    assert_select "[data-placement=result]", text: "1"
    assert_select "#revision-whatsapp-returns", text: "1"
  end

  test "filters visitors by a publication identifier and ignores malformed identifiers" do
    campaign = create_revision_campaign
    %w[video-1 video-2].each do |publication|
      event("visit_landed", campaign, at: Time.current, visitor: SecureRandom.uuid, source: "tiktok", journey: publication, publication:)
    end
    sign_in_as create_team_member
    get teams_revision_report_path(publication: "video-1")
    assert_select "[data-metric=visit_landed]", text: "1"
    get teams_revision_report_path(publication: [ "video-2" ])
    assert_select "[data-metric=visit_landed]", text: "2"
  end

  test "contacts are only displayed by the separate uncached register" do
    campaign = create_revision_campaign
    Orm::RevisionCampaignContact.create!(revision_campaign: campaign, phone: "0701020304")
    sign_in_as create_team_member

    get teams_revision_report_path
    assert_not_includes response.body, "0701020304"
    get contacts_teams_revision_report_path(campaign: campaign.public_id)
    assert_response :success
    assert_includes response.headers["Cache-Control"], "no-store"
    assert_select "a[href='tel:+2250701020304']"
  end

  test "the contact register lists all campaigns by default and filters by notion over the school year" do
    campaign = create_revision_campaign
    other = create_revision_campaign
    Orm::RevisionCampaignContact.create!(revision_campaign: campaign, phone: "0701020304")
    Orm::RevisionCampaignContact.create!(revision_campaign: other, phone: "0701020305")
    last_year = Entities::School::ReportingPeriod.school_year_start(Date.current) - 1
    Orm::RevisionCampaignContact.create!(revision_campaign: campaign, phone: "0701020306", created_at: last_year.noon)
    sign_in_as create_team_member

    get contacts_teams_revision_report_path
    assert_response :success
    assert_select "a[href^='tel:']", count: 2

    get contacts_teams_revision_report_path(period: "year", notion: campaign.essential.slug)

    assert_response :success
    assert_select "a[href='tel:+2250701020304']"
    assert_select "a[href='tel:+2250701020305']", count: 0
    assert_select "a[href='tel:+2250701020306']", count: 0
  end

  private

  def event(name, campaign, at:, visitor:, source:, journey:, **extra)
    Orm::AnalyticsEvent.insert_all!([ {
      name:, occurred_at: at, occurred_on: at.utc.to_date, visitor_id: visitor,
      properties: { campaign_id: campaign.public_id, notion_id: campaign.essential_id, journey_id: journey, source:, **extra }
    } ])
  end
end
