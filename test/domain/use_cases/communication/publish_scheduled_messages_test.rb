require "test_helper"

module UseCases
  module Communication
    # AN-07, ADR-0045 §4 and ADR-0078 §4.5: the scheduled announcements whose time has come are published, each one
    # journaled with its author as actor; the others stay scheduled. Run by the job, without an actor (EXEMPT).
    # ADR-0081 §4.1 (annonces-v2): each publication by the job archives the oldest live ones of its author, under his
    # lock and in its transaction, until he has 3 live.
    class PublishScheduledMessagesTest < ActiveSupport::TestCase
      NOW = Time.zone.local(2026, 10, 1, 10, 5)
      DEPS = { users: Repositories::Identity::UserRepository.new, teachings: Repositories::Classroom::TeachingRepository.new,
               policy: Policies::Communication::PublishPolicy.new, teacher_flag: -> { true } }.freeze
      Clock = Data.define(:now)

      # The list of due announcements, read before one of them changed (archived by its author meanwhile).
      class StaleMessages < SimpleDelegator
        def initialize(repository, stale) = super(repository).tap { @stale = stale }
        def due_for_publication(now:) = @stale
      end

      # Says whether the transaction of the use case is open (AV-05).
      class SpyTransaction < Repositories::Shared::Transaction
        attr_reader :open

        def call(&)
          @open = true
          super
        ensure
          @open = false
        end
      end

      # Records each call to the repository, and whether the transaction is open: the order of the calls is all a spy
      # proves. The lock itself is proven on two connections (message_publication_concurrency_test.rb).
      class WatchedMessages < SimpleDelegator
        attr_reader :calls

        def initialize(repository, transaction)
          super(repository)
          @transaction = transaction
          @calls = []
        end

        def live_of(**) = watched(:lock) { __getobj__.live_of(**) }
        def find_by_public_id(public_id:) = watched(:read) { __getobj__.find_by_public_id(public_id:) }
        def update(message:) = watched(message.status) { __getobj__.update(message:) }
        def publish_scheduled(id:, now:) = watched(:publish) { __getobj__.publish_scheduled(id:, now:) }

        private

        def watched(call) = yield.tap { @calls << [ call, @transaction.open == true ] }
      end

      setup do
        @school = create_school
        @kamate = create_school_admin(school: @school, last_name: "Kamaté")
        @morning = create_message(author: @kamate, title: "Réunion de 10 h", status: "scheduled", published_at: Time.zone.local(2026, 10, 1, 10))
        @evening = create_message(author: @kamate, title: "Réunion de 18 h", status: "scheduled", published_at: Time.zone.local(2026, 10, 1, 18))
      end

      # The direction writes for its own school (B-007: the rights are checked again at the time of the publication).
      def create_message(author:, **) = super(author:, school: (@school if author == @kamate), **)

      def publish(messages = Repositories::Communication::MessageRepository.new, transaction: Repositories::Shared::Transaction.new)
        PublishScheduledMessages.new(messages:, **DEPS, audit_log: Repositories::Identity::AuditLogRepository.new, transaction:,
                                     clock: Clock.new(NOW), push_pass: (@push_pass ||= FakePushPass.new), event_log: (@event_log ||= FakeEventLog.new),
                                     attachments: Repositories::Communication::AttachmentStore.new).call
      end

      # Three live announcements, published on September 25th, 27th and 29th (the oldest first).
      def three_live(author = @kamate)
        [ 25, 27, 29 ].map { create_message(author:, title: "Du #{it} septembre", published_at: Time.zone.local(2026, 9, it, 8)) }
      end

      def statuses(records) = records.map { it.reload.status }

      # B-030: any exception other than Frozen on one announcement must not stop the following ones.
      class FailingFirst < SimpleDelegator
        def initialize(repository, public_id) = super(repository).tap { @failing = public_id }

        def find_by_public_id(public_id:)
          raise IOError, "disque plein" if public_id == @failing

          __getobj__.find_by_public_id(public_id:)
        end
      end

      # ADR-XXXX-evenements-d-usage-v2 §4.2 : announcement_published par le job, sous le compte et le rôle de l'auteur.
      test "EV-1 — a scheduled announcement published by the job writes announcement_published for its author, once, with its audio told" do
        @morning.update!(audience: "teachers")
        Repositories::Communication::AttachmentStore.new.attach(message_id: @morning.id, kind: :audio, io: StringIO.new(Rails.root.join("test/fixtures/files/audio/trame.mp3").binread),
                                                                content_type: "audio/mpeg", filename: "audio.mp3")

        assert_equal 1, publish.value
        assert_equal 0, publish.value

        event = @event_log.named("announcement_published").sole
        digest = Digest::SHA256.hexdigest("announcement_published:#{@morning.id}:#{@kamate.id}")
        assert_equal [ @kamate.id, "school_admin", @school.id, "ann:#{digest}", { "audience" => "teachers", "has_audio" => true } ],
                     [ event.user_id, event.role, event.school_id, event.dedup_key, event.properties ]
      end

      test "EV-2 — an announcement archived because its author lost his rights writes nothing" do
        @kamate.update!(anonymized_at: Time.current)

        assert_equal 0, publish.value
        assert_empty @event_log.events
      end

      # ADR-0147, amendement du 2026-11-27 (II) : une annonce programmée qui prévient les élèves part à sa parution.
      test "one push pass when a published announcement warns students; none when none does" do
        publish
        assert_equal 0, @push_pass.requests

        create_message(author: create_team_member(second_factor: false), title: "Rentrée", status: "scheduled", audience: "students",
                       push_requested: true, published_at: NOW - 1.minute)
        assert_equal 1, publish.value
        assert_equal 1, @push_pass.requests
      end

      test "B-030 — an unexpected failure on one announcement is reported by its id and the following ones are still published" do
        reported = []
        subscriber = Object.new.tap { |o| o.define_singleton_method(:report) { |error, **opts| reported << [ error.class, opts[:context] ] } }
        Rails.error.subscribe(subscriber)
        messages = FailingFirst.new(Repositories::Communication::MessageRepository.new, @morning.public_id)
        later = create_message(author: @kamate, title: "Réunion de 10 h 02", status: "scheduled", published_at: Time.zone.local(2026, 10, 1, 10, 2))

        assert_equal 1, publish(messages).value
        assert_equal "scheduled", @morning.reload.status
        assert_equal "published", later.reload.status
        assert_equal [ [ IOError, { message_id: @morning.id } ] ], reported
      ensure
        Rails.error.unsubscribe(subscriber)
      end

      # B-007: the rights of the author are checked again at the time of the publication.
      class TeacherAnnouncement
        def self.build(test, **)
          school = create_school_for(test)
          classroom = test.create_classroom(school:)
          teacher = test.create_teacher(school:, classrooms: [ classroom ])
          message = test.create_message(author: teacher, audience: "classrooms", classrooms: [ classroom ], status: "scheduled",
                                        published_at: Time.zone.local(2026, 10, 1, 9), **)
          [ teacher, classroom, message ]
        end

        def self.create_school_for(test) = test.create_school
      end

      test "B-007 — a teacher who still teaches the classroom sees the announcement published" do
        _teacher, _classroom, message = TeacherAnnouncement.build(self)

        assert_equal 2, publish.value
        assert_equal "published", message.reload.status
      end

      test "B-007 — a teacher who no longer teaches the classroom: the announcement is archived, not published, not journaled" do
        teacher, classroom, message = TeacherAnnouncement.build(self)
        Orm::TeacherClassroom.where(teacher:, classroom:).delete_all

        log = capture_log { assert_equal 1, publish.value }
        assert_includes log, "author no longer allowed: message_id=#{message.id}"
        assert_equal "archived", message.reload.status
        assert_not Orm::AuditEvent.exists?(action: "message.published", subject_id: message.id)
      end

      test "B-007 — a teacher detached from the school: the announcement is archived" do
        teacher, _classroom, message = TeacherAnnouncement.build(self)
        Orm::TeacherSchool.where(teacher:).delete_all

        assert_equal 1, publish.value
        assert_equal "archived", message.reload.status
      end

      test "B-007 — an anonymized author: the announcement is archived" do
        teacher, _classroom, message = TeacherAnnouncement.build(self)
        teacher.update!(anonymized_at: Time.current)

        assert_equal 1, publish.value
        assert_equal "archived", message.reload.status
      end

      test "B-007 — the pilot flag of the teachers switched off: the announcement of a teacher is archived" do
        _teacher, _classroom, message = TeacherAnnouncement.build(self)
        use_case = PublishScheduledMessages.new(messages: Repositories::Communication::MessageRepository.new,
                                                **DEPS, teacher_flag: -> { false },
                                                audit_log: Repositories::Identity::AuditLogRepository.new,
                                                transaction: Repositories::Shared::Transaction.new, clock: Clock.new(NOW),
                                                push_pass: FakePushPass.new, event_log: FakeEventLog.new,
                                                attachments: Repositories::Communication::AttachmentStore.new)

        assert_equal 1, use_case.call.value
        assert_equal "archived", message.reload.status
      end

      test "AN-07 — at 10:05, the announcement of 10:00 is published and journaled; the one of 18:00 stays scheduled" do
        result = publish

        assert_equal 1, result.value
        assert_equal [ "published", Time.zone.local(2026, 10, 1, 10) ], @morning.reload.values_at(:status, :published_at)
        assert_equal "scheduled", @evening.reload.status
        assert_equal [ [ @kamate.id, "Message", @morning.id, NOW ] ],
                     Orm::AuditEvent.where(action: "message.published").pluck(:actor_id, :subject_type, :subject_id, :created_at)
      end

      test "a second run publishes nothing more" do
        publish

        assert_equal 0, publish.value
        assert_equal 1, Orm::AuditEvent.where(action: "message.published").count
      end

      test "an announcement changed since the list was read is left as it is" do
        repository = Repositories::Communication::MessageRepository.new
        stale = repository.due_for_publication(now: NOW)
        @morning.update!(status: "archived")

        assert_equal 0, publish(StaleMessages.new(repository, stale)).value
        assert_equal "archived", @morning.reload.status
        assert_not Orm::AuditEvent.exists?(action: "message.published")
      end

      # Phase 5 (F1): read again under the lock of its author, after his own « Publier » has ended.
      test "AV-03 — published by its author since the list was read: the job leaves it, archives nothing, journals nothing" do
        live = [ 25, 27 ].map { create_message(author: @kamate, published_at: Time.zone.local(2026, 9, it, 8)) }
        repository = Repositories::Communication::MessageRepository.new
        stale = repository.due_for_publication(now: NOW)
        @morning.update!(status: "published", published_at: NOW - 1.minute, edited_at: nil)

        assert_equal 0, publish(StaleMessages.new(repository, stale)).value
        assert_equal [ "published", NOW - 1.minute ], @morning.reload.values_at(:status, :published_at)
        assert_equal %w[published published], statuses(live)
        assert_not Orm::AuditEvent.exists?(action: "message.published")
      end

      test "AV-04 — at its publication by the job, a scheduled announcement archives the oldest live one of its author" do
        live = three_live
        colleague = three_live(create_school_admin)

        assert_equal 1, publish.value
        assert_equal [ "archived", "published", "published" ], statuses(live)
        assert_equal %w[published published published], statuses(colleague)
        assert_equal "published", @morning.reload.status
        assert_equal [ [ @kamate.id, @morning.id ] ], Orm::AuditEvent.where(action: "message.published").pluck(:actor_id, :subject_id)
      end

      test "AV-04 — two scheduled announcements of the same author due together archive his two oldest live ones" do
        live = three_live
        @evening.update!(published_at: Time.zone.local(2026, 10, 1, 10, 1))

        assert_equal 2, publish.value
        assert_equal [ "archived", "archived", "published" ], statuses(live)
        assert_equal 3, Orm::Message.where(author: @kamate, status: "published").count
      end

      test "AV-04 — with 2 live, the publication by the job archives nothing" do
        live = [ 25, 27 ].map { create_message(author: @kamate, published_at: Time.zone.local(2026, 9, it, 8)) }

        publish

        assert_equal %w[published published], statuses(live)
      end

      # Phase 5 (F1): the announcement is read again after the lock, when a publication of it by its author has ended.
      # ADR-0094 §10 (amende l'ADR-0081 §4.1) : l'annonce d'un enseignant à ses classes se compte par établissement. Trois en
      # ligne dans B ; celle programmée dans A, publiée par le job, n'archive rien de B.
      test "ME — a teacher's scheduled announcement in A, published by the job, archives none of his three live ones in B" do
        a, b = create_school(name: "Lycée moderne d'Abobo"), create_school(name: "Collège Saint-Michel")
        a1, b1 = create_classroom(school: a, name: "3ème 1"), create_classroom(school: b, name: "4ème 2")
        kone = create_teacher(school: a, classrooms: [ a1, b1 ], last_name: "Koné")
        add_teacher_school(kone, b)
        in_b = [ 25, 27, 29 ].map do |day|
          create_message(author: kone, title: "B, #{day} septembre", audience: "classrooms", classrooms: [ b1 ],
                         published_at: Time.zone.local(2026, 9, day, 8))
        end
        in_a = create_message(author: kone, title: "Devoir de lundi", audience: "classrooms", classrooms: [ a1 ], status: "scheduled",
                              published_at: Time.zone.local(2026, 10, 1, 9))

        publish

        assert_equal "published", in_a.reload.status
        assert_equal %w[published published published], statuses(in_b)
      end

      test "AV-05 — in the transaction of each publication: the author locked, the announcement read again, the oldest archived, its status" do
        three_live
        transaction = SpyTransaction.new
        messages = WatchedMessages.new(Repositories::Communication::MessageRepository.new, transaction)

        publish(messages, transaction:)

        assert_equal [ [ :lock, true ], [ :read, true ], [ "archived", true ], [ :publish, true ] ], messages.calls
      end
    end

    # ADR-0078 §4.2, ADR-0081 §4.1: archived by another request between its reading and its writing, the announcement
    # stays archived, and its publication writes nothing, not even the archiving of the oldest live one of its author.
    # Outside any test transaction: the other request commits on its own connection, as in production.
    class PublishScheduledMessagesRaceTest < ActiveSupport::TestCase
      self.use_transactional_tests = false

      # Reads the announcement, then lets another request archive it, committed, before the use case writes.
      class Racing < SimpleDelegator
        def initialize(repository, &race) = super(repository).tap { @race = race }

        def find_by_public_id(public_id:)
          __getobj__.find_by_public_id(public_id:).tap do
            Thread.new { ActiveRecord::Base.connection_pool.with_connection { @race.call } }.join
          end
        end
      end

      setup do
        @now = Time.current.change(usec: 0)
        @fatou = create_team_member(second_factor: false)
        @live = [ 5, 3, 1 ].map { create_message(author: @fatou, audience: "all", published_at: @now - it.days) }
        @due = create_message(author: @fatou, audience: "all", status: "scheduled", published_at: @now - 1.minute)
      end

      teardown do
        Orm::AuditEvent.where(actor_id: @fatou.id).delete_all
        Orm::Message.where(author_id: @fatou.id).delete_all
        Orm::User.where(id: @fatou.id).delete_all
      end

      test "AV-03 — archived between its reading and its writing: it stays archived, unjournaled, and no live one is archived" do
        racing = Racing.new(Repositories::Communication::MessageRepository.new) do
          Orm::Message.where(id: @due.id).update_all(status: "archived")
        end

        published = PublishScheduledMessages.new(messages: racing, **PublishScheduledMessagesTest::DEPS, audit_log: Repositories::Identity::AuditLogRepository.new,
                                                 transaction: Repositories::Shared::Transaction.new,
                                                 clock: Data.define(:now).new(@now), push_pass: FakePushPass.new, event_log: FakeEventLog.new,
                                                 attachments: Repositories::Communication::AttachmentStore.new).call.value

        assert_equal 0, published
        assert_equal "archived", @due.reload.status
        assert_equal %w[published published published], @live.map { it.reload.status }
        assert_not Orm::AuditEvent.exists?(action: "message.published", actor_id: @fatou.id)
      end
    end
  end
end
