# 🌐 DELIVERY · GrowthArrival — origine de la première visite et visit_landed
# Rôle : pose le cookie signé lnc_origin (400 jours glissants, premier contact), écrit visit_landed sur toute page publique GET html non connectée (robots exclus, 60 faits d'arrivée par adresse et par minute) et prête l'origine aux inscriptions
# ADR  : attribution-premier-contact, journal-evenements-analytics, 0049
module GrowthArrival
  extend ActiveSupport::Concern

  ORIGIN_COOKIE = :lnc_origin
  ORIGIN_TTL = 400.days # plafond de Chrome ; au-delà, le navigateur ramène à 400 jours
  VISIT_WINDOW = 30.minutes
  VISIT_LIMIT = 60 # visites écrites par adresse et par minute
  CAMPAIGN = /\A[a-z0-9_-]{1,64}\z/
  UUID = /\A\h{8}-\h{4}-\h{4}-\h{4}-\h{12}\z/
  # Robots déclarés par leur agent (aperçus de liens, moteurs, outils en ligne de commande, supervision) : ni visite, ni cookie.
  ROBOT_AGENT = %r{(?<!cu)bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp/|headless|lighthouse|monitor|uptime|curl/|wget|python-requests|httpclient}i

  included do
    before_action :establish_origin
    # Limite par adresse (une classe partage le wifi de l'école) : au-delà, la page s'affiche mais la visite n'est plus écrite.
    rate_limit to: VISIT_LIMIT, within: 1.minute, by: -> { request.remote_ip }, scope: "growth/visit_landed", name: "visit_landed",
               if: -> { @trackable_visit }, with: -> { @visit_throttled = true }
    after_action :record_visit_landed
  end

  private

  # Cookie de la requête ou, à la première visite d'une page publique, l'origine neuve ; jamais pour un robot ni un connecté.
  def establish_origin
    return unless trackable_visit?

    @origin = readable_origin || fresh_origin
    cookies.signed[ORIGIN_COOKIE] = { value: @origin, expires: ORIGIN_TTL.from_now, httponly: true, same_site: :lax,
                                      secure: Rails.env.production? }
  end

  def trackable_visit?
    @trackable_visit = request.get? && request.format.html? && !request.xhr? && !turbo_frame_request? &&
                       !prefetched_visit? && !declared_robot? && !authenticated?
  end

  def prefetched_visit?
    %w[Sec-Purpose X-Sec-Purpose Purpose].any? { request.headers[it].to_s.include?("prefetch") }
  end

  def declared_robot? = request.user_agent.to_s.match?(ROBOT_AGENT)

  # La visite compte seulement si la page s'est affichée ; elle porte sa propre source, pas celle du premier contact.
  def record_visit_landed
    return unless @trackable_visit && !@visit_throttled && response.successful? && @origin

    record_origin_event("visit_landed", dedup_key: visit_landed_key, properties: visit_landed_properties)
  end

  def visit_landed_key = "visit:#{@origin['v']}:#{Time.current.to_i / VISIT_WINDOW.to_i}"

  def visit_landed_properties
    { source: Entities::Analytics::Source.normalize(arrival_param(:utm_source, :src)),
      campaign: arrival_campaign(params[:utm_campaign]), page: "#{controller_path}##{action_name}" }
  end

  # Cookie absent, illisible ou modifié (signature invalide) : nil, l'inscription est attribuée à « direct ».
  def readable_origin
    value = cookies.signed[ORIGIN_COOKIE]
    return unless value.is_a?(Hash)

    origin = value.slice("v", "s", "c", "t")
    origin if origin["v"].to_s.match?(UUID) && Entities::Analytics::Source::ALL.include?(origin["s"]) &&
              (origin["c"].nil? || origin["c"].to_s.match?(CAMPAIGN)) && origin_date(origin["t"])
  end

  def fresh_origin
    { "v" => SecureRandom.uuid, "s" => Entities::Analytics::Source.normalize(arrival_param(:utm_source, :src)),
      "c" => arrival_campaign(params[:utm_campaign]), "t" => Time.current.to_date.iso8601 }
  end

  def arrival_param(*names) = params.values_at(*names).compact.first

  def arrival_campaign(raw) = (raw if raw.is_a?(String) && raw.match?(CAMPAIGN))

  def origin_date(raw)
    Date.iso8601(raw) if raw.is_a?(String)
  rescue Date::Error
    nil
  end

  # L'origine du navigateur pour un use case d'inscription : { source:, campaign:, visitor_id:, seen_at: } ; nil sans cookie
  # lisible (le use case l'attribue à « direct »).
  def registration_origin
    origin = @origin || readable_origin
    return unless origin

    { source: origin["s"], campaign: origin["c"], visitor_id: origin["v"], seen_at: origin_date(origin["t"]).in_time_zone("UTC") }
  end

  # Fait d'arrivée de la visite en cours (visit_landed, signup_started, invite_opened) : l'appelant s'assure que @origin existe
  # (robot, connecté : pas d'origine, rien n'est écrit). Une origine lue (readable_origin) a toujours une date valide.
  # Au-delà de la limite par adresse, aucun fait d'arrivée n'est écrit : sans cookie, chaque requête aurait sa clé neuve.
  def record_origin_event(name, dedup_key:, properties: {}, role: nil)
    return if @visit_throttled

    event = Entities::Analytics::Event.new(name:, visitor_id: @origin["v"], role:, occurred_at: Time.current, dedup_key:, properties:)
    Repositories::Analytics::EventLogRepository.new.record(event:)
  end

  def record_signup_started(role:, flow:)
    origin = @origin
    return unless origin

    record_origin_event("signup_started", dedup_key: "visitor:#{origin['v']}:#{role}:#{Time.current.to_date.iso8601}",
                                          properties: { source: origin["s"], flow: })
  end

  # Le jeton d'une invitation ne s'écrit jamais en clair dans le journal : son empreinte courte suffit à dédoublonner.
  def record_invite_opened(kind:, token:)
    origin = @origin
    return unless origin

    record_origin_event("invite_opened", dedup_key: "invite:#{origin['v']}:#{Digest::SHA256.hexdigest(token.to_s)[0, 12]}",
                                         properties: { kind: })
  end
end
