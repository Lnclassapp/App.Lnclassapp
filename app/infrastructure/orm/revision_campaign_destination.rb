# 🔌 INFRA · Orm::RevisionCampaignDestination
# Rôle : table revision_campaign_destinations, un groupe WhatsApp d'une campagne ; en ajout seul, le dernier est le groupe actif
# ADR  : 0152
module Orm
  class RevisionCampaignDestination < ApplicationRecord
    include HasPublicId

    self.table_name = "revision_campaign_destinations"

    belongs_to :revision_campaign, class_name: "Orm::RevisionCampaign", inverse_of: :destinations
    belongs_to :author, class_name: "Orm::User"
  end
end
