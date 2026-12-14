# Chantier utilisateurs-et-entretiens, Lot 0 (ADR « temps passé et suivi des entretiens ») : le suivi d'entretien d'un utilisateur, écrit par l'équipe.
# Effacé avec le compte ; l'auteur du suivi passe à NULL si son compte disparaît.
class CreateAnalyticsUserInterviews < ActiveRecord::Migration[8.1]
  def change
    create_table :analytics_user_interviews do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }, index: { unique: true }
      t.datetime :contacted_at
      t.datetime :interviewed_at
      t.text :notes
      t.references :updated_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.timestamps
      t.check_constraint "notes IS NULL OR char_length(notes) <= 2000", name: "analytics_user_interviews_notes_length"
    end
  end
end
