# Relit par les modèles de Rails les lignes que Node vient d'écrire (cross-read.ts). Joué par `bin/rails runner` sur la même copie.
# Une question par ligne, en JSON : { "users": ["12"] } ; une réponse par ligne : { "read": { "users": 1 }, "problems": [...] }.
class CrossRead
  FROZEN = Time.iso8601(ENV.fetch("LNCLASS_FROZEN_NOW"))

  def initialize
    Rails.application.eager_load!
    folder = File.join(ENV.fetch("REF"), "#{ActiveRecord::Base.connection.current_database}.files", "storage")
    ActiveSupport::IsolatedExecutionState[:reference_files] = folder
    # Le texte riche chiffré partage la table du texte riche ; l'app ne s'en sert pas.
    models = ActiveRecord::Base.descendants.reject { it.abstract_class? || it == ActionText::EncryptedRichText }
    @models = models.group_by(&:table_name)
    @json_kinds = {}
  end

  def answer(tables)
    @problems = []
    read = tables.to_h { |table, ids| [ table, read_table(table, ids) ] }
    { read:, problems: @problems.uniq }
  end

  private

  def read_table(table, ids)
    models = @models[table] or return refuse(table, "aucun modèle Rails") || 0
    records = models.flat_map { |model| model.unscoped.where(id: ids).to_a }
    refuse(table, "#{ids.size} lignes écrites, #{records.size} relues") if records.size < ids.size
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
    refuse(where, "#{value.iso8601(6)} : ni l'instant figé, ni maintenant") if %w[created_at updated_at].include?(name) && drifted?(record, name, value)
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

  # Un fuseau oublié décale d'une heure ou plus ; CURRENT_TIMESTAMP rend l'heure réelle, le reste l'instant figé.
  def drifted?(record, name, value)
    seeded = seeded_instants(record.class, name)
    [ FROZEN, Time.at(Process.clock_gettime(Process::CLOCK_REALTIME)) ].none? { |instant| (value - instant).abs < 1200 } && seeded.exclude?(value)
  end

  def seeded_instants(model, name)
    @seeded ||= {}
    @seeded[[ model.table_name, name ]] ||=
      model.unscoped.from("seed.#{model.quoted_table_name} AS #{model.quoted_table_name}").pluck(name).to_set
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
$stdin.each_line { |line| puts JSON.generate(reader.answer(JSON.parse(line))) }
