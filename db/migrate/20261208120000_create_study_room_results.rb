class CreateStudyRoomResults < ActiveRecord::Migration[8.1]
  def change
    # Le corrigé manuel d'une séance : publié une seule fois, par l'organisateur ou un correcteur (compte ou invitation).
    create_table :study_room_answer_keys do |t|
      t.references :study_room_session, null: false, foreign_key: { on_delete: :restrict }, index: { unique: true }
      t.jsonb :entries, null: false, default: {}
      t.references :published_by, foreign_key: { to_table: :users, on_delete: :restrict }
      t.references :published_by_invitation, foreign_key: { to_table: :private_study_room_invitations, on_delete: :restrict }
      t.datetime :published_at, null: false
      t.timestamps
      t.check_constraint "(published_by_id IS NOT NULL) <> (published_by_invitation_id IS NOT NULL)", name: "study_answer_keys_one_author"
    end

    # La note et l'appréciation d'un élève : lues par lui et par les correcteurs, jamais par les autres élèves.
    create_table :study_room_grades do |t|
      t.references :study_room_session, null: false, foreign_key: { on_delete: :restrict }, index: false
      t.references :student, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.decimal :mark, precision: 4, scale: 2
      t.text :comment
      t.references :graded_by, foreign_key: { to_table: :users, on_delete: :restrict }
      t.references :graded_by_invitation, foreign_key: { to_table: :private_study_room_invitations, on_delete: :restrict }
      t.timestamps
      t.index %i[study_room_session_id student_id], unique: true, name: "study_grades_session_student"
      t.check_constraint "mark IS NOT NULL OR comment IS NOT NULL", name: "study_grades_content"
      t.check_constraint "mark IS NULL OR (mark >= 0 AND mark <= 20)", name: "study_grades_mark_range"
      t.check_constraint "(graded_by_id IS NOT NULL) <> (graded_by_invitation_id IS NOT NULL)", name: "study_grades_one_author"
    end
  end
end
