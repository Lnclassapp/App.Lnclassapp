class CreateKnownDevices < ActiveRecord::Migration[8.1]
  # ADR-XXXX (appareil reconnu) : un navigateur, retenu par le haché de son jeton, et jusqu'à 3 comptes rattachés.
  def change
    create_table :known_devices do |t|
      t.string :token_digest, limit: 64, null: false
      t.datetime :created_at, null: false
      t.index :token_digest, unique: true
    end

    create_table :known_device_accounts do |t|
      t.references :known_device, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :public_id, limit: 14, null: false
      t.datetime :last_used_at, null: false
      t.datetime :created_at, null: false
      t.index :public_id, unique: true
      t.index %i[known_device_id user_id], unique: true
      t.index :last_used_at
    end
  end
end
