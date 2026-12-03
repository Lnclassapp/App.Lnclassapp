require "test_helper"

class Repositories::Catalog::RevisionCampaignRepositoryTest < ActiveSupport::TestCase
  test "an unrelated database uniqueness failure is preserved" do
    notion = create_essential
    author = create_team_member
    repository = Repositories::Catalog::RevisionCampaignRepository.new
    error = ActiveRecord::RecordNotUnique.new("unrelated_unique_index")

    stub_method(Orm::RevisionCampaign, :create!, ->(**) { raise error }) do
      actual = assert_raises(ActiveRecord::RecordNotUnique) do
        repository.create(essential_id: notion.id, short_path: "r1", invite: Factories::Catalog::WHATSAPP_INVITE,
                          author_id: author.id, at: Time.current)
      end
      assert_same error, actual
    end
  end

  test "a campaign with no group maps without a destination" do
    campaign = Orm::RevisionCampaign.create!(essential: create_essential, short_path: "r1", status: "draft", author: create_team_member)
    found = Repositories::Catalog::RevisionCampaignRepository.new.find(public_id: campaign.public_id)

    assert_nil found.destination_id
    assert_nil found.destination_url
  end

  test "a campaign becomes unavailable if its lesson disappears between reads" do
    campaign = create_revision_campaign
    repository = Repositories::Catalog::RevisionCampaignRepository.new

    stub_any_instance(Orm::Essential, :course, -> { nil }) do
      found = repository.find(public_id: campaign.public_id)

      assert_equal false, found.available
    end
  end

  test "publishing after a rename was prepared protects the published address" do
    campaign = create_revision_campaign(short_path: "r1", status: "draft")
    repository = Repositories::Catalog::RevisionCampaignRepository.new
    draft = repository.find(public_id: campaign.public_id)
    assert_predicate draft, :path_editable?

    repository.change_status(id: draft.id, status: "active", published_at: Time.current)
    result = repository.update_short_path(id: draft.id, short_path: "revision-fractions")

    assert_equal :conflict, result.code
    assert_equal({ short_path: [ :published ] }, result.errors)
    assert_equal "r1", campaign.reload.short_path
  end
end
