require "test_helper"

# Chantier mp-fiches-invitees, lot 0 (ADR-0152 « Adresse de publication ») : l'adresse courte d'une campagne, à la racine
# (lnclass.com/r1) ou sous /r/, affiche la fiche sans redirection ; le lien d'action du groupe résout la destination à chaque
# clic. CA-02 (campagne fermée ou contenu retiré : introuvable), CA-06 (lien du groupe), CA-07 (adresse courte et attribution).
# La fiche complète (questions, correction) arrive au lot A ; ici, la notion et le lien du groupe.
class Catalog::RevisionCampaignsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @essential = create_essential(name: "Les fractions")
  end

  # CA-07
  test "the root short address shows the notion without a session nor a redirection" do
    create_revision_campaign(essential: @essential, short_path: "revision-fractions")

    get "/revision-fractions"

    assert_response :success
    assert_select "h1", text: "Les fractions"
    assert_select "a[href='#{revision_campaign_group_path('revision-fractions', from: 'sheet')}']"
    get "/r/revision-fractions"
    assert_response :success
    assert_select "h1", text: "Les fractions"
  end

  test "the short address is read in lowercase" do
    create_revision_campaign(essential: @essential, short_path: "r7")

    get "/R7"

    assert_response :success
  end

  # CA-07
  test "the attribution parameters of the publication are kept on the visit" do
    create_revision_campaign(essential: @essential, short_path: "r1")

    get "/r1", params: { src: "tiktok", utm_campaign: "fractions_3e" }

    event = Orm::AnalyticsEvent.where(name: "visit_landed").sole
    assert_equal({ "source" => "tiktok", "campaign" => "fractions_3e", "page" => "catalog/revision_campaigns#show" }, event.properties.slice("source", "campaign", "page"))
  end

  test "a valid short path for a missing campaign is not found on the explicit route" do
    get revision_campaign_path("r999999")

    assert_response :not_found
  end

  test "an unknown single segment is not found, and an application route always wins" do
    get "/pas-une-campagne"
    assert_response :not_found

    create_revision_campaign(essential: @essential, short_path: "r1")
    get "/r1.json"
    assert_response :not_found
    get "/niveaux"
    assert_response :success
  end

  # CA-02
  test "a draft or closed campaign, or a withdrawn notion or lesson, is not found" do
    draft = create_revision_campaign(short_path: "r1", status: "draft")
    closed = create_revision_campaign(short_path: "r2", status: "closed")
    withdrawn_notion = create_revision_campaign(essential: create_essential(status: "archived"), short_path: "r3")
    withdrawn_lesson = create_revision_campaign(essential: create_essential(course: create_course(status: "archived")), short_path: "r4")

    [ draft, closed, withdrawn_notion, withdrawn_lesson ].each do |campaign|
      get "/#{campaign.short_path}"
      assert_response :not_found, campaign.short_path
      get revision_campaign_path(campaign.short_path)
      assert_response :not_found, campaign.short_path
      get revision_campaign_group_path(campaign.short_path, from: "sheet")
      assert_response :not_found, campaign.short_path
    end
  end

  # ADR-0152 : une campagne en préparation ou fermée ne se distingue pas, à la racine, d'une adresse inconnue.
  test "at the root, a campaign that is not open matches no route, exactly like an unknown address" do
    create_revision_campaign(short_path: "r9", status: "draft")
    create_revision_campaign(short_path: "r8", status: "closed")

    %w[/pas-une-campagne /r9 /r8].each do |path|
      get path
      assert_response :not_found
      assert_includes response.body, "No route matches [GET] &quot;#{path}&quot;", path
    end
  end

  # ADR-0152 : un alias publié reste réservé à sa campagne ; une notion supprimée (leçon supprimée ou réécrite) ne bloque rien.
  test "a notion deleted with its lesson leaves the campaign not found, its address still reserved" do
    campaign = create_revision_campaign(essential: @essential, short_path: "r1")

    Orm::Exercise.where(essential_id: @essential.id).delete_all
    Orm::Essential.where(id: @essential.id).delete_all

    assert_nil campaign.reload.essential_id
    get "/r1"
    assert_response :not_found
    assert_raises(ActiveRecord::RecordNotUnique) { create_revision_campaign(short_path: "r1") }
  end

  # CA-06
  test "the group action link redirects temporarily to the active invitation, never cached" do
    campaign = create_revision_campaign(essential: @essential, short_path: "r1")

    get revision_campaign_group_path("r1", from: "result")

    assert_response :found
    assert_redirected_to Factories::Catalog::WHATSAPP_INVITE
    assert_includes response.headers["Cache-Control"], "no-store"

    new_invite = "https://chat.whatsapp.com/ZyXwVuTsRqPoNmLkJi9876"
    campaign.destinations.create!(url: new_invite, author: campaign.author)
    get revision_campaign_group_path("r1", from: "print")
    assert_redirected_to new_invite
  end

  test "a signed-in student opens the same guest sheet" do
    create_revision_campaign(essential: @essential, short_path: "r1")
    sign_in_as create_student

    get "/r1"

    assert_response :success
    assert_select "h1", text: "Les fractions"
  end
end
