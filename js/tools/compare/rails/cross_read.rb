# Relit par les modèles de Rails les lignes que Node vient d'écrire (cross-read.ts). Joué par `bin/rails runner` sur la même copie.
# Une question par ligne, en JSON : { "tables": { "users": ["12"] }, "instants": [millisecondes que Node a envoyées],
# "expected": [{ "table", "id", "column", "value" }] } ; une réponse par ligne : { "read": { "users": 1 }, "problems": [...] }.
class CrossRead
  # CURRENT_TIMESTAMP rend l'heure réelle : seule heure que Node n'envoie pas, elle n'est vérifiée qu'à 20 minutes près.
  REAL_NOW_TOLERANCE = 1200 * 1_000_000

  def initialize
    Rails.application.eager_load!
    folder = File.join(ENV.fetch("REF"), "#{ActiveRecord::Base.connection.current_database}.files", "storage")
    ActiveSupport::IsolatedExecutionState[:reference_files] = folder
    # Le texte riche chiffré partage la table du texte riche ; l'app ne s'en sert pas.
    models = ActiveRecord::Base.descendants.reject { it.abstract_class? || it == ActionText::EncryptedRichText }
    @models = models.group_by(&:table_name)
    @json_kinds = {}
  end

  # Les colonnes dont une relecture juste prouve le plus : chiffrées, ou en JSON.
  def sensitive
    @models.values.flatten.select(&:table_exists?).flat_map do |model|
      names = model.columns.select { %i[json jsonb].include?(it.type) }.map(&:name) + model.encrypted_attributes.to_a.map(&:to_s)
      names.map { "#{model.table_name}.#{it}" }
    end.uniq.sort
  end

  def answer(question)
    @problems = []
    @sent = question.fetch("instants").to_set { it * 1000 }
    read = question.fetch("tables").to_h { |table, ids| [ table, read_table(table, ids) ] }
    question.fetch("expected").each { check_expected(it) }
    { read:, problems: @problems.uniq }
  end

  private

  def read_table(table, ids)
    models = @models[table] or return refuse(table, "aucun modèle Rails") || 0
    records = models.flat_map { |model| model.unscoped.where(id: ids).to_a }
    refuse(table, "#{ids.size} lignes écrites, #{records.size} relues") if records.size < ids.size
    records.group_by(&:class).each { |model, group| check_instants(model, group) }
    records.each { |record| check(record) }
    records.size
  end

  def check(record)
    record.class.column_names.each { |name| check_column(record, name) }
    refuse(record.class.table_name, "relire suffit à la croire modifiée : #{record.changed.join(', ')}") if record.changed?
    check_associations(record)
    check_file(record) if record.is_a?(ActiveStorage::Blob)
    refuse(record.class.table_name, "refusée par ses validations : #{record.errors.full_messages.join(' ; ')}") unless record.valid?
  rescue StandardError => error
    refuse(record.class.table_name, "#{error.class} : #{error.message.lines.first&.strip}")
  end

  # Une énumération inconnue se lit nil ; un secret en clair ou d'une autre clé lève, ou se dit non chiffré.
  def check_column(record, name)
    raw = record.read_attribute_before_type_cast(name)
    return if raw.nil?

    where = "#{record.class.table_name}.#{name}"
    value = record.read_attribute(name)
    refuse(where, "#{raw.inspect} se lit nil") if value.nil?
    refuse(where, "écrite en clair") if record.class.encrypted_attributes&.include?(name.to_sym) && !record.encrypted_attribute?(name)
    refuse(where, "#{value.class} au lieu de #{json_kinds(record.class, name).join(' ou ')}") if misshapen?(record.class, name, value)
  end

  # Un jsonb écrit deux fois en JSON se relit en texte : la sorte attendue est celle des lignes que Rails a écrites, ou du défaut.
  def misshapen?(model, name, value)
    return false unless %i[json jsonb].include?(model.columns_hash[name].type)

    kinds = json_kinds(model, name)
    kinds.any? && kinds.exclude?(kind_of(value))
  end

  def json_kinds(model, name)
    @json_kinds[[ model.table_name, name ]] ||= begin
      table, column = [ model.table_name, name ].map { |part| model.connection.quote_column_name(part) }
      seen = model.connection.select_values("SELECT DISTINCT jsonb_typeof(#{column}::jsonb) FROM seed.#{table} WHERE #{column} IS NOT NULL")
      default = model.column_defaults[name]
      (seen + [ default.nil? ? nil : kind_of(default) ]).compact.uniq
    end
  end

  def kind_of(value)
    case value
    when Hash then "object"
    when Array then "array"
    when String then "string"
    when Numeric then "number"
    else "boolean"
    end
  end

  # Chaque heure, à la microseconde : Rails lit l'instant que PostgreSQL garde, et cet instant est celui que Node a envoyé,
  # celui que la ligne avait dans la graine, ou l'heure réelle (CURRENT_TIMESTAMP). Un fuseau oublié n'est aucun des trois.
  def check_instants(model, records)
    names = model.columns.select { it.type == :datetime }.map(&:name)
    return if names.empty?

    stored, seeded = %w[public seed].map { |schema| raw_instants(schema, model, names, records.map(&:id)) }
    records.each do |record|
      names.each do |name|
        instant = stored.dig(record.id, name) or next
        value = record.read_attribute(name)
        where = "#{model.table_name}.#{name}"
        refuse(where, "lue #{value&.iso8601(6)}, gardée #{Time.at(0, instant, :usec).utc.iso8601(6)}") if value.nil? || microseconds(value) != instant
        refuse(where, "#{Time.at(0, instant, :usec).utc.iso8601(6)} : un instant que Node n'a pas envoyé") unless accounted?(instant, seeded.dig(record.id, name))
      end
    end
  end

  def accounted?(instant, seeded)
    instant == seeded || @sent.include?(instant) || (instant - microseconds(Time.at(Process.clock_gettime(Process::CLOCK_REALTIME)))).abs < REAL_NOW_TOLERANCE
  end

  def microseconds(time) = (time.to_r * 1_000_000).to_i

  # Sans passer par les types de Rails : des microsecondes depuis 1970, calculées par PostgreSQL. { id => { colonne => entier } }
  def raw_instants(schema, model, names, ids)
    connection = model.connection
    epochs = names.map { "(extract(epoch FROM #{connection.quote_column_name(it)}) * 1000000)::bigint" }
    rows = connection.select_rows("SELECT id, #{epochs.join(', ')} FROM #{schema}.#{model.quoted_table_name} WHERE id IN (#{ids.map(&:to_i).join(', ')})")
    rows.to_h { |id, *instants| [ id, names.zip(instants).to_h ] }
  end

  # Ce que Node avait en clair, relu par le modèle (un secret : la même clé ne suffit pas, il faut la même valeur).
  def check_expected(expected)
    table, id, column, value = expected.values_at("table", "id", "column", "value")
    read = @models.fetch(table).first.unscoped.find(id).read_attribute(column)
    refuse("#{table}.#{column}", "relue différente de ce que Node a écrit") unless read == value
  end

  def check_associations(record)
    record.class.reflect_on_all_associations(:belongs_to).each do |association|
      next if association.polymorphic? && record[association.foreign_type].nil?
      next if record[association.foreign_key].nil? || record.public_send(association.name)

      refuse("#{record.class.table_name}.#{association.foreign_key}", "#{association.name} introuvable")
    end
  end

  def check_file(blob)
    content = blob.download
    refuse("active_storage_blobs", "taille ou empreinte fausse") if content.bytesize != blob.byte_size || Digest::MD5.base64digest(content) != blob.checksum
  end

  def refuse(where, message)
    @problems << "#{where} : #{message}"
    nil
  end
end

$stdout.sync = true
reader = CrossRead.new
puts "prêt"
puts JSON.generate(reader.sensitive)
# Sans le cache de requêtes que le runner ouvre : les mêmes numéros reviennent après chaque remise en état, avec d'autres lignes.
ActiveRecord::Base.uncached do
  $stdin.each_line { |line| puts JSON.generate(reader.answer(JSON.parse(line))) }
end
