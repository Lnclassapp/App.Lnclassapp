class CreatePrivateStudyRooms < ActiveRecord::Migration[8.1]
  def change
    create_table :private_study_rooms do |t|
      t.string :public_id, null: false, limit: 14
      t.string :name, null: false, limit: 80
      t.references :owner, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.timestamps
      t.index :public_id, unique: true
    end

    create_table :private_study_room_memberships do |t|
      t.references :private_study_room, null: false, foreign_key: { on_delete: :restrict }, index: false
      t.references :student, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.boolean :admin, null: false, default: false
      t.datetime :revoked_at
      t.timestamps
      t.index %i[private_study_room_id student_id], unique: true, name: "index_study_room_memberships_on_room_and_student"
    end

    create_table :private_study_room_invitations do |t|
      t.references :private_study_room, null: false, foreign_key: { on_delete: :restrict }
      t.string :public_id, null: false, limit: 14
      t.string :code_digest, null: false, limit: 64
      t.string :role, null: false, limit: 7
      t.string :guest_name, limit: 80
      t.datetime :expires_at, null: false
      t.datetime :activated_at
      t.datetime :revoked_at
      t.timestamps
      t.index :public_id, unique: true
      t.index :code_digest, unique: true
      t.check_constraint "role IN ('student', 'teacher')", name: "study_room_invitation_role"
      t.check_constraint "(role = 'teacher') = (guest_name IS NOT NULL)", name: "study_room_invitation_guest_name"
    end
  end
end
