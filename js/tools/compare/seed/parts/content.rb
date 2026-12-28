# Leçons : trois importées par le vrai import (figures, formules, fiches), une écrite à la main avec tous les types de questions,
# un brouillon, une archive. Classes, devoirs donnés.
class ReferenceSeed
  def content
    at("2026-09-15 08:00") do
      keep(:barycentre, import_lesson(file_fixture("lecons_v3/barycentre-et-lignes-de-niveaux.json").read, "barycentre.json"))
      keep(:poids, import_lesson(file_fixture("lecons_piegees/conforme.json").read, "poids.json"))
      keep(:thales, import_lesson(JSON.generate(revision_thales_document), "thales.json"))
      keep(:cellule, cellule)
    end
    { barycentre: "Bary", poids: "Poids", thales: "Tha", cellule: "Ce" }.each { |name, id| label_course(ref(name), id) }
    at("2026-11-30 08:00") { other_courses }
    assignments
  end

  def import_lesson(json, filename)
    transaction = Repositories::Shared::Transaction.new
    reports = Repositories::Catalog::ImportReportRepository.new
    files = Repositories::Catalog::ImportFileStore.new
    queue = Object.new.tap { it.define_singleton_method(:enqueue) { |**| nil } }
    actor = Repositories::Identity::UserRepository.new.actor_for(user_id: ref(:contenu).id)
    dto = Dtos::Catalog::ImportUploadInput.new(kind: "course_tree", files: [ Dtos::Catalog::ImportUploadInput::Upload.new(io: StringIO.new(json), filename:) ])
    started = UseCases::Catalog::StartImport.new(reports:, files:, queue:, transaction:, clock: Time.zone).call(actor:, dto:)
    raise "import refusé : #{filename} #{started.errors}" if started.failure?

    Catalog::ImportCourseTreeJob.new.perform(started.value.id)
    report = Orm::ImportReport.find(started.value.id)
    raise "import en échec : #{filename} #{report.import_errors}" unless report.imported_count == 1

    Orm::Course.order(:id).last.tap { publish(it) }
  end

  def publish(course)
    published = { status: "published", published_at: Time.current }
    course.update!(published)
    [ Orm::Essential, Orm::Exercise ].each { |model| model.where(course_id: course.id, status: "draft").update_all(published) }
  end

  # Exercices d'un cours, dans l'ordre : BaryX1z, BaryX2z… (z sépare X1 de X11)
  def label_course(course, id)
    exercises_of(course).each_with_index { |exercise, index| exercise.update_columns(public_id: pid("#{id}X#{index + 1}z")) }
  end

  def exercises_of(course) = Orm::Exercise.where(course_id: course.id).order(:position).to_a

  # Tle D · SVT : chaque type de question, une fois au moins, avec image, indice, cases multiples et cahier.
  def cellule
    figure = revision_figure(key: "triangle-thales")
    course = create_course(level: level("Tle"), series: serie("D"), material: material("svt"), author: ref(:contenu), name: "La cellule", subtitle: "Unité du vivant",
                           content: "<h2>À retenir</h2><p>La cellule mesure de $1\\,\\mu m$ à $100\\,\\mu m$.</p>", figures: [ figure ], sheet_theme: "teal")
    membrane, noyau = [ "La membrane plasmique", "Le noyau" ].map do |name|
      notion = revision_notion(name, figure: "triangle-thales").slice("remember", "method", "example", "pitfall", "figure")
      create_essential(course:, name:, author: ref(:contenu), sheet: notion)
    end
    create_essential(course:, name: "Une notion archivée", author: ref(:contenu), status: "archived")
    create_essential(course:, name: "Une notion en brouillon", author: ref(:contenu), status: "draft")

    choices = create_exercise(essential: membrane, title: "Reconnaître la membrane", questions: 0, hint: "Relis la fiche de la membrane.", statement: "Observe la membrane plasmique.")
    first = choice(choices, "single_choice", "Quelle molécule forme la membrane ?", [ [ "Les phospholipides", true ], [ "L'amidon", false ], [ "La cellulose", false ], [ "L'ADN", false ] ])
    create_question_image(question: first, alt: "Une membrane vue au microscope")
    choice(choices, "true_false", "La membrane est perméable à l'eau.", [ [ "Vrai", true ], [ "Faux", false ] ])
    choice(choices, "multiple_correct_2", "Coche les deux bonnes réponses.", [ [ "Bicouche", true ], [ "Protéines", true ], [ "Bois", false ], [ "Fer", false ] ])
    choice(choices, "multiple_correct_3", "Coche les trois organites.", [ [ "Noyau", true ], [ "Ribosome", true ], [ "Mitochondrie", true ], [ "Quartz", false ] ])

    texts = create_exercise(essential: noyau, title: "Calculer et compléter", questions: 0, exercise_type: "evaluation")
    create_kind_question(exercise: texts, question_type: "fill_blank", content: "L'ADN est dans le ___.", answers: %w[noyau Noyau])
    create_kind_question(exercise: texts, question_type: "numeric", content: "Combien de chromosomes dans une cellule humaine ?", answers: [ "46" ], numeric_tolerance: 0)
    blanks(texts, "numeric", "$2^3 =$ ___ et $3^2 =$ ___", [ [ "8" ], [ "9" ] ], unit: "cellules")
    blanks(texts, "fill_blank", "Une cellule a un ___ et une ___.", [ %w[noyau], %w[membrane] ])
    selects = texts.questions.create!(position: 5, content: "Le noyau est ___, la membrane est ___.", question_type: "select", explanation: "On compare les tailles.")
    [ [ "interne", 0, true ], [ "externe", 0, false ], [ "au centre", 1, false ], [ "au bord", 1, true ] ].each_with_index do |(text, blank, correct), rank|
      selects.answers.create!(position: rank + 1, content: text, blank:, correct:)
    end

    orders = create_exercise(course:, lesson_wide: true, title: "Toute la leçon", questions: 0, statement: "Un problème sur toute la leçon.")
    create_kind_question(exercise: orders, question_type: "ordering", content: "Range du plus petit au plus grand.", answers: %w[Atome Molécule Cellule Organe])
    create_kind_question(exercise: orders, question_type: "matching", content: "Relie chaque organite à son rôle.", answers: [ %w[Noyau Information], %w[Mitochondrie Énergie], %w[Ribosome Protéines] ])
    orders.questions.create!(position: 3, content: "Explique le rôle du noyau.", question_type: "written", starter: "Le noyau…", criteria: [ "Cite l'ADN", "Parle de la division" ],
                             points: 3, hint: "Pense à l'information.").then { it.answers.create!(position: 1, content: "Il garde l'information génétique.", correct: true) }
    orders.questions.create!(position: 4, content: "Dessine une cellule dans ton cahier.", question_type: "notebook", explanation: "Le schéma montre le noyau et la membrane.")

    create_exercise(essential: membrane, title: "Exercice en brouillon", status: "draft")
    create_exercise(essential: membrane, title: "Exercice archivé", status: "archived")
    course
  end

  def choice(exercise, question_type, content, answers)
    exercise.questions.create!(position: exercise.questions.count + 1, content:, question_type:, explanation: "Voir la fiche : #{answers.first.first}.").tap do |question|
      answers.each_with_index { |(text, correct), rank| question.answers.create!(position: rank + 1, content: text, correct:) }
    end
  end

  def blanks(exercise, question_type, content, cases, **attributes)
    question = exercise.questions.create!(position: exercise.questions.count + 1, content:, question_type:, numeric_tolerance: (0 if question_type == "numeric"), **attributes)
    cases.each_with_index { |texts, blank| texts.each { |text| question.answers.create!(position: question.answers.count + 1, content: text, blank:, correct: true) } }
  end

  def other_courses
    draft = create_course(level: level("Tle"), series: serie("D"), material: material("mathematiques"), author: ref(:contenu), name: "Limites de fonctions", status: "draft")
    keep(:brouillon, draft)
    create_exercise(essential: create_essential(course: draft, name: "Limite en l'infini", status: "draft"), title: "Une limite", status: "draft")
    label_course(draft, "Brou")
    archived = create_course(level: level("3ème"), material: material("svt"), author: ref(:contenu), name: "La respiration", status: "archived")
    keep(:archive, archived)
    create_exercise(essential: create_essential(course: archived, name: "Les échanges gazeux"), title: "Respirer")
    label_course(archived, "Arch")
    # Deux leçons courtes : la 2nde A (français) et la 3ème (histoire), pour que les listes aient plusieurs matières.
    { francais: [ "2nde", "A", "francais", "Le récit", "Rec" ], histoire: [ "3ème", nil, "histoire-geographie", "La colonisation", "Hist" ] }.each do |key, (level, series, slug, name, id)|
      course = create_course(level: level(level), series: series && serie(series), material: material(slug), author: ref(:contenu), name:, sheet_theme: "burgundy")
      2.times { |index| create_exercise(essential: create_essential(course:, name: "#{name} · partie #{index + 1}", sheet: revision_notion(name).slice("remember", "method", "example", "pitfall")), title: "#{name} · exercice #{index + 1}", questions: 3) }
      label_course(keep(key, course), id)
    end
  end

  # Devoirs de la 3ème 1 et de la Tle D 1 : passé, en cours, archivé, sans échéance, et un sujet entier (un lot).
  def assignments
    thales = exercises_of(ref(:thales))
    subject = thales.select(&:subject_id).group_by(&:subject_id).values.first
    give = lambda do |id, room, exercise, day, due: nil, by: :koffi, **attributes|
      at("#{day} 12:00") { keep(:"devoir_#{id}", create_assignment(classroom: ref(room), assignable: exercise, by: ref(by), due_on: due, public_id: pid("Dev#{id}"), **attributes)) }
    end
    give.call("Passe", :trois1, thales[0], "2026-12-03", due: "2026-12-08")
    give.call("Cours", :trois1, thales[1], "2026-12-14", due: "2026-12-18")
    give.call("Sans", :trois1, exercises_of(ref(:poids))[0], "2026-12-10", by: :koffi)
    give.call("Arch", :trois1, exercises_of(ref(:poids))[1], "2026-11-10", status: "archived")
    subject.first(4).each_with_index { |exercise, index| give.call("Lot#{index + 1}", :trois1, exercise, "2026-12-15", due: "2026-12-21", batch_public_id: pid("LotSujet")) }
    give.call("Trois2", :trois2, thales[0], "2026-12-15", due: "2026-12-17")
    give.call("TeD", :tled1, exercises_of(ref(:cellule))[0], "2026-12-15", due: "2026-12-19", by: :mariam)
    give.call("Serge", :troisA, exercises_of(ref(:poids))[0], "2026-12-14", due: "2026-12-20", by: :serge)
  end
end
