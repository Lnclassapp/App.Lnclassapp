require "test_helper"

# Chantier mp-fiches-invitees (ADR-0152) : les refus des use cases des campagnes, que les écrans de l'équipe n'atteignent pas
# (la console refuse déjà un compte hors équipe) : acteur hors équipe, campagne inconnue, état inconnu, adresse inchangée.
module UseCases
  module Catalog
    class RevisionCampaignUseCasesTest < ActiveSupport::TestCase
      Clock = Data.define(:now)
      NOW = Time.utc(2026, 12, 3, 12)
      UNKNOWN = "inconnue000000".freeze

      setup do
        @campaigns = Repositories::Catalog::RevisionCampaignRepository.new
        @policy = Policies::Catalog::ManageContentPolicy.new
        @clock = Clock.new(NOW)
        member = create_team_member(second_factor: false)
        @team = Entities::Identity::Actor.new(user_id: member.id, role: :team, team_role: "admin", school_id: nil, staff_position: nil)
        @student = Entities::Identity::Actor.new(user_id: create_student.id, role: :student, team_role: nil, school_id: nil, staff_position: nil)
        @campaign = create_revision_campaign(short_path: "r1", status: "draft", author: member)
      end

      test "a student is refused on every team use case, before any read" do
        dto = Dtos::Catalog::RevisionCampaignInput.new(notion: "x", whatsapp_url: Factories::Catalog::WHATSAPP_INVITE)
        results = [
          CreateRevisionCampaign.new(campaigns: @campaigns, policy: @policy, clock: @clock).call(actor: @student, dto:),
          UpdateRevisionCampaignPath.new(campaigns: @campaigns, policy: @policy).call(actor: @student, public_id: @campaign.public_id, short_path: "r2"),
          ChangeRevisionCampaignStatus.new(campaigns: @campaigns, policy: @policy, clock: @clock)
                                      .call(actor: @student, public_id: @campaign.public_id, status: "active"),
          ReplaceRevisionCampaignDestination.new(campaigns: @campaigns, policy: @policy, clock: @clock)
                                            .call(actor: @student, public_id: @campaign.public_id, whatsapp_url: Factories::Catalog::WHATSAPP_INVITE)
        ]

        assert_equal [ :forbidden ] * 4, results.map(&:code)
        assert_equal "draft", @campaign.reload.status
      end

      test "an unknown campaign is not found by the team" do
        results = [
          UpdateRevisionCampaignPath.new(campaigns: @campaigns, policy: @policy).call(actor: @team, public_id: UNKNOWN, short_path: "r2"),
          ChangeRevisionCampaignStatus.new(campaigns: @campaigns, policy: @policy, clock: @clock).call(actor: @team, public_id: UNKNOWN, status: "closed"),
          ReplaceRevisionCampaignDestination.new(campaigns: @campaigns, policy: @policy, clock: @clock)
                                            .call(actor: @team, public_id: UNKNOWN, whatsapp_url: Factories::Catalog::WHATSAPP_INVITE)
        ]

        assert_equal [ :not_found ] * 3, results.map(&:code)
      end

      test "an unknown status is a programming error" do
        assert_raises(ArgumentError) do
          ChangeRevisionCampaignStatus.new(campaigns: @campaigns, policy: @policy, clock: @clock).call(actor: @team, public_id: @campaign.public_id, status: "draft")
        end
      end

      test "renaming a draft to its own address changes nothing" do
        result = UpdateRevisionCampaignPath.new(campaigns: @campaigns, policy: @policy).call(actor: @team, public_id: @campaign.public_id, short_path: " R1 ")

        assert result.success?
        assert_equal "r1", result.value.short_path
      end

      test "a guest address that is malformed, unknown or not open is not found" do
        resolve = ResolveRevisionCampaign.new(campaigns: @campaigns)

        assert_equal [ :not_found ] * 3, [ "pas une adresse !", "r404", "r1" ].map { resolve.call(short_path: it).code }
      end
    end
  end
end
