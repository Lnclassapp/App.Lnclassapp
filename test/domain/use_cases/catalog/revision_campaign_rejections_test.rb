require "test_helper"

class UseCases::Catalog::RevisionCampaignRejectionsTest < ActiveSupport::TestCase
  setup do
    @policy = Policies::Catalog::ManageContentPolicy.new
    @team = Entities::Identity::Actor.new(user_id: 7, role: :team, team_role: "content")
    @student = Entities::Identity::Actor.new(user_id: 5, role: :student)
    @campaigns = Object.new
    def @campaigns.find(public_id:) = nil
    def @campaigns.find_by_short_path(short_path:)
      Entities::Catalog::RevisionCampaign.new(id: 1, public_id: "campaign", short_path:, status: "active", published_at: nil,
                                              essential_id: 2, notion_name: nil, course_name: nil, level_name: nil, available: true,
                                              destination_id: nil, destination_url: nil)
    end
  end

  test "campaign mutations reject an actor outside the team before reading or writing content" do
    commands = [
      [ UseCases::Catalog::CreateRevisionCampaign.new(campaigns: nil, policy: @policy, clock: Time.zone), { dto: nil } ],
      [ UseCases::Catalog::ChangeRevisionCampaignStatus.new(campaigns: nil, policy: @policy, clock: Time.zone), { public_id: "missing", status: "active" } ],
      [ UseCases::Catalog::ReplaceRevisionCampaignDestination.new(campaigns: nil, policy: @policy, clock: Time.zone), { public_id: "missing", whatsapp_url: "" } ],
      [ UseCases::Catalog::UpdateRevisionCampaignPath.new(campaigns: nil, policy: @policy), { public_id: "missing", short_path: "r2" } ]
    ]

    [ @student, nil ].each do |actor|
      commands.each { |command, args| assert_equal :forbidden, command.call(actor:, **args).code }
    end
  end

  test "a status outside the campaign transitions is rejected" do
    status = UseCases::Catalog::ChangeRevisionCampaignStatus.new(campaigns: @campaigns, policy: @policy, clock: Time.zone)

    error = assert_raises(ArgumentError) { status.call(actor: @team, public_id: "missing", status: "archived") }
    assert_match(/état inconnu/, error.message)
  end

  test "a malformed address and an active campaign without a destination are both not found" do
    malformed = UseCases::Catalog::ResolveRevisionCampaign.new(campaigns: nil)
    without_destination = UseCases::Catalog::ResolveRevisionCampaign.new(campaigns: @campaigns)

    assert_equal :not_found, malformed.call(short_path: "bad path").code
    assert_equal :not_found, without_destination.call(short_path: "r2").code
  end
end
