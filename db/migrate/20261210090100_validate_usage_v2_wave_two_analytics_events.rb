# ADR-XXXX-evenements-d-usage-v2 : valide la liste de noms élargie (vague 2) sans verrouiller les écritures du journal.
class ValidateUsageV2WaveTwoAnalyticsEvents < ActiveRecord::Migration[8.1]
  def up
    validate_check_constraint :analytics_events, name: "analytics_events_name_values"
  end

  def down
    # L'ancienne contrainte est remise par la migration précédente.
  end
end
