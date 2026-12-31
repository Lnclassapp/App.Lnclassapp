# rappels-enseignants-eleves, Lot B : le rappel de l'enseignant (10 h, 14 h, 19 h) devient un motif de notification.
# Élargit seulement trois contraintes : l'image précédente écrit toujours des motifs acceptés.
class AddTeacherAssignmentPushMotive < ActiveRecord::Migration[8.1]
  SETTINGS = %w[quiz_prep assignment_due assignment_new announcement unfinished result inactive].freeze
  DELIVERIES = %w[inactive assignment_due assignment_new quiz_prep announcement result unfinished].freeze
  TABLES = { push_deliveries: DELIVERIES, push_motive_settings: SETTINGS, push_motive_setting_changes: SETTINGS }.freeze
  ADDED = "teacher_assignment".freeze

  def up = TABLES.each { |table, motives| swap(table, motives, motives + [ ADDED ]) }

  # Les lignes du nouveau motif partent : l'ancienne contrainte les refuserait.
  def down
    TABLES.each do |table, motives|
      execute "DELETE FROM #{table} WHERE motive = '#{ADDED}'"
      swap(table, motives + [ ADDED ], motives)
    end
  end

  private

  def swap(table, from, to)
    name = "#{table}_motive_check"
    remove_check_constraint table, check(from), name: name
    add_check_constraint table, check(to), name: name
  end

  def check(motives) = "motive IN (#{motives.map { |motive| "'#{motive}'" }.join(',')})"
end
