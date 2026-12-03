# 🔌 INFRA · Orm::Identity::KnownDeviceAccount
# Rôle : table known_device_accounts, un compte rattaché à un appareil sous un public_id opaque, avec sa dernière utilisation
# ADR  : XXXX appareil reconnu (§4.2)
module Orm
  module Identity
    class KnownDeviceAccount < ApplicationRecord
      include Orm::HasPublicId

      self.table_name = "known_device_accounts"

      belongs_to :known_device, class_name: "Orm::Identity::KnownDevice", inverse_of: :accounts
      belongs_to :user, class_name: "Orm::User"
    end
  end
end
