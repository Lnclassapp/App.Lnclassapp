require "test_helper"

class Repositories::Catalog::RevisionCampaignRepositoryTest < ActiveSupport::TestCase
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
