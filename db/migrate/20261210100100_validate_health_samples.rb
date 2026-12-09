# ADR-0155 §4.1 : valide les contraintes de `health_samples` posées sans validation par la migration précédente.
class ValidateHealthSamples < ActiveRecord::Migration[8.1]
  def up
    validate_check_constraint :health_samples, name: "health_samples_kind_values"
    validate_check_constraint :health_samples, name: "health_samples_key_is_not_a_url"
  end

  def down
    # Les contraintes restent posées : les défaire est le travail de la migration précédente.
  end
end
