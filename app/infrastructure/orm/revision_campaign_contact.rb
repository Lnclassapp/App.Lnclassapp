# 🔌 INFRA · Orm::RevisionCampaignContact
# Rôle : conserve le contact ivoirien donné lors d'une demande de fiche imprimable.
# ADR : 0152, 0050
module Orm
  class RevisionCampaignContact < ApplicationRecord
    self.table_name = "revision_campaign_contacts"

    belongs_to :revision_campaign, class_name: "Orm::RevisionCampaign"
  end
end
