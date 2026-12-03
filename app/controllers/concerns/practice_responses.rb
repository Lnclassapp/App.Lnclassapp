# 🌐 DELIVERY · PracticeResponses
# Rôle : normalise les champs des entraînements des parcours connecté et invité.
# ADR  : 0119, 0152
module PracticeResponses
  # Au plus 6 questions de 6 cases, 10 propositions chacune : au-delà, la forme est forgée et ne compte pas.
  MAX_QUESTIONS = 6
  MAX_ITEMS = 10

  private

  # La saisie telle que la fiche la poste, ramenée à des chaînes bornées : { "0" => { "blanks" => {…}, "ids" => […], "order" => […], "text" => "…" } }.
  def responses
    @responses ||= begin
      raw = params[:answers].respond_to?(:to_unsafe_h) ? params[:answers].to_unsafe_h : {}
      raw.first(MAX_QUESTIONS).to_h { |key, value| [ key.to_s, answer_input(value) ] }
    end
  end

  def answer_input(value)
    return {} unless value.is_a?(Hash)

    { "blanks" => (value["blanks"].is_a?(Hash) ? value["blanks"].first(MAX_QUESTIONS).to_h { |k, v| [ k.to_s, v.to_s ] } : {}),
      "ids" => list(value["ids"]), "order" => list(value["order"]), "text" => value["text"].to_s }
  end

  def list(value) = value.is_a?(Array) ? value.first(MAX_ITEMS).map(&:to_s) : []
end
