class CreateStudyRoomPosts < ActiveRecord::Migration[8.1]
  def change
    create_table :study_room_posts do |t|
      t.string :public_id, null: false, limit: 14
      t.references :classroom, foreign_key: { on_delete: :restrict }
      t.references :private_study_room, foreign_key: { on_delete: :restrict }
      t.references :author, foreign_key: { to_table: :users, on_delete: :restrict }
      t.references :author_invitation, foreign_key: { to_table: :private_study_room_invitations, on_delete: :restrict }
      t.references :reply_to, foreign_key: { to_table: :study_room_posts, on_delete: :restrict }
      t.references :study_room_session, foreign_key: { on_delete: :restrict }
      t.references :hidden_by, foreign_key: { to_table: :users, on_delete: :restrict }
      t.datetime :hidden_at
      t.string :kind, null: false, limit: 12
      t.text :body, null: false
      t.timestamps
      t.index :public_id, unique: true
      t.check_constraint "num_nonnulls(classroom_id, private_study_room_id) = 1", name: "study_post_room"
      t.check_constraint "num_nonnulls(author_id, author_invitation_id) = 1", name: "study_post_author"
      t.check_constraint "kind IN ('message', 'announcement')", name: "study_post_kind"
      t.check_constraint "num_nonnulls(reply_to_id, study_room_session_id) <= 1", name: "study_post_reply_target"
    end

    create_table :study_room_reports do |t|
      t.references :study_room_post, null: false, foreign_key: { on_delete: :restrict }, index: false
      t.references :reporter, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.references :resolved_by, foreign_key: { to_table: :users, on_delete: :restrict }
      t.datetime :resolved_at
      t.timestamps
      t.index %i[study_room_post_id reporter_id], unique: true, name: "study_reports_post_reporter"
    end

    create_table :study_room_mutes do |t|
      t.references :classroom, null: false, foreign_key: { on_delete: :restrict }, index: false
      t.references :student, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.references :teacher, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.datetime :expires_at, null: false
      t.timestamps
      t.index %i[classroom_id student_id], unique: true
    end
  end
end
