# 🔌 INFRA · Orm::RevisionCampaign
# Rôle : table revision_campaigns, une notion publiée en invité par une adresse courte unique ; ses groupes WhatsApp successifs
# ADR  : 0152
module Orm
  class RevisionCampaign < ApplicationRecord
    include HasPublicId

    self.table_name = "revision_campaigns"

    belongs_to :essential, class_name: "Orm::Essential", optional: true
    belongs_to :author, class_name: "Orm::User"
    has_many :destinations, -> { order(:id) }, class_name: "Orm::RevisionCampaignDestination", inverse_of: :revision_campaign,
                                               dependent: :restrict_with_error
  end
end
