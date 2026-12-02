# 🌐 UI · Teams::AarrrHelper — mise en forme des chiffres du tableau de bord AARRR (UDR tableau de bord AARRR)
# Rôle : nombres, pourcentages, variations, teintes de cohorte et cartes des cinq tuiles ; aucune couleur littérale, aucun style
# ADR  : XXXX (journal d'événements) · UDR : XXXX (tableau de bord AARRR)
module Teams
  module AarrrHelper
    NBSP = " ".freeze
    MINUS = "−".freeze
    TILES = %i[acquisition activation retention referral revenue].freeze
    TILE_ANCHORS = { acquisition: "#funnel", activation: "#funnel", retention: "#cohorts", referral: "#schools", revenue: "#schools" }.freeze
    # Chaînes littérales : Tailwind ne compile que les classes qu'il lit dans les sources. Quatre teintes de marque, pas de dégradé.
    COHORT_TINTS = [ [ 20, "bg-brand/5" ], [ 40, "bg-brand/15" ], [ 60, "bg-brand/30" ], [ 101, "bg-brand/50" ] ].freeze
    EMPTY_CELL = "bg-mist".freeze

    def aarrr_number(value) = number_with_delimiter(value.to_i, delimiter: NBSP)

    # 34,6 → « 35 % » (entier, espace insécable avant le signe).
    def aarrr_percent(value) = "#{value.round}#{NBSP}%"

    def aarrr_k(value) = number_with_precision(value, precision: 2, separator: ",")

    # Variation contre la période précédente : « +12 % », « −3 % », « — » sans base de comparaison.
    def aarrr_delta(value, previous)
      return t("analytics.shared.not_measured") if value.nil? || previous.nil? || previous.zero?

      change = ((value - previous) * 100.0 / previous).round
      "#{change.positive? ? '+' : (change.negative? ? MINUS : '')}#{change.abs}#{NBSP}%"
    end

    # Les filtres de l'adresse, repris par les cadres paresseux et leurs liens (textes seulement).
    def aarrr_filter_params
      request.query_parameters.slice("period", "population", "school", "classroom").select { |_, value| value.is_a?(String) }
    end

    def aarrr_stamp(time) = time.in_time_zone.strftime("%d/%m/%Y %H:%M")

    # Part de la ligne précédente, en pourcentage entier ; rien sans ligne précédente mesurée.
    def aarrr_funnel_share(count, previous)
      return if count.nil? || previous.nil? || previous.zero?

      aarrr_percent(count * 100.0 / previous)
    end

    # Valeur de <meter min=0 max=100> : la marche rapportée à la plus haute marche mesurée.
    def aarrr_funnel_meter(count, top)
      return 0 if count.nil? || top.nil? || top.zero?

      (count * 100.0 / top).clamp(0, 100).round
    end

    def aarrr_cohort_tint(rate) = COHORT_TINTS.find { |limit, _| rate < limit }.last

    def aarrr_cohort_label(date, grain)
      day = l(date, format: "%-d %b")
      grain == "week" ? t("analytics.dashboard.cohorts.week_of", date: day) : day
    end

    def aarrr_step_label(grain, step) = t("analytics.dashboard.cohorts.step_#{grain == 'week' ? 'week' : 'day'}", n: step)

    # Les cinq cartes de tuile : { key:, label:, figure:, delta:, detail:, sentence:, since:, anchor: }, figure nil si non mesuré.
    def aarrr_tile_cards(tiles, population)
      TILES.map do |key|
        tile = tiles.fetch(key)
        card = send(:"aarrr_#{key}_card", tile, population)
        { key:, label: t("analytics.dashboard.tiles.#{key}.label"), anchor: TILE_ANCHORS.fetch(key), since: tile[:since],
          delta: aarrr_delta(tile[:value], tile[:previous]), detail: nil }.merge(card)
      end
    end

    private

    def aarrr_acquisition_card(tile, _population)
      sources = Array(tile[:sources]).map { "#{t("analytics.shared.sources.#{it[:source]}", default: t('analytics.shared.sources.unknown'))} #{aarrr_number(it[:count])}" }
      { figure: tile[:value] && aarrr_number(tile[:value]), detail: sources.join(" · ").presence,
        sentence: t("analytics.dashboard.tiles.acquisition.sentence") }
    end

    def aarrr_activation_card(tile, population)
      detail = tile[:total] && t("analytics.dashboard.tiles.activation.of", activated: aarrr_number(tile[:activated]), total: aarrr_number(tile[:total]))
      { figure: tile[:value] && aarrr_percent(tile[:value]), detail:,
        sentence: t("analytics.dashboard.tiles.activation.sentence_#{population}") }
    end

    def aarrr_retention_card(tile, _population)
      detail = tile[:size] && t("analytics.dashboard.tiles.retention.of", active: aarrr_number(tile[:active]), total: aarrr_number(tile[:size]),
                                                                           date: l(tile[:cohort], format: "%-d %b"))
      { figure: tile[:value] && aarrr_percent(tile[:value]), detail:, sentence: t("analytics.dashboard.tiles.retention.sentence") }
    end

    def aarrr_referral_card(tile, _population)
      { figure: tile[:value] && aarrr_k(tile[:value]), sentence: t("analytics.dashboard.tiles.referral.sentence") }
    end

    def aarrr_revenue_card(tile, _population)
      detail = tile[:card_share] && t("analytics.dashboard.tiles.revenue.share", percent: aarrr_percent(tile[:card_share]))
      { figure: tile[:value] && "#{aarrr_number(tile[:value])}#{NBSP}FCFA", detail:, sentence: t("analytics.dashboard.tiles.revenue.sentence") }
    end
  end
end
