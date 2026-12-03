# 🌐 DELIVERY · GrowthArrival
# Rôle : note l'arrivée d'une visite (source, page d'atterrissage) pour la croissance
# ADR  : 0063
module GrowthArrival
  extend ActiveSupport::Concern

  LANDINGS = %w[homepage#index identity/student_entries#new classroom/joins#new
                classroom/school_signup_links#show classroom/student_registrations#new].freeze
  WINDOW = 30.minutes

  included do
    before_action :capture_growth_arrival
  end

  private

  def capture_growth_arrival
    return unless request.get? && request.format.html? && LANDINGS.include?("#{controller_path}##{action_name}")
    return if authenticated? || turbo_frame_request? || request.headers["Sec-Purpose"].to_s.include?("prefetch")
    return if active_growth_visit_id

    Rails.error.handle(ActiveRecord::ActiveRecordError) do
      visit = Orm::GrowthVisit.record(source: params[:utm_source], campaign: params[:utm_campaign])
      session[:growth_visit] = [ visit.id, visit.created_at.to_i ]
    end
  end

  def active_growth_visit_id
    id, timestamp = session[:growth_visit]
    id if timestamp && timestamp > WINDOW.ago.to_i
  end

  def attribute_growth_registration(student_id)
    id = active_growth_visit_id
    return unless id

    Rails.error.handle(ActiveRecord::ActiveRecordError) do
      Orm::GrowthVisit.where(id:, student_id: nil).update_all(student_id:)
    end
  end
end
