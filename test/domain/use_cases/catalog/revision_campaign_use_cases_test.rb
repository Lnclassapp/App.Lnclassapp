require "test_helper"

# Chantier mp-fiches-invitees (ADR-0152) : renommer une campagne vers son adresse actuelle ne réécrit rien. Les refus
# (hors équipe, état inconnu, adresse mal formée) sont dans revision_campaign_rejections_test.
module UseCases
  module Catalog
    class RevisionCampaignUseCasesTest < ActiveSupport::TestCase
      class Campaigns
        def initialize(campaign) = @campaign = campaign
        def find(public_id:) = (@campaign if public_id == @campaign.public_id)
        def update_short_path(**) = raise(Minitest::Assertion, "aucune écriture attendue")
      end

      test "renaming a draft to its own address succeeds without writing" do
        draft = Entities::Catalog::RevisionCampaign.new(id: 1, public_id: "campaign", short_path: "r1", status: "draft", published_at: nil,
                                                        essential_id: 2, notion_name: nil, course_name: nil, level_name: nil,
                                                        available: true, destination_id: nil, destination_url: nil)
        team = Entities::Identity::Actor.new(user_id: 7, role: :team, team_role: "content")
        update = UpdateRevisionCampaignPath.new(campaigns: Campaigns.new(draft), policy: Policies::Catalog::ManageContentPolicy.new)

        result = update.call(actor: team, public_id: "campaign", short_path: " R1 ")

        assert result.success?
        assert_same draft, result.value
      end
    end
  end
end
