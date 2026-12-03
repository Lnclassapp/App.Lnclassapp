# Fabrique des événements du journal analytics pour les tests des requêtes AARRR : insertion directe, sans use case.
module AnalyticsEventsFactory
  ActiveSupport::TestCase.include(self)

  # `at` : Time (UTC) ou Date (midi UTC). Un seul INSERT ; la clé d'unicité est celle de la base.
  def log_event(name, at:, user_id: nil, role: "student", school_id: nil, classroom_id: nil, properties: {}, dedup_key: nil)
    at = at.to_time(:utc) + 12.hours if at.is_a?(Date)
    Orm::AnalyticsEvent.insert_all!([ { name:, user_id:, role:, school_id:, classroom_id:, occurred_at: at, occurred_on: at.utc.to_date,
                                        properties:, dedup_key: } ])
  end

  def log_signup(user_id, at:, role: "student", **context)
    log_event("signup_completed", at:, user_id:, role:, dedup_key: "user:#{user_id}", **context)
  end

  def log_active_day(user_id, on:, role: "student", **context)
    log_event("active_day", at: on, user_id:, role:, dedup_key: "active:#{user_id}:#{on.iso8601}", **context)
  end

  # Remplit analytics_daily_counts comme le job nocturne, pour les jours jusqu'à `through`.
  def roll_up_through(through)
    first = Orm::AnalyticsEvent.minimum(:occurred_on)
    (first..through).each { |day| Queries::Analytics::RollupDailyCounts.new.call(day:) } if first
  end
end
