# 🔌 INFRA · Orm::Identity::KnownDevice
# Rôle : table known_devices, un navigateur retenu par le haché de son jeton (jamais le jeton)
# ADR  : XXXX appareil reconnu (§4.1)
module Orm
  module Identity
    class KnownDevice < ApplicationRecord
      self.table_name = "known_devices"

      has_many :accounts, class_name: "Orm::Identity::KnownDeviceAccount", foreign_key: :known_device_id,
                          inverse_of: :known_device, dependent: :delete_all
    end
  end
end
