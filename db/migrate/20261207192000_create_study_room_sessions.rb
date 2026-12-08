class CreateStudyRoomSessions < ActiveRecord::Migration[8.1]
  def change
    create_table :study_room_sessions do |t|
      t.string :public_id, null: false, limit: 14
      t.references :classroom, foreign_key: { on_delete: :restrict }
      t.references :private_study_room, foreign_key: { on_delete: :restrict }
      t.references :organizer, foreign_key: { to_table: :users, on_delete: :restrict }
      t.references :organizer_invitation, foreign_key: { to_table: :private_study_room_invitations, on_delete: :restrict }
      t.references :course, foreign_key: { on_delete: :restrict }
      t.string :sheet_key, limit: 150
      t.string :exercise_public_ids, array: true, null: false, default: []
      t.jsonb :custom_questions, null: false, default: []
      t.string :title, null: false, limit: 120
      t.text :instructions, null: false, default: ""
      t.datetime :starts_at, null: false
      t.datetime :ends_at, null: false
      t.timestamps
      t.index :public_id, unique: true
      t.check_constraint "num_nonnulls(classroom_id, private_study_room_id) = 1", name: "study_session_room"
      t.check_constraint "num_nonnulls(organizer_id, organizer_invitation_id) = 1", name: "study_session_organizer"
      t.check_constraint "starts_at < ends_at", name: "study_session_times"
      t.check_constraint "(course_id IS NULL AND sheet_key IS NULL AND cardinality(exercise_public_ids) = 0 AND jsonb_array_length(custom_questions) > 0) OR (course_id IS NOT NULL AND sheet_key IS NOT NULL AND cardinality(exercise_public_ids) > 0 AND jsonb_array_length(custom_questions) = 0)", name: "study_session_source"
    end

    create_table :study_room_participations do |t|
      t.references :study_room_session, null: false, foreign_key: { on_delete: :restrict }, index: false
      t.references :student, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.datetime :removed_at
      t.references :removed_by, foreign_key: { to_table: :users, on_delete: :restrict }
      t.timestamps
      t.index %i[study_room_session_id student_id], unique: true, name: "study_participations_session_student"
    end
  end
end
