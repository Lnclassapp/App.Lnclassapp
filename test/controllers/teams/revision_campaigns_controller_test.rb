require "test_helper"

# Chantier mp-fiches-invitees, lot 0 (ADR-0152, UDR-0191 « Configuration de la campagne côté équipe ») : l'équipe prépare
# une campagne (notion, adresse courte, groupe WhatsApp), la publie ou la ferme, et remplace le groupe sans changer l'adresse.
# CA-07 (adresse courte), CA-08 (invitation invalide), CA-11 (accès équipe), CA-06 (le remplacement vaut dès le clic suivant).
class Teams::RevisionCampaignsControllerTest < ActionDispatch::IntegrationTest
  NEW_INVITE = "https://chat.whatsapp.com/ZyXwVuTsRqPoNmLkJi9876".freeze

  setup do
    @member = create_team_member(team_role: "content")
    @essential = create_essential(name: "Les fractions")
  end

  def campaign_params(**overrides)
    { revision_campaign: { notion: @essential.slug, short_path: "", whatsapp_url: Factories::Catalog::WHATSAPP_INVITE }.merge(overrides) }
  end

  def error_message(attribute, kind)
    I18n.t("activemodel.errors.models.dtos/catalog/revision_campaign_input.attributes.#{attribute}.#{kind}")
  end

  # CA-11
  test "outside the team, every campaign address is refused" do
    campaign = create_revision_campaign
    draft = create_revision_campaign(status: "draft")
    [ create_teacher, create_student ].each do |outsider|
      sign_in_as outsider

      get teams_revision_campaigns_path
      assert_response :forbidden
      get new_teams_revision_campaign_path
      assert_response :forbidden
      post teams_revision_campaigns_path, params: campaign_params
      assert_response :forbidden
      get edit_teams_revision_campaign_path(campaign)
      assert_response :forbidden
      patch teams_revision_campaign_path(campaign), params: { revision_campaign: { short_path: "pris" } }
      assert_response :forbidden
      patch close_teams_revision_campaign_path(campaign)
      assert_response :forbidden
      patch publish_teams_revision_campaign_path(draft)
      assert_response :forbidden
      patch teams_revision_campaign_whatsapp_destination_path(campaign), params: { revision_campaign: { whatsapp_url: NEW_INVITE } }
      assert_response :forbidden
      sign_out
    end

    assert_equal "active", campaign.reload.status
    assert_equal [ Factories::Catalog::WHATSAPP_INVITE ], campaign.destinations.pluck(:url)
    assert_equal "draft", draft.reload.status
    assert_equal 2, Orm::RevisionCampaign.count
  end

  test "without a session, the team addresses ask to sign in" do
    get teams_revision_campaigns_path

    assert_redirected_to new_session_path
  end

  test "the list shows each campaign with its short address, its notion and its state" do
    create_revision_campaign(essential: @essential, short_path: "r1")
    sign_in_as @member

    get teams_revision_campaigns_path

    assert_response :success
    assert_select "#revision_campaigns li", 1
    assert_select "#revision_campaigns li", text: %r{/r1}
    assert_select "#revision_campaigns li", text: /Les fractions/
    assert_select "#revision_campaigns li", text: /#{I18n.t('teams.revision_campaigns.statuses.active')}/
    assert_select "a[href='#{new_teams_revision_campaign_path}']"
  end

  test "an empty list says so" do
    sign_in_as @member

    get teams_revision_campaigns_path

    assert_select "#revision_campaigns li", 0
    assert_select "#revision_campaigns_empty", text: /#{I18n.t('teams.revision_campaigns.index.empty_title')}/
  end

  test "the creation form proposes the next automatic address and only published notions" do
    create_revision_campaign(short_path: "r1")
    draft = create_essential(name: "Brouillon", status: "draft")
    sign_in_as @member

    get new_teams_revision_campaign_path

    assert_response :success
    assert_select "input[name='revision_campaign[short_path]'][placeholder=r2]"
    assert_select "select[name='revision_campaign[notion]'] option[value='#{@essential.slug}']", text: /Les fractions/
    assert_select "select[name='revision_campaign[notion]'] option[value='#{draft.slug}']", 0
    assert_select "input[name='revision_campaign[whatsapp_url]'][type=url]"
  end

  # CA-07
  test "accepting the automatic address prepares the campaign as a draft at the next rN" do
    create_revision_campaign(short_path: "r4")
    sign_in_as @member

    post teams_revision_campaigns_path, params: campaign_params

    campaign = Orm::RevisionCampaign.find_by!(essential: @essential)
    assert_redirected_to edit_teams_revision_campaign_path(campaign)
    assert_equal "r5", campaign.short_path
    assert_equal "draft", campaign.status
    assert_nil campaign.published_at
    assert_equal [ Factories::Catalog::WHATSAPP_INVITE ], campaign.destinations.pluck(:url)
    assert_equal @member.id, campaign.author_id
  end

  # CA-07
  test "a free path is normalized and kept" do
    sign_in_as @member

    post teams_revision_campaigns_path, params: campaign_params(short_path: " Revision-Fractions ")

    assert_equal "revision-fractions", Orm::RevisionCampaign.sole.short_path
  end

  # CA-07
  test "a path already taken or reserved by Lnclass is refused, with the reason on the field" do
    create_revision_campaign(short_path: "revision-fractions", status: "closed")
    sign_in_as @member

    post teams_revision_campaigns_path, params: campaign_params(short_path: "revision-fractions")
    assert_response :unprocessable_entity
    assert_select "#revision_campaign_short_path_error", text: /#{error_message(:short_path, :taken)}/

    post teams_revision_campaigns_path, params: campaign_params(short_path: "login")
    assert_response :unprocessable_entity
    assert_select "#revision_campaign_short_path_error", text: /#{error_message(:short_path, :reserved)}/

    assert_equal 1, Orm::RevisionCampaign.count
  end

  test "a notion that is not published, or unknown, is refused" do
    draft = create_essential(status: "draft")
    sign_in_as @member

    post teams_revision_campaigns_path, params: campaign_params(notion: draft.slug)
    assert_response :unprocessable_entity
    assert_select "#revision_campaign_notion_error", text: /#{error_message(:notion, :unavailable)}/
    post teams_revision_campaigns_path, params: campaign_params(notion: "inconnue")
    assert_response :unprocessable_entity

    assert_select "#revision_campaign_notion_error", text: /#{error_message(:notion, :unavailable)}/
    assert_equal 0, Orm::RevisionCampaign.count
  end

  # CA-08
  test "a malformed invitation is refused at creation" do
    sign_in_as @member

    post teams_revision_campaigns_path, params: campaign_params(whatsapp_url: "https://evil.example/chat.whatsapp.com/x")

    assert_response :unprocessable_entity
    assert_select "#revision_campaign_whatsapp_url_error", text: /#{error_message(:whatsapp_url, :invalid)}/
    assert_equal 0, Orm::RevisionCampaign.count
  end

  test "publishing opens the campaign and freezes its address; closing keeps the address to the campaign" do
    campaign = create_revision_campaign(essential: @essential, short_path: "r1", status: "draft")
    sign_in_as @member

    patch teams_revision_campaign_path(campaign), params: { revision_campaign: { short_path: "revision-fractions" } }
    assert_redirected_to edit_teams_revision_campaign_path(campaign)
    assert_equal "revision-fractions", campaign.reload.short_path

    first_publication = Time.zone.local(2026, 12, 1, 9, 0)
    travel_to(first_publication) { patch publish_teams_revision_campaign_path(campaign) }
    assert_redirected_to edit_teams_revision_campaign_path(campaign)
    assert_equal "active", campaign.reload.status
    assert_equal first_publication, campaign.published_at

    get edit_teams_revision_campaign_path(campaign)
    assert_select "input[name='revision_campaign[short_path]']", 0
    assert_select "[data-clipboard-text-value$='/revision-fractions']"

    patch teams_revision_campaign_path(campaign), params: { revision_campaign: { short_path: "autre" } }
    assert_response :unprocessable_entity
    assert_select "#revision_campaign_short_path_error", text: /#{error_message(:short_path, :published)}/
    assert_equal "revision-fractions", campaign.reload.short_path

    patch close_teams_revision_campaign_path(campaign)
    assert_equal "closed", campaign.reload.status
    patch publish_teams_revision_campaign_path(campaign)
    assert_equal "active", campaign.reload.status
    assert_equal first_publication, campaign.reload.published_at
  end

  # CA-07
  test "renaming a draft to a taken or reserved path is refused, and both campaigns keep their address" do
    other = create_revision_campaign(short_path: "revision-fractions")
    campaign = create_revision_campaign(essential: @essential, short_path: "r1", status: "draft")
    sign_in_as @member

    patch teams_revision_campaign_path(campaign), params: { revision_campaign: { short_path: "Revision-Fractions" } }
    assert_response :unprocessable_entity
    assert_select "#revision_campaign_short_path_error", text: /#{error_message(:short_path, :taken)}/

    patch teams_revision_campaign_path(campaign), params: { revision_campaign: { short_path: "teams" } }
    assert_response :unprocessable_entity
    assert_select "#revision_campaign_short_path_error", text: /#{error_message(:short_path, :reserved)}/

    assert_equal "r1", campaign.reload.short_path
    assert_equal "revision-fractions", other.reload.short_path
  end

  test "a closed campaign whose notion was withdrawn cannot be reopened" do
    campaign = create_revision_campaign(essential: @essential, status: "closed")
    @essential.update!(status: "archived", archived_at: Time.current)
    sign_in_as @member

    patch publish_teams_revision_campaign_path(campaign)

    assert_equal I18n.t("teams.revision_campaigns.publish.unavailable"), flash[:alert]
    assert_equal "closed", campaign.reload.status
  end

  test "a campaign whose notion was withdrawn cannot be published" do
    campaign = create_revision_campaign(essential: @essential, status: "draft")
    @essential.update!(status: "archived", archived_at: Time.current)
    sign_in_as @member

    patch publish_teams_revision_campaign_path(campaign)

    assert_redirected_to edit_teams_revision_campaign_path(campaign)
    assert_equal I18n.t("teams.revision_campaigns.publish.unavailable"), flash[:alert]
    assert_equal "draft", campaign.reload.status
  end

  test "the edit page separates the short address and the WhatsApp invitation, and shows the active group" do
    campaign = create_revision_campaign(essential: @essential, short_path: "r1")
    sign_in_as @member

    get edit_teams_revision_campaign_path(campaign)

    assert_response :success
    assert_select "#revision_campaign_short_address h2", text: I18n.t("teams.revision_campaigns.edit.short_address")
    assert_select "#revision_campaign_whatsapp h2", text: I18n.t("teams.revision_campaigns.edit.whatsapp")
    assert_select "#revision_campaign_whatsapp", text: /#{Regexp.escape(Factories::Catalog::WHATSAPP_INVITE)}/
    assert_select "#revision_campaign_whatsapp form[action='#{teams_revision_campaign_whatsapp_destination_path(campaign)}']"
  end

  # CA-06, CA-08
  test "replacing the invitation takes effect at once; a malformed one keeps the active group" do
    campaign = create_revision_campaign(essential: @essential, short_path: "r1")
    sign_in_as @member

    patch teams_revision_campaign_whatsapp_destination_path(campaign), params: { revision_campaign: { whatsapp_url: "http://chat.whatsapp.com/abc" } }
    assert_response :unprocessable_entity
    assert_select "#revision_campaign_whatsapp_url_error", text: /#{error_message(:whatsapp_url, :invalid)}/
    assert_select "#revision_campaign_whatsapp", text: /#{Regexp.escape(Factories::Catalog::WHATSAPP_INVITE)}/
    get revision_campaign_group_path("r1")
    assert_redirected_to Factories::Catalog::WHATSAPP_INVITE

    patch teams_revision_campaign_whatsapp_destination_path(campaign), params: { revision_campaign: { whatsapp_url: NEW_INVITE } }
    assert_redirected_to edit_teams_revision_campaign_path(campaign)
    assert_equal I18n.t("teams.revision_campaign_destinations.update.done"), flash[:notice]
    assert_equal [ Factories::Catalog::WHATSAPP_INVITE, NEW_INVITE ], campaign.destinations.order(:id).pluck(:url)

    get revision_campaign_group_path("r1")
    assert_redirected_to NEW_INVITE

    patch teams_revision_campaign_whatsapp_destination_path(campaign), params: { revision_campaign: { whatsapp_url: NEW_INVITE } }
    assert_equal 2, campaign.destinations.count
    patch teams_revision_campaign_whatsapp_destination_path(campaign), params: { revision_campaign: { whatsapp_url: " " } }
    assert_response :unprocessable_entity
    assert_select "#revision_campaign_whatsapp_url_error", text: /#{error_message(:whatsapp_url, :blank)}/
    get "/r1"
    assert_response :success
    assert_select "h1", text: "Les fractions"
  end

  test "missing campaigns cannot be renamed, published or assigned a group" do
    sign_in_as @member
    public_id = SecureRandom.uuid

    patch teams_revision_campaign_path(public_id), params: campaign_params(short_path: "r100")
    assert_response :not_found
    patch publish_teams_revision_campaign_path(public_id)
    assert_response :not_found
    patch teams_revision_campaign_whatsapp_destination_path(public_id), params: campaign_params(whatsapp_url: NEW_INVITE)
    assert_response :not_found
  end

  test "the creation form requires a WhatsApp invitation" do
    sign_in_as @member

    assert_no_difference -> { Orm::RevisionCampaign.count } do
      post teams_revision_campaigns_path, params: campaign_params(whatsapp_url: "")
    end

    assert_response :unprocessable_entity
    assert_select "#revision_campaign_whatsapp_url_error", text: error_message(:whatsapp_url, :blank)
  end

  test "resubmitting the same normalized address keeps the draft unchanged" do
    sign_in_as @member
    campaign = create_revision_campaign(status: "draft", short_path: "r21")

    patch teams_revision_campaign_path(campaign), params: campaign_params(short_path: " R21 ")

    assert_redirected_to edit_teams_revision_campaign_path(campaign)
    assert_equal "r21", campaign.reload.short_path
  end

  test "an unknown campaign is not found" do
    sign_in_as @member

    get edit_teams_revision_campaign_path("inconnue00000")

    assert_response :not_found
  end
end
