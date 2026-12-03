# 🌐 DELIVERY · RevisionJourney
# Rôle : corrèle une visite et ses tentatives anonymes avec le cookie d'origine existant.
# ADR : 0152, 0151
module RevisionJourney
  private

  def attach_revision_journey
    return unless @origin && @trackable_visit && !@visit_throttled && !prefetched_revision?

    @revision_journey = remember_revision_journey
    @revision_attempt = revision_attempt_token(@revision_journey)
  end

  def remember_revision_journey
    previous = stored_revision_journey
    source = arrival_param(:utm_source, :src)
    campaign = arrival_campaign(params[:utm_campaign])
    publication = arrival_campaign(params[:utm_content])
    window = revision_window
    if previous && previous["window"] == window && [ source, campaign, publication ].all?(&:nil?)
      return previous
    end

    properties = {
      "campaign_id" => @campaign.public_id, "notion_id" => @campaign.essential_id, "source" => Entities::Analytics::Source.normalize(source),
      "campaign" => campaign, "publication" => publication
    }.compact
    key = [ @origin.fetch("v"), window, *properties.values_at("campaign_id", "source", "campaign", "publication") ]
    journey = properties.merge("journey_id" => Digest::SHA256.hexdigest(key.to_json).first(32), "window" => window,
                               "visitor_id" => @origin.fetch("v"))
    journeys = (session[:revision_journeys] || {}).except(@campaign.public_id)
    journeys[@campaign.public_id] = journey
    session[:revision_journeys] = journeys.to_a.last(5).to_h
    journey
  end

  def revision_window = Time.current.to_i / GrowthArrival::VISIT_WINDOW.to_i

  def stored_revision_journey
    journey = session[:revision_journeys]&.dig(@campaign.public_id)
    return unless journey && journey["visitor_id"] == (@origin || readable_origin)&.fetch("v")

    journey if journey["window"] >= revision_window - 1
  end

  def revision_attempt_token(journey)
    revision_verifier.generate(journey.merge("attempt_id" => SecureRandom.uuid), expires_in: 1.hour, purpose: :revision_attempt)
  end

  def read_revision_attempt = read_revision_token(:revision_attempt)

  def revision_contact_token(journey)
    revision_verifier.generate(journey.except("attempt_id"), expires_in: 30.minutes, purpose: :revision_contact)
  end

  def read_revision_token(purpose)
    token = params[purpose]
    return unless token.is_a?(String) && token.bytesize <= 2_048

    result = revision_verifier.verified(token, purpose:)
    visitor = readable_origin&.fetch("v")
    result if visitor && result&.fetch("visitor_id") == visitor && result["campaign_id"] == @campaign.public_id
  end

  def revision_verifier = Rails.application.message_verifier(:revision_attempt)

  def prefetched_revision? = prefetched_visit? || declared_robot?

  # Les appelants ne mesurent qu'un parcours connu.
  def record_revision_event(name, journey:, key:, **extra)
    event = Entities::Analytics::Event.new(name:, visitor_id: journey.fetch("visitor_id"), occurred_at: Time.current, dedup_key: key,
                                           properties: revision_event_properties(journey).merge(extra))
    Repositories::Analytics::EventLogRepository.new.record(event:)
  end

  def revision_event_properties(journey)
    journey.except("visitor_id", "window")
  end
end
