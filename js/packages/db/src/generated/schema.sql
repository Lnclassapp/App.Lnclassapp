-- Généré par scripts/generate.ts. Ne pas éditer.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE public.account_deletion_requests (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    requested_on date NOT NULL,
    recorded_by_id bigint NOT NULL,
    status character varying DEFAULT 'pending'::character varying NOT NULL,
    closed_at timestamp(6) without time zone,
    closed_by_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT account_deletion_requests_closed_iff_not_pending CHECK ((((status)::text = 'pending'::text) = (closed_at IS NULL))),
    CONSTRAINT account_deletion_requests_closed_together CHECK (((closed_at IS NULL) = (closed_by_id IS NULL))),
    CONSTRAINT account_deletion_requests_status_values CHECK (((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('processed'::character varying)::text, ('cancelled'::character varying)::text])))
);
CREATE SEQUENCE public.account_deletion_requests_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.account_deletion_requests_id_seq OWNED BY public.account_deletion_requests.id;
CREATE TABLE public.action_text_rich_texts (
    id bigint NOT NULL,
    name character varying NOT NULL,
    body text,
    record_type character varying NOT NULL,
    record_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.action_text_rich_texts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.action_text_rich_texts_id_seq OWNED BY public.action_text_rich_texts.id;
CREATE TABLE public.active_storage_attachments (
    id bigint NOT NULL,
    name character varying NOT NULL,
    record_type character varying NOT NULL,
    record_id bigint NOT NULL,
    blob_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.active_storage_attachments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.active_storage_attachments_id_seq OWNED BY public.active_storage_attachments.id;
CREATE TABLE public.active_storage_blobs (
    id bigint NOT NULL,
    key character varying NOT NULL,
    filename character varying NOT NULL,
    content_type character varying,
    metadata text,
    service_name character varying NOT NULL,
    byte_size bigint NOT NULL,
    checksum character varying,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.active_storage_blobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.active_storage_blobs_id_seq OWNED BY public.active_storage_blobs.id;
CREATE TABLE public.active_storage_variant_records (
    id bigint NOT NULL,
    blob_id bigint NOT NULL,
    variation_digest character varying NOT NULL
);
CREATE SEQUENCE public.active_storage_variant_records_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.active_storage_variant_records_id_seq OWNED BY public.active_storage_variant_records.id;
CREATE TABLE public.analytics_daily_actives (
    id bigint NOT NULL,
    day date NOT NULL,
    role character varying(16) NOT NULL,
    school_id bigint,
    all_schools boolean DEFAULT false NOT NULL,
    dau integer DEFAULT 0 NOT NULL,
    wau integer DEFAULT 0 NOT NULL,
    mau integer DEFAULT 0 NOT NULL,
    actives_by_hour integer[] DEFAULT '{0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0}'::integer[] NOT NULL,
    signups_by_hour integer[] DEFAULT '{0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0}'::integer[] NOT NULL,
    exercises_by_hour integer[] DEFAULT '{0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0}'::integer[] NOT NULL,
    CONSTRAINT analytics_daily_actives_role_values CHECK (((role)::text = ANY (ARRAY[('student'::character varying)::text, ('teacher'::character varying)::text, ('school_admin'::character varying)::text])))
);
CREATE SEQUENCE public.analytics_daily_actives_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.analytics_daily_actives_id_seq OWNED BY public.analytics_daily_actives.id;
CREATE TABLE public.analytics_daily_counts (
    id bigint NOT NULL,
    day date NOT NULL,
    name character varying(32) NOT NULL,
    role character varying(16),
    school_id bigint,
    classroom_id bigint,
    source character varying(24),
    events integer DEFAULT 0 NOT NULL,
    users integer DEFAULT 0 NOT NULL
);
CREATE SEQUENCE public.analytics_daily_counts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.analytics_daily_counts_id_seq OWNED BY public.analytics_daily_counts.id;
CREATE TABLE public.analytics_daily_presences (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    day date NOT NULL,
    seconds integer DEFAULT 0 NOT NULL,
    last_beat_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT analytics_daily_presences_seconds_range CHECK (((seconds >= 0) AND (seconds <= 86400)))
);
CREATE SEQUENCE public.analytics_daily_presences_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.analytics_daily_presences_id_seq OWNED BY public.analytics_daily_presences.id;
CREATE TABLE public.analytics_events (
    id bigint NOT NULL,
    name character varying(32) NOT NULL,
    user_id bigint,
    visitor_id uuid,
    role character varying(16),
    school_id bigint,
    classroom_id bigint,
    occurred_at timestamp(6) without time zone NOT NULL,
    occurred_on date NOT NULL,
    properties jsonb DEFAULT '{}'::jsonb NOT NULL,
    dedup_key character varying(80),
    backfilled boolean DEFAULT false NOT NULL,
    CONSTRAINT analytics_events_name_values CHECK (((name)::text = ANY (ARRAY[('visit_landed'::character varying)::text, ('signup_started'::character varying)::text, ('signup_completed'::character varying)::text, ('classroom_joined'::character varying)::text, ('login_succeeded'::character varying)::text, ('lesson_read'::character varying)::text, ('exercise_started'::character varying)::text, ('exercise_completed'::character varying)::text, ('class_created'::character varying)::text, ('assignment_created'::character varying)::text, ('active_day'::character varying)::text, ('app_opened'::character varying)::text, ('pwa_installed'::character varying)::text, ('push_sent'::character varying)::text, ('push_opened'::character varying)::text, ('share_clicked'::character varying)::text, ('invite_opened'::character varying)::text, ('referral_signup'::character varying)::text, ('card_activated'::character varying)::text, ('card_cancelled'::character varying)::text, ('remittance_recorded'::character varying)::text, ('revision_sheet_opened'::character varying)::text, ('notion_practice_started'::character varying)::text, ('notion_practice_completed'::character varying)::text, ('revision_contact_submitted'::character varying)::text, ('revision_pdf_requested'::character varying)::text, ('whatsapp_group_clicked'::character varying)::text, ('followup_viewed'::character varying)::text, ('reminder_sent'::character varying)::text, ('class_link_shared'::character varying)::text, ('school_joined'::character varying)::text, ('exercise_abandoned'::character varying)::text, ('correction_opened'::character varying)::text, ('remediation_assigned'::character varying)::text, ('study_room_created'::character varying)::text, ('study_room_joined'::character varying)::text, ('study_room_session_completed'::character varying)::text, ('study_room_reported'::character varying)::text, ('announcement_published'::character varying)::text, ('announcement_viewed'::character varying)::text, ('offline_copy_downloaded'::character varying)::text, ('offline_copy_synced'::character varying)::text, ('push_opted_out'::character varying)::text, ('pin_reset_requested'::character varying)::text, ('pin_reset_completed'::character varying)::text, ('help_requested'::character varying)::text, ('feature_interest'::character varying)::text, ('empty_state_seen'::character varying)::text]))),
    CONSTRAINT analytics_events_role_values CHECK (((role IS NULL) OR ((role)::text = ANY (ARRAY[('student'::character varying)::text, ('teacher'::character varying)::text, ('school_admin'::character varying)::text, ('team'::character varying)::text]))))
);
CREATE SEQUENCE public.analytics_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.analytics_events_id_seq OWNED BY public.analytics_events.id;
CREATE TABLE public.analytics_student_facts (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    school_id bigint,
    classroom_id bigint,
    signed_up_on date NOT NULL,
    signed_up_at timestamp(6) without time zone NOT NULL,
    first_lesson_on date,
    first_exercise_on date,
    activated boolean DEFAULT false NOT NULL,
    active_week_2 boolean DEFAULT false NOT NULL,
    active_day_7 boolean DEFAULT false NOT NULL,
    card_activated_on date,
    last_active_on date,
    active_offsets integer[] DEFAULT '{}'::integer[] NOT NULL,
    active_weeks integer[] DEFAULT '{}'::integer[] NOT NULL
);
CREATE SEQUENCE public.analytics_student_facts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.analytics_student_facts_id_seq OWNED BY public.analytics_student_facts.id;
CREATE TABLE public.analytics_teacher_facts (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    school_id bigint,
    signed_up_on date NOT NULL,
    active_offsets integer[] DEFAULT '{}'::integer[] NOT NULL
);
CREATE SEQUENCE public.analytics_teacher_facts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.analytics_teacher_facts_id_seq OWNED BY public.analytics_teacher_facts.id;
CREATE TABLE public.analytics_user_interviews (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    contacted_at timestamp(6) without time zone,
    interviewed_at timestamp(6) without time zone,
    notes text,
    updated_by_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT analytics_user_interviews_notes_length CHECK (((notes IS NULL) OR (char_length(notes) <= 2000)))
);
CREATE SEQUENCE public.analytics_user_interviews_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.analytics_user_interviews_id_seq OWNED BY public.analytics_user_interviews.id;
CREATE TABLE public.analytics_weekly_actives (
    id bigint NOT NULL,
    week_start date NOT NULL,
    user_id bigint NOT NULL,
    role character varying(16) NOT NULL,
    school_id bigint,
    classroom_id bigint,
    CONSTRAINT analytics_weekly_actives_role_values CHECK (((role)::text = ANY (ARRAY[('student'::character varying)::text, ('teacher'::character varying)::text])))
);
CREATE SEQUENCE public.analytics_weekly_actives_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.analytics_weekly_actives_id_seq OWNED BY public.analytics_weekly_actives.id;
CREATE TABLE public.answers (
    id bigint NOT NULL,
    question_id bigint NOT NULL,
    "position" integer NOT NULL,
    content character varying(500) NOT NULL,
    correct boolean NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    match_content character varying(500),
    blank smallint DEFAULT 0 NOT NULL,
    CONSTRAINT answers_blank_range CHECK (((blank >= 0) AND (blank <= 5)))
);
CREATE SEQUENCE public.answers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.answers_id_seq OWNED BY public.answers.id;
CREATE TABLE public.ar_internal_metadata (
    key character varying NOT NULL,
    value character varying,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE TABLE public.article_images (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    article_id bigint,
    alt character varying(150),
    content_type character varying NOT NULL,
    byte_size integer NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT article_images_byte_size CHECK (((byte_size >= 1) AND (byte_size <= 1048576))),
    CONSTRAINT article_images_content_type_values CHECK (((content_type)::text = ANY (ARRAY[('image/jpeg'::character varying)::text, ('image/png'::character varying)::text, ('image/webp'::character varying)::text]))),
    CONSTRAINT article_images_sides CHECK (((width >= 1) AND (width <= 1600) AND (height >= 1) AND (height <= 1600)))
);
CREATE SEQUENCE public.article_images_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.article_images_id_seq OWNED BY public.article_images.id;
CREATE TABLE public.articles (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    slug character varying(140) NOT NULL,
    title character varying(120) NOT NULL,
    excerpt character varying(200),
    cover_image_id bigint,
    cover_alt character varying(150),
    signature character varying DEFAULT 'team'::character varying NOT NULL,
    status character varying DEFAULT 'draft'::character varying NOT NULL,
    published_at timestamp(6) without time zone,
    archived_at timestamp(6) without time zone,
    author_id bigint NOT NULL,
    reads_count integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT articles_archived_at CHECK ((((status)::text = 'archived'::text) = (archived_at IS NOT NULL))),
    CONSTRAINT articles_published_complete CHECK ((((status)::text = 'draft'::text) OR ((published_at IS NOT NULL) AND (btrim((excerpt)::text) <> ''::text)))),
    CONSTRAINT articles_reads_count_positive CHECK ((reads_count >= 0)),
    CONSTRAINT articles_signature_values CHECK (((signature)::text = ANY (ARRAY[('team'::character varying)::text, ('author'::character varying)::text]))),
    CONSTRAINT articles_status_values CHECK (((status)::text = ANY (ARRAY[('draft'::character varying)::text, ('published'::character varying)::text, ('archived'::character varying)::text]))),
    CONSTRAINT articles_title_present CHECK ((char_length(btrim((title)::text)) >= 1))
);
CREATE SEQUENCE public.articles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.articles_id_seq OWNED BY public.articles.id;
CREATE TABLE public.audit_events (
    id bigint NOT NULL,
    actor_id bigint,
    action character varying(60) NOT NULL,
    subject_type character varying(40),
    subject_id bigint,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    ip_address character varying(45),
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.audit_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.audit_events_id_seq OWNED BY public.audit_events.id;
CREATE TABLE public.backup_codes (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    code_digest character varying(64) NOT NULL,
    used_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.backup_codes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.backup_codes_id_seq OWNED BY public.backup_codes.id;
CREATE TABLE public.billing_activation_cards (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    batch_id bigint NOT NULL,
    relay_point_id bigint NOT NULL,
    serial bigint NOT NULL,
    code character varying NOT NULL,
    price_xof integer NOT NULL,
    valid_until date NOT NULL,
    state character varying DEFAULT 'issued'::character varying NOT NULL,
    student_id bigint,
    school_id bigint,
    activated_at timestamp(6) without time zone,
    cancelled_at timestamp(6) without time zone,
    cancelled_by_id bigint,
    cancel_reason character varying(200),
    CONSTRAINT billing_activation_cards_price_positive CHECK ((price_xof >= 0)),
    CONSTRAINT billing_activation_cards_state_values CHECK (((state)::text = ANY (ARRAY[('issued'::character varying)::text, ('activated'::character varying)::text, ('cancelled'::character varying)::text])))
);
CREATE SEQUENCE public.billing_activation_cards_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.billing_activation_cards_id_seq OWNED BY public.billing_activation_cards.id;
CREATE SEQUENCE public.billing_activation_cards_serial_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.billing_activation_cards_serial_seq OWNED BY public.billing_activation_cards.serial;
CREATE TABLE public.billing_card_batches (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    relay_point_id bigint NOT NULL,
    quantity integer NOT NULL,
    unit_price_xof integer NOT NULL,
    valid_until date NOT NULL,
    created_by_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT billing_card_batches_price_positive CHECK ((unit_price_xof >= 0)),
    CONSTRAINT billing_card_batches_quantity_range CHECK (((quantity >= 1) AND (quantity <= 200)))
);
CREATE SEQUENCE public.billing_card_batches_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.billing_card_batches_id_seq OWNED BY public.billing_card_batches.id;
CREATE TABLE public.billing_relay_point_schools (
    id bigint NOT NULL,
    relay_point_id bigint NOT NULL,
    school_id bigint NOT NULL
);
CREATE SEQUENCE public.billing_relay_point_schools_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.billing_relay_point_schools_id_seq OWNED BY public.billing_relay_point_schools.id;
CREATE TABLE public.billing_relay_points (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    name character varying(80) NOT NULL,
    location character varying(120) NOT NULL,
    phone character varying(20) NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.billing_relay_points_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.billing_relay_points_id_seq OWNED BY public.billing_relay_points.id;
CREATE TABLE public.billing_remittances (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    relay_point_id bigint NOT NULL,
    amount_xof integer NOT NULL,
    received_at timestamp(6) without time zone NOT NULL,
    reference character varying(60),
    reason character varying(200),
    recorded_by_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT billing_remittances_amount_not_zero CHECK ((amount_xof <> 0)),
    CONSTRAINT billing_remittances_correction_has_reason CHECK (((amount_xof > 0) OR (char_length(btrim((COALESCE(reason, ''::character varying))::text)) > 0)))
);
CREATE SEQUENCE public.billing_remittances_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.billing_remittances_id_seq OWNED BY public.billing_remittances.id;
CREATE TABLE public.classroom_assignments (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    classroom_id bigint NOT NULL,
    assignable_type character varying NOT NULL,
    assignable_id bigint NOT NULL,
    assigned_by_id bigint NOT NULL,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    assigned_at timestamp(6) without time zone NOT NULL,
    archived_at timestamp(6) without time zone,
    archived_by_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    due_on date,
    batch_public_id character varying(14),
    CONSTRAINT classroom_assignments_archived_at_iff_archived CHECK ((((status)::text = 'archived'::text) = (archived_at IS NOT NULL))),
    CONSTRAINT classroom_assignments_due_on_within_a_week CHECK (((due_on IS NULL) OR (((due_on - (((assigned_at AT TIME ZONE 'UTC'::text) AT TIME ZONE 'Africa/Abidjan'::text))::date) >= 1) AND ((due_on - (((assigned_at AT TIME ZONE 'UTC'::text) AT TIME ZONE 'Africa/Abidjan'::text))::date) <= 7)))),
    CONSTRAINT classroom_assignments_status_values CHECK (((status)::text = ANY (ARRAY[('active'::character varying)::text, ('archived'::character varying)::text]))),
    CONSTRAINT classroom_assignments_type_values CHECK (((assignable_type)::text = 'Exercise'::text))
);
CREATE SEQUENCE public.classroom_assignments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.classroom_assignments_id_seq OWNED BY public.classroom_assignments.id;
CREATE TABLE public.classroom_plan_entries (
    id bigint NOT NULL,
    school_type character varying NOT NULL,
    level_id bigint NOT NULL,
    series_id bigint,
    count integer NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT classroom_plan_entries_count_range CHECK (((count >= 0) AND (count <= 30))),
    CONSTRAINT classroom_plan_entries_school_type_values CHECK (((school_type)::text = ANY (ARRAY[('public'::character varying)::text, ('private'::character varying)::text])))
);
CREATE SEQUENCE public.classroom_plan_entries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.classroom_plan_entries_id_seq OWNED BY public.classroom_plan_entries.id;
CREATE TABLE public.classroom_session_days (
    id bigint NOT NULL,
    teacher_id bigint NOT NULL,
    classroom_id bigint NOT NULL,
    weekday smallint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT classroom_session_days_weekday_range CHECK (((weekday >= 1) AND (weekday <= 6)))
);
CREATE SEQUENCE public.classroom_session_days_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.classroom_session_days_id_seq OWNED BY public.classroom_session_days.id;
CREATE TABLE public.classroom_students (
    id bigint NOT NULL,
    classroom_id bigint NOT NULL,
    student_id bigint NOT NULL,
    "primary" boolean DEFAULT false NOT NULL,
    joined_at timestamp(6) without time zone NOT NULL,
    left_at timestamp(6) without time zone,
    joined_via character varying NOT NULL,
    removed_at timestamp(6) without time zone,
    removed_by_id bigint,
    CONSTRAINT classroom_students_joined_via_values CHECK (((joined_via)::text = ANY (ARRAY[('standard'::character varying)::text, ('link'::character varying)::text, ('code'::character varying)::text]))),
    CONSTRAINT classroom_students_removed_by_iff_removed CHECK (((removed_at IS NULL) = (removed_by_id IS NULL))),
    CONSTRAINT classroom_students_removed_only_when_left CHECK (((removed_at IS NULL) OR (left_at IS NOT NULL)))
);
CREATE SEQUENCE public.classroom_students_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.classroom_students_id_seq OWNED BY public.classroom_students.id;
CREATE TABLE public.classrooms (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    school_id bigint NOT NULL,
    level_id bigint NOT NULL,
    series_id bigint,
    name character varying(15) NOT NULL,
    school_year character varying(9) NOT NULL,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    archived_at timestamp(6) without time zone,
    max_students integer DEFAULT 80 NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    link_token character varying(12) DEFAULT substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12) NOT NULL,
    link_token_rotated_at timestamp(6) without time zone,
    join_code character varying(6) DEFAULT (((((substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) NOT NULL,
    study_room_pilot boolean DEFAULT false NOT NULL,
    CONSTRAINT classrooms_archived_at_iff_archived CHECK ((((status)::text = 'archived'::text) = (archived_at IS NOT NULL))),
    CONSTRAINT classrooms_join_code_format CHECK (((join_code)::text ~ '^[a-hjkmnp-z2-9]{6}$'::text)),
    CONSTRAINT classrooms_link_token_format CHECK (((link_token)::text ~ '^[0-9a-f]{12}$'::text)),
    CONSTRAINT classrooms_max_students_range CHECK (((max_students >= 1) AND (max_students <= 150))),
    CONSTRAINT classrooms_school_year_format CHECK ((((school_year)::text ~ '^[0-9]{4}-[0-9]{4}$'::text) AND (("right"((school_year)::text, 4))::integer = (("left"((school_year)::text, 4))::integer + 1)))),
    CONSTRAINT classrooms_status_values CHECK (((status)::text = ANY (ARRAY[('active'::character varying)::text, ('archived'::character varying)::text])))
);
CREATE SEQUENCE public.classrooms_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.classrooms_id_seq OWNED BY public.classrooms.id;
CREATE TABLE public.courses (
    id bigint NOT NULL,
    slug character varying NOT NULL,
    name character varying(200) NOT NULL,
    subtitle character varying(150),
    level_id bigint NOT NULL,
    material_id bigint NOT NULL,
    series_id bigint,
    author_id bigint NOT NULL,
    status character varying DEFAULT 'draft'::character varying NOT NULL,
    published_at timestamp(6) without time zone,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    figures jsonb DEFAULT '[]'::jsonb NOT NULL,
    sheet_theme character varying DEFAULT 'blue'::character varying NOT NULL,
    CONSTRAINT courses_figures_array CHECK ((jsonb_typeof(figures) = 'array'::text)),
    CONSTRAINT courses_sheet_theme_known CHECK (((sheet_theme)::text = ANY (ARRAY[('blue'::character varying)::text, ('teal'::character varying)::text, ('burgundy'::character varying)::text]))),
    CONSTRAINT courses_status_values CHECK (((status)::text = ANY (ARRAY[('draft'::character varying)::text, ('published'::character varying)::text, ('archived'::character varying)::text])))
);
CREATE SEQUENCE public.courses_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.courses_id_seq OWNED BY public.courses.id;
CREATE TABLE public.crm_accounts (
    id bigint NOT NULL,
    school_id bigint NOT NULL,
    stage character varying DEFAULT 'prospect'::character varying NOT NULL,
    owner_id bigint,
    lost_reason character varying,
    stage_changed_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT crm_accounts_lost_has_reason CHECK ((((stage)::text <> 'lost'::text) OR (lost_reason IS NOT NULL))),
    CONSTRAINT crm_accounts_lost_reason_values CHECK (((lost_reason IS NULL) OR ((lost_reason)::text = ANY (ARRAY[('price'::character varying)::text, ('equipment'::character varying)::text, ('network'::character varying)::text, ('calendar'::character varying)::text, ('competitor'::character varying)::text, ('no_interest'::character varying)::text, ('other'::character varying)::text])))),
    CONSTRAINT crm_accounts_stage_values CHECK (((stage)::text = ANY (ARRAY[('prospect'::character varying)::text, ('demo_done'::character varying)::text, ('subscribed'::character varying)::text, ('lost'::character varying)::text])))
);
CREATE SEQUENCE public.crm_accounts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.crm_accounts_id_seq OWNED BY public.crm_accounts.id;
CREATE TABLE public.crm_contacts (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    school_id bigint NOT NULL,
    full_name character varying(80) NOT NULL,
    "position" character varying NOT NULL,
    phone character varying(10),
    note character varying(500),
    created_by_id bigint NOT NULL,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT crm_contacts_name_present CHECK ((btrim((full_name)::text) <> ''::text)),
    CONSTRAINT crm_contacts_phone_format CHECK (((phone IS NULL) OR ((phone)::text ~ '^0[157][0-9]{8}$'::text))),
    CONSTRAINT crm_contacts_position_values CHECK ((("position")::text = ANY (ARRAY[('director'::character varying)::text, ('censor'::character varying)::text, ('educator'::character varying)::text, ('teacher'::character varying)::text, ('founder'::character varying)::text, ('other'::character varying)::text])))
);
CREATE SEQUENCE public.crm_contacts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.crm_contacts_id_seq OWNED BY public.crm_contacts.id;
CREATE TABLE public.crm_follow_ups (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    school_id bigint NOT NULL,
    assignee_id bigint NOT NULL,
    due_on date NOT NULL,
    reason character varying(200) NOT NULL,
    status character varying DEFAULT 'open'::character varying NOT NULL,
    done_at timestamp(6) without time zone,
    done_by_id bigint,
    created_by_id bigint NOT NULL,
    interaction_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT crm_follow_ups_done_together CHECK (((((status)::text = 'done'::text) = ((done_at IS NOT NULL) AND (done_by_id IS NOT NULL))) AND ((done_at IS NULL) = (done_by_id IS NULL)))),
    CONSTRAINT crm_follow_ups_status_values CHECK (((status)::text = ANY (ARRAY[('open'::character varying)::text, ('done'::character varying)::text])))
);
CREATE SEQUENCE public.crm_follow_ups_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.crm_follow_ups_id_seq OWNED BY public.crm_follow_ups.id;
CREATE TABLE public.crm_generations (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    school_id bigint NOT NULL,
    kind character varying NOT NULL,
    status character varying DEFAULT 'pending'::character varying NOT NULL,
    requested_by_id bigint NOT NULL,
    follow_up_id bigint,
    input_fingerprint character varying(64),
    content text,
    error_code character varying,
    model character varying,
    input_tokens integer,
    output_tokens integer,
    duration_ms integer,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT crm_generations_kind_values CHECK (((kind)::text = ANY (ARRAY[('briefing'::character varying)::text, ('dictation'::character varying)::text, ('whatsapp_draft'::character varying)::text, ('pedagogy_report'::character varying)::text]))),
    CONSTRAINT crm_generations_status_values CHECK (((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('done'::character varying)::text, ('failed'::character varying)::text])))
);
CREATE SEQUENCE public.crm_generations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.crm_generations_id_seq OWNED BY public.crm_generations.id;
CREATE TABLE public.crm_interactions (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    school_id bigint NOT NULL,
    author_id bigint NOT NULL,
    kind character varying NOT NULL,
    occurred_at timestamp(6) without time zone NOT NULL,
    contact_id bigint,
    contact_name character varying(80),
    outcome character varying NOT NULL,
    next_step character varying(200),
    note character varying(2000),
    source character varying DEFAULT 'manual'::character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT crm_interactions_kind_values CHECK (((kind)::text = ANY (ARRAY[('call'::character varying)::text, ('whatsapp'::character varying)::text, ('visit'::character varying)::text, ('demo'::character varying)::text, ('other'::character varying)::text]))),
    CONSTRAINT crm_interactions_outcome_values CHECK (((outcome)::text = ANY (ARRAY[('positive'::character varying)::text, ('neutral'::character varying)::text, ('negative'::character varying)::text]))),
    CONSTRAINT crm_interactions_source_values CHECK (((source)::text = ANY (ARRAY[('manual'::character varying)::text, ('dictation'::character varying)::text])))
);
CREATE SEQUENCE public.crm_interactions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.crm_interactions_id_seq OWNED BY public.crm_interactions.id;
CREATE TABLE public.drenas (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    name character varying(80) NOT NULL,
    slug character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.drenas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.drenas_id_seq OWNED BY public.drenas.id;
CREATE TABLE public.essential_reads (
    id bigint NOT NULL,
    student_id bigint NOT NULL,
    essential_id bigint NOT NULL,
    first_read_at timestamp(6) without time zone NOT NULL,
    last_read_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.essential_reads_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.essential_reads_id_seq OWNED BY public.essential_reads.id;
CREATE TABLE public.essentials (
    id bigint NOT NULL,
    course_id bigint NOT NULL,
    slug character varying NOT NULL,
    name character varying(150) NOT NULL,
    subtitle character varying(150),
    "position" integer NOT NULL,
    author_id bigint NOT NULL,
    status character varying DEFAULT 'draft'::character varying NOT NULL,
    published_at timestamp(6) without time zone,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    sheet jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT essentials_sheet_object CHECK ((jsonb_typeof(sheet) = 'object'::text)),
    CONSTRAINT essentials_status_values CHECK (((status)::text = ANY (ARRAY[('draft'::character varying)::text, ('published'::character varying)::text, ('archived'::character varying)::text])))
);
CREATE SEQUENCE public.essentials_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.essentials_id_seq OWNED BY public.essentials.id;
CREATE TABLE public.exercise_badges (
    id bigint NOT NULL,
    student_id bigint NOT NULL,
    exercise_id bigint NOT NULL,
    exercise_session_id bigint NOT NULL,
    level character varying NOT NULL,
    awarded_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT exercise_badges_level_values CHECK (((level)::text = ANY (ARRAY[('bronze'::character varying)::text, ('silver'::character varying)::text, ('gold'::character varying)::text, ('diamond'::character varying)::text])))
);
CREATE SEQUENCE public.exercise_badges_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.exercise_badges_id_seq OWNED BY public.exercise_badges.id;
CREATE TABLE public.exercise_sessions (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    student_id bigint NOT NULL,
    exercise_id bigint NOT NULL,
    status character varying DEFAULT 'started'::character varying NOT NULL,
    question_count integer NOT NULL,
    answered_count integer DEFAULT 0 NOT NULL,
    correct_count integer DEFAULT 0 NOT NULL,
    progress_percent integer DEFAULT 0 NOT NULL,
    score_percent integer,
    kind character varying DEFAULT 'standard'::character varying NOT NULL,
    knowledge_gap_id bigint,
    classroom_assignment_id bigint,
    started_at timestamp(6) without time zone NOT NULL,
    completed_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    hinted_question_ids bigint[] DEFAULT '{}'::bigint[] NOT NULL,
    client_copy_id uuid,
    received_at timestamp(6) without time zone,
    CONSTRAINT exercise_sessions_completed_has_score CHECK ((((status)::text <> 'completed'::text) OR (score_percent IS NOT NULL))),
    CONSTRAINT exercise_sessions_kind_values CHECK (((kind)::text = ANY (ARRAY[('standard'::character varying)::text, ('remediation'::character varying)::text]))),
    CONSTRAINT exercise_sessions_progress_percent_range CHECK (((progress_percent >= 0) AND (progress_percent <= 100))),
    CONSTRAINT exercise_sessions_question_count_positive CHECK ((question_count > 0)),
    CONSTRAINT exercise_sessions_remediation_iff_gap CHECK ((((kind)::text = 'remediation'::text) = (knowledge_gap_id IS NOT NULL))),
    CONSTRAINT exercise_sessions_score_percent_range CHECK (((score_percent >= 0) AND (score_percent <= 100))),
    CONSTRAINT exercise_sessions_status_values CHECK (((status)::text = ANY (ARRAY[('started'::character varying)::text, ('completed'::character varying)::text, ('abandoned'::character varying)::text])))
);
CREATE SEQUENCE public.exercise_sessions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.exercise_sessions_id_seq OWNED BY public.exercise_sessions.id;
CREATE TABLE public.exercises (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    essential_id bigint,
    title character varying(200) NOT NULL,
    statement text,
    exercise_type character varying DEFAULT 'fixation'::character varying NOT NULL,
    "position" integer NOT NULL,
    author_id bigint NOT NULL,
    status character varying DEFAULT 'draft'::character varying NOT NULL,
    published_at timestamp(6) without time zone,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    course_id bigint NOT NULL,
    statement_blocks jsonb,
    figure_key character varying,
    subject_id bigint,
    hint text,
    CONSTRAINT exercises_exercise_type_values CHECK (((exercise_type)::text = ANY (ARRAY[('fixation'::character varying)::text, ('evaluation'::character varying)::text]))),
    CONSTRAINT exercises_hint_length CHECK (((hint IS NULL) OR ((char_length(btrim(hint)) >= 1) AND (char_length(btrim(hint)) <= 400)))),
    CONSTRAINT exercises_status_values CHECK (((status)::text = ANY (ARRAY[('draft'::character varying)::text, ('published'::character varying)::text, ('archived'::character varying)::text]))),
    CONSTRAINT exercises_subject_without_essential CHECK (((subject_id IS NULL) OR (essential_id IS NULL)))
);
CREATE SEQUENCE public.exercises_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.exercises_id_seq OWNED BY public.exercises.id;
CREATE TABLE public.growth_visits (
    id bigint NOT NULL,
    source character varying(24) NOT NULL,
    campaign character varying(64),
    student_id bigint,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.growth_visits_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.growth_visits_id_seq OWNED BY public.growth_visits.id;
CREATE TABLE public.health_samples (
    id bigint NOT NULL,
    hour timestamp(6) without time zone NOT NULL,
    kind character varying(8) NOT NULL,
    key character varying(120) NOT NULL,
    count integer NOT NULL,
    failures integer DEFAULT 0 NOT NULL,
    duration_ms_sum bigint DEFAULT 0 NOT NULL,
    duration_ms_max integer DEFAULT 0 NOT NULL,
    le_100 integer DEFAULT 0 NOT NULL,
    le_200 integer DEFAULT 0 NOT NULL,
    le_300 integer DEFAULT 0 NOT NULL,
    le_500 integer DEFAULT 0 NOT NULL,
    le_750 integer DEFAULT 0 NOT NULL,
    le_1000 integer DEFAULT 0 NOT NULL,
    le_1500 integer DEFAULT 0 NOT NULL,
    le_2000 integer DEFAULT 0 NOT NULL,
    le_3000 integer DEFAULT 0 NOT NULL,
    le_10000 integer DEFAULT 0 NOT NULL,
    gt_10000 integer DEFAULT 0 NOT NULL,
    CONSTRAINT health_samples_key_is_not_a_url CHECK (((key)::text !~ '[?=]'::text)),
    CONSTRAINT health_samples_kind_values CHECK (((kind)::text = ANY (ARRAY[('request'::character varying)::text, ('job'::character varying)::text, ('error'::character varying)::text])))
);
CREATE SEQUENCE public.health_samples_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.health_samples_id_seq OWNED BY public.health_samples.id;
CREATE TABLE public.import_reports (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    kind character varying NOT NULL,
    format_version integer,
    checksum_sha256 character varying(64),
    status character varying DEFAULT 'queued'::character varying NOT NULL,
    total_count integer DEFAULT 0 NOT NULL,
    processed_count integer DEFAULT 0 NOT NULL,
    imported_count integer DEFAULT 0 NOT NULL,
    skipped_count integer DEFAULT 0 NOT NULL,
    error_count integer DEFAULT 0 NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    import_errors jsonb DEFAULT '[]'::jsonb NOT NULL,
    imported_by_id bigint NOT NULL,
    started_at timestamp(6) without time zone,
    finished_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    files jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT import_reports_checksum_unless_generation CHECK ((((kind)::text = ANY (ARRAY[('classrooms'::character varying)::text, ('school_codes'::character varying)::text, ('classroom_links'::character varying)::text])) OR (checksum_sha256 IS NOT NULL))),
    CONSTRAINT import_reports_completed_counts_add_up CHECK ((((status)::text <> 'completed'::text) OR (total_count = ((imported_count + skipped_count) + error_count)))),
    CONSTRAINT import_reports_kind_values CHECK (((kind)::text = ANY (ARRAY[('schools'::character varying)::text, ('course_tree'::character varying)::text, ('exercises'::character varying)::text, ('classrooms'::character varying)::text, ('drenas'::character varying)::text, ('school_codes'::character varying)::text, ('classroom_links'::character varying)::text]))),
    CONSTRAINT import_reports_status_values CHECK (((status)::text = ANY (ARRAY[('queued'::character varying)::text, ('validating'::character varying)::text, ('importing'::character varying)::text, ('completed'::character varying)::text, ('rejected'::character varying)::text, ('failed'::character varying)::text])))
);
CREATE SEQUENCE public.import_reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.import_reports_id_seq OWNED BY public.import_reports.id;
CREATE TABLE public.invitations (
    id bigint NOT NULL,
    kind character varying NOT NULL,
    contact character varying(10) NOT NULL,
    team_role character varying,
    school_id bigint,
    "position" character varying,
    invited_by_id bigint,
    token_digest character varying(64) NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    accepted_at timestamp(6) without time zone,
    accepted_user_id bigint,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT invitations_contact_format CHECK (((contact)::text ~ '^0[157][0-9]{8}$'::text)),
    CONSTRAINT invitations_kind_values CHECK (((kind)::text = ANY (ARRAY[('team'::character varying)::text, ('school_staff'::character varying)::text]))),
    CONSTRAINT invitations_position_values CHECK ((("position")::text = ANY (ARRAY[('head'::character varying)::text, ('deputy'::character varying)::text, ('educator'::character varying)::text, ('secretary'::character varying)::text]))),
    CONSTRAINT invitations_staff_has_position CHECK ((((kind)::text <> 'school_staff'::text) OR ("position" IS NOT NULL))),
    CONSTRAINT invitations_staff_has_school CHECK ((((kind)::text <> 'school_staff'::text) OR (school_id IS NOT NULL))),
    CONSTRAINT invitations_team_has_role CHECK ((((kind)::text <> 'team'::text) OR (team_role IS NOT NULL))),
    CONSTRAINT invitations_team_role_values CHECK (((team_role)::text = ANY (ARRAY[('admin'::character varying)::text, ('content'::character varying)::text, ('field'::character varying)::text])))
);
CREATE SEQUENCE public.invitations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.invitations_id_seq OWNED BY public.invitations.id;
CREATE TABLE public.knowledge_gaps (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    student_id bigint NOT NULL,
    essential_id bigint NOT NULL,
    source_session_id bigint NOT NULL,
    status character varying DEFAULT 'pending'::character varying NOT NULL,
    failed_sessions_count integer DEFAULT 1 NOT NULL,
    resolved_at timestamp(6) without time zone,
    resolved_by_session_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT knowledge_gaps_status_values CHECK (((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('remediated'::character varying)::text, ('self_corrected'::character varying)::text])))
);
CREATE SEQUENCE public.knowledge_gaps_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.knowledge_gaps_id_seq OWNED BY public.knowledge_gaps.id;
CREATE TABLE public.known_device_accounts (
    id bigint NOT NULL,
    known_device_id bigint NOT NULL,
    user_id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    last_used_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.known_device_accounts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.known_device_accounts_id_seq OWNED BY public.known_device_accounts.id;
CREATE TABLE public.known_devices (
    id bigint NOT NULL,
    token_digest character varying(64) NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.known_devices_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.known_devices_id_seq OWNED BY public.known_devices.id;
CREATE TABLE public.level_series (
    id bigint NOT NULL,
    level_id bigint NOT NULL,
    series_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.level_series_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.level_series_id_seq OWNED BY public.level_series.id;
CREATE TABLE public.levels (
    id bigint NOT NULL,
    name character varying(20) NOT NULL,
    slug character varying NOT NULL,
    "position" integer NOT NULL,
    cycle character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    study_room_pilot boolean DEFAULT false NOT NULL,
    CONSTRAINT levels_cycle_values CHECK (((cycle)::text = ANY (ARRAY[('first'::character varying)::text, ('second'::character varying)::text])))
);
CREATE SEQUENCE public.levels_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.levels_id_seq OWNED BY public.levels.id;
CREATE TABLE public.login_attempts (
    id bigint NOT NULL,
    contact character varying(20) NOT NULL,
    user_id bigint,
    ip_address character varying(45),
    succeeded boolean NOT NULL,
    kind character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT login_attempts_kind_values CHECK (((kind)::text = ANY (ARRAY[('pin'::character varying)::text, ('second_factor'::character varying)::text])))
);
CREATE SEQUENCE public.login_attempts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.login_attempts_id_seq OWNED BY public.login_attempts.id;
CREATE TABLE public.materials (
    id bigint NOT NULL,
    name character varying(40) NOT NULL,
    shortname character varying(10) NOT NULL,
    slug character varying NOT NULL,
    category character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    "position" integer,
    CONSTRAINT materials_category_values CHECK (((category)::text = ANY (ARRAY[('literature'::character varying)::text, ('science'::character varying)::text, ('other'::character varying)::text])))
);
CREATE SEQUENCE public.materials_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.materials_id_seq OWNED BY public.materials.id;
CREATE TABLE public.message_classrooms (
    id bigint NOT NULL,
    message_id bigint NOT NULL,
    classroom_id bigint NOT NULL
);
CREATE SEQUENCE public.message_classrooms_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.message_classrooms_id_seq OWNED BY public.message_classrooms.id;
CREATE TABLE public.message_dismissals (
    id bigint NOT NULL,
    message_id bigint NOT NULL,
    user_id bigint NOT NULL,
    dismissed_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.message_dismissals_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.message_dismissals_id_seq OWNED BY public.message_dismissals.id;
CREATE TABLE public.message_illustrations (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    name character varying(30) NOT NULL,
    view_box character varying NOT NULL,
    shapes jsonb NOT NULL,
    created_by_id bigint NOT NULL,
    retired_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT message_illustrations_name_present CHECK ((btrim((name)::text) <> ''::text)),
    CONSTRAINT message_illustrations_shapes_array CHECK ((jsonb_typeof(shapes) = 'array'::text)),
    CONSTRAINT message_illustrations_shapes_max CHECK (
CASE
    WHEN (jsonb_typeof(shapes) = 'array'::text) THEN (jsonb_array_length(shapes) <= 500)
    ELSE true
END)
);
CREATE SEQUENCE public.message_illustrations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.message_illustrations_id_seq OWNED BY public.message_illustrations.id;
CREATE TABLE public.messages (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    author_id bigint NOT NULL,
    title character varying(60) NOT NULL,
    body character varying(140) NOT NULL,
    audience character varying NOT NULL,
    school_id bigint,
    status character varying NOT NULL,
    illustration character varying,
    published_at timestamp(6) without time zone,
    ends_at timestamp(6) without time zone,
    edited_at timestamp(6) without time zone,
    withdrawn_at timestamp(6) without time zone,
    withdrawn_by_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    theme character varying DEFAULT 'ciel'::character varying NOT NULL,
    illustration_id bigint,
    push_requested boolean DEFAULT false NOT NULL,
    CONSTRAINT messages_audience_values CHECK (((audience)::text = ANY (ARRAY[('all'::character varying)::text, ('students'::character varying)::text, ('teachers'::character varying)::text, ('school_admins'::character varying)::text, ('classrooms'::character varying)::text]))),
    CONSTRAINT messages_body_present CHECK ((btrim((body)::text) <> ''::text)),
    CONSTRAINT messages_classrooms_need_school CHECK ((((audience)::text <> 'classrooms'::text) OR (school_id IS NOT NULL))),
    CONSTRAINT messages_ends_at_when_live CHECK ((((status)::text <> ALL (ARRAY[('scheduled'::character varying)::text, ('published'::character varying)::text])) OR (ends_at IS NOT NULL))),
    CONSTRAINT messages_ends_at_window CHECK (((ends_at IS NULL) OR (published_at IS NULL) OR (ends_at > published_at))),
    CONSTRAINT messages_illustration_values CHECK (((illustration)::text = ANY (ARRAY[('info'::character varying)::text, ('calendar'::character varying)::text, ('homework'::character varying)::text, ('sheets'::character varying)::text, ('exam'::character varying)::text, ('meeting'::character varying)::text, ('celebration'::character varying)::text, ('holidays'::character varying)::text]))),
    CONSTRAINT messages_one_illustration CHECK ((num_nonnulls(illustration, illustration_id) = 1)),
    CONSTRAINT messages_published_at_when_live CHECK ((((status)::text <> ALL (ARRAY[('scheduled'::character varying)::text, ('published'::character varying)::text])) OR (published_at IS NOT NULL))),
    CONSTRAINT messages_status_values CHECK (((status)::text = ANY (ARRAY[('draft'::character varying)::text, ('scheduled'::character varying)::text, ('published'::character varying)::text, ('archived'::character varying)::text, ('withdrawn'::character varying)::text]))),
    CONSTRAINT messages_theme_values CHECK (((theme)::text = ANY (ARRAY[('ciel'::character varying)::text, ('lagune'::character varying)::text, ('menthe'::character varying)::text, ('citron'::character varying)::text, ('mangue'::character varying)::text, ('corail'::character varying)::text, ('hibiscus'::character varying)::text, ('lavande'::character varying)::text, ('indigo'::character varying)::text, ('nuit'::character varying)::text]))),
    CONSTRAINT messages_title_present CHECK ((btrim((title)::text) <> ''::text)),
    CONSTRAINT messages_withdrawn_iff_withdrawal CHECK ((((status)::text = 'withdrawn'::text) = ((withdrawn_at IS NOT NULL) AND (withdrawn_by_id IS NOT NULL))))
);
CREATE SEQUENCE public.messages_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.messages_id_seq OWNED BY public.messages.id;
CREATE TABLE public.offline_pack_deliveries (
    id bigint NOT NULL,
    student_id bigint NOT NULL,
    exercise_id bigint NOT NULL,
    first_delivered_at timestamp(6) without time zone NOT NULL,
    last_delivered_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.offline_pack_deliveries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.offline_pack_deliveries_id_seq OWNED BY public.offline_pack_deliveries.id;
CREATE TABLE public.pin_recovery_codes (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    issued_by_id bigint NOT NULL,
    code_digest character varying(64) NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    failed_attempts integer DEFAULT 0 NOT NULL,
    used_at timestamp(6) without time zone,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.pin_recovery_codes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.pin_recovery_codes_id_seq OWNED BY public.pin_recovery_codes.id;
CREATE TABLE public.private_study_room_invitations (
    id bigint NOT NULL,
    private_study_room_id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    code_digest character varying(64) NOT NULL,
    role character varying(7) NOT NULL,
    guest_name character varying(80),
    expires_at timestamp(6) without time zone NOT NULL,
    activated_at timestamp(6) without time zone,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT study_room_invitation_guest_name CHECK ((((role)::text = 'teacher'::text) = (guest_name IS NOT NULL))),
    CONSTRAINT study_room_invitation_role CHECK (((role)::text = ANY (ARRAY[('student'::character varying)::text, ('teacher'::character varying)::text])))
);
CREATE SEQUENCE public.private_study_room_invitations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.private_study_room_invitations_id_seq OWNED BY public.private_study_room_invitations.id;
CREATE TABLE public.private_study_room_memberships (
    id bigint NOT NULL,
    private_study_room_id bigint NOT NULL,
    student_id bigint NOT NULL,
    admin boolean DEFAULT false NOT NULL,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.private_study_room_memberships_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.private_study_room_memberships_id_seq OWNED BY public.private_study_room_memberships.id;
CREATE TABLE public.private_study_rooms (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    name character varying(80) NOT NULL,
    owner_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.private_study_rooms_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.private_study_rooms_id_seq OWNED BY public.private_study_rooms.id;
CREATE TABLE public.push_approval_recipients (
    id bigint NOT NULL,
    push_approval_id bigint NOT NULL,
    user_id bigint NOT NULL,
    object_key character varying NOT NULL
);
CREATE SEQUENCE public.push_approval_recipients_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.push_approval_recipients_id_seq OWNED BY public.push_approval_recipients.id;
CREATE TABLE public.push_approvals (
    id bigint NOT NULL,
    on_date date NOT NULL,
    motive character varying NOT NULL,
    approved_by_id bigint NOT NULL,
    approved_at timestamp(6) without time zone NOT NULL,
    recipients_count integer DEFAULT 0 NOT NULL,
    CONSTRAINT push_approvals_motive_check CHECK (((motive)::text = ANY (ARRAY[('quiz_prep'::character varying)::text, ('assignment_due'::character varying)::text, ('assignment_new'::character varying)::text, ('unfinished'::character varying)::text, ('result'::character varying)::text, ('inactive'::character varying)::text])))
);
CREATE SEQUENCE public.push_approvals_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.push_approvals_id_seq OWNED BY public.push_approvals.id;
CREATE TABLE public.push_deliveries (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    motive character varying NOT NULL,
    object_key character varying NOT NULL,
    sent_at timestamp(6) without time zone NOT NULL,
    status character varying NOT NULL,
    CONSTRAINT push_deliveries_motive_check CHECK (((motive)::text = ANY (ARRAY[('inactive'::character varying)::text, ('assignment_due'::character varying)::text, ('assignment_new'::character varying)::text, ('quiz_prep'::character varying)::text, ('announcement'::character varying)::text, ('result'::character varying)::text, ('unfinished'::character varying)::text, ('teacher_assignment'::character varying)::text]))),
    CONSTRAINT push_deliveries_status_check CHECK (((status)::text = ANY (ARRAY[('delivered'::character varying)::text, ('gone'::character varying)::text, ('retry'::character varying)::text, ('failed'::character varying)::text, ('disabled'::character varying)::text, ('not_configured'::character varying)::text])))
);
CREATE SEQUENCE public.push_deliveries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.push_deliveries_id_seq OWNED BY public.push_deliveries.id;
CREATE TABLE public.push_motive_setting_changes (
    id bigint NOT NULL,
    motive character varying NOT NULL,
    automatic boolean NOT NULL,
    changed_by_id bigint NOT NULL,
    changed_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT push_motive_setting_changes_motive_check CHECK (((motive)::text = ANY (ARRAY[('quiz_prep'::character varying)::text, ('assignment_due'::character varying)::text, ('assignment_new'::character varying)::text, ('announcement'::character varying)::text, ('unfinished'::character varying)::text, ('result'::character varying)::text, ('inactive'::character varying)::text, ('teacher_assignment'::character varying)::text])))
);
CREATE SEQUENCE public.push_motive_setting_changes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.push_motive_setting_changes_id_seq OWNED BY public.push_motive_setting_changes.id;
CREATE TABLE public.push_motive_settings (
    id bigint NOT NULL,
    motive character varying NOT NULL,
    automatic boolean DEFAULT false NOT NULL,
    updated_by_id bigint NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT push_motive_settings_motive_check CHECK (((motive)::text = ANY (ARRAY[('quiz_prep'::character varying)::text, ('assignment_due'::character varying)::text, ('assignment_new'::character varying)::text, ('announcement'::character varying)::text, ('unfinished'::character varying)::text, ('result'::character varying)::text, ('inactive'::character varying)::text, ('teacher_assignment'::character varying)::text])))
);
CREATE SEQUENCE public.push_motive_settings_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.push_motive_settings_id_seq OWNED BY public.push_motive_settings.id;
CREATE TABLE public.push_preferences (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    turned_off_at timestamp(6) without time zone,
    invitation_postponed_until timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.push_preferences_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.push_preferences_id_seq OWNED BY public.push_preferences.id;
CREATE TABLE public.push_subscriptions (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    session_id bigint,
    endpoint text NOT NULL,
    p256dh character varying NOT NULL,
    auth character varying NOT NULL,
    last_success_at timestamp(6) without time zone,
    failure_count integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.push_subscriptions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.push_subscriptions_id_seq OWNED BY public.push_subscriptions.id;
CREATE TABLE public.question_attempts (
    id bigint NOT NULL,
    exercise_session_id bigint NOT NULL,
    question_id bigint NOT NULL,
    selected_answer_ids bigint[] NOT NULL,
    correct boolean NOT NULL,
    answered_at timestamp(6) without time zone NOT NULL,
    response_text character varying(2000),
    unanswered boolean DEFAULT false NOT NULL,
    blank_responses character varying[] DEFAULT '{}'::character varying[] NOT NULL,
    blank_results boolean[] DEFAULT '{}'::boolean[] NOT NULL,
    CONSTRAINT question_attempts_selected_answer_ids_present CHECK ((unanswered OR (cardinality(selected_answer_ids) > 0) OR (response_text IS NOT NULL)))
);
CREATE SEQUENCE public.question_attempts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.question_attempts_id_seq OWNED BY public.question_attempts.id;
CREATE TABLE public.question_images (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    question_id bigint,
    alt character varying(150),
    content_type character varying NOT NULL,
    byte_size integer NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT question_images_byte_size CHECK (((byte_size >= 1) AND (byte_size <= 307200))),
    CONSTRAINT question_images_content_type_values CHECK (((content_type)::text = ANY (ARRAY[('image/jpeg'::character varying)::text, ('image/png'::character varying)::text, ('image/webp'::character varying)::text]))),
    CONSTRAINT question_images_sides CHECK (((width >= 1) AND (width <= 1200) AND (height >= 1) AND (height <= 1200)))
);
CREATE SEQUENCE public.question_images_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.question_images_id_seq OWNED BY public.question_images.id;
CREATE TABLE public.questions (
    id bigint NOT NULL,
    exercise_id bigint NOT NULL,
    "position" integer NOT NULL,
    content text NOT NULL,
    explanation text,
    question_type character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    image_description character varying(150),
    numeric_tolerance numeric(12,4),
    points numeric(4,1) DEFAULT 1.0 NOT NULL,
    unit character varying(10),
    starter character varying(150),
    criteria character varying[] DEFAULT '{}'::character varying[] NOT NULL,
    hint character varying(500),
    CONSTRAINT questions_image_description_present CHECK (((image_description IS NULL) OR (char_length(btrim((image_description)::text)) >= 1))),
    CONSTRAINT questions_numeric_tolerance_positive CHECK ((numeric_tolerance >= (0)::numeric)),
    CONSTRAINT questions_points_range CHECK (((points >= 0.5) AND (points <= (20)::numeric) AND ((points * (2)::numeric) = round((points * (2)::numeric))))),
    CONSTRAINT questions_question_type_values CHECK (((question_type)::text = ANY (ARRAY[('true_false'::character varying)::text, ('single_choice'::character varying)::text, ('multiple_correct_2'::character varying)::text, ('multiple_correct_3'::character varying)::text, ('fill_blank'::character varying)::text, ('numeric'::character varying)::text, ('ordering'::character varying)::text, ('matching'::character varying)::text, ('select'::character varying)::text, ('written'::character varying)::text, ('notebook'::character varying)::text])))
);
CREATE SEQUENCE public.questions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.questions_id_seq OWNED BY public.questions.id;
CREATE TABLE public.referral_shares (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    channel character varying NOT NULL,
    created_at timestamp(6) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT referral_shares_channel_values CHECK (((channel)::text = ANY (ARRAY[('whatsapp'::character varying)::text, ('sms'::character varying)::text, ('copy'::character varying)::text, ('native'::character varying)::text])))
);
CREATE SEQUENCE public.referral_shares_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.referral_shares_id_seq OWNED BY public.referral_shares.id;
CREATE TABLE public.referrals (
    id bigint NOT NULL,
    referrer_id bigint NOT NULL,
    referee_id bigint NOT NULL,
    school_id bigint NOT NULL,
    source character varying NOT NULL,
    created_at timestamp(6) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT referrals_not_self CHECK ((referrer_id <> referee_id)),
    CONSTRAINT referrals_source_values CHECK (((source)::text = ANY (ARRAY[('link'::character varying)::text, ('sponsor'::character varying)::text])))
);
CREATE SEQUENCE public.referrals_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.referrals_id_seq OWNED BY public.referrals.id;
CREATE TABLE public.revision_campaign_contacts (
    id bigint NOT NULL,
    revision_campaign_id bigint NOT NULL,
    phone character varying(10) NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT revision_campaign_contacts_phone_format CHECK (((phone)::text ~ '^0[157][0-9]{8}$'::text))
);
CREATE SEQUENCE public.revision_campaign_contacts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.revision_campaign_contacts_id_seq OWNED BY public.revision_campaign_contacts.id;
CREATE TABLE public.revision_campaign_destinations (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    revision_campaign_id bigint NOT NULL,
    url character varying(255) NOT NULL,
    author_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT revision_campaign_destinations_url_format CHECK (((url)::text ~ '^https://chat[.]whatsapp[.]com/[A-Za-z0-9]+$'::text))
);
CREATE SEQUENCE public.revision_campaign_destinations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.revision_campaign_destinations_id_seq OWNED BY public.revision_campaign_destinations.id;
CREATE TABLE public.revision_campaigns (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    essential_id bigint,
    short_path character varying(40) NOT NULL,
    status character varying(16) DEFAULT 'draft'::character varying NOT NULL,
    author_id bigint NOT NULL,
    published_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT revision_campaigns_short_path_format CHECK (((short_path)::text ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'::text)),
    CONSTRAINT revision_campaigns_status_values CHECK (((status)::text = ANY (ARRAY[('draft'::character varying)::text, ('active'::character varying)::text, ('closed'::character varying)::text])))
);
CREATE SEQUENCE public.revision_campaigns_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.revision_campaigns_id_seq OWNED BY public.revision_campaigns.id;
CREATE TABLE public.schema_migrations (
    version character varying NOT NULL
);
CREATE TABLE public.school_holidays (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    starts_on date NOT NULL,
    ends_on date NOT NULL,
    label character varying(60) NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT school_holidays_ends_on_not_before_starts_on CHECK ((ends_on >= starts_on))
);
CREATE SEQUENCE public.school_holidays_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.school_holidays_id_seq OWNED BY public.school_holidays.id;
CREATE TABLE public.school_join_requests (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    teacher_id bigint NOT NULL,
    school_id bigint NOT NULL,
    status character varying DEFAULT 'pending'::character varying NOT NULL,
    decided_at timestamp(6) without time zone,
    decided_by_id bigint,
    decided_via character varying,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT school_join_requests_decided_iff_not_pending CHECK ((((status)::text = 'pending'::text) = (decided_at IS NULL))),
    CONSTRAINT school_join_requests_decided_via_values CHECK (((decided_via)::text = ANY (ARRAY[('team'::character varying)::text, ('sponsor'::character varying)::text, ('auto'::character varying)::text]))),
    CONSTRAINT school_join_requests_status_values CHECK (((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('approved'::character varying)::text, ('rejected'::character varying)::text])))
);
CREATE SEQUENCE public.school_join_requests_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.school_join_requests_id_seq OWNED BY public.school_join_requests.id;
CREATE TABLE public.school_staffs (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    school_id bigint NOT NULL,
    invited_by_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    joined_via character varying DEFAULT 'invitation'::character varying NOT NULL,
    archived_at timestamp(6) without time zone,
    archived_by_id bigint,
    "position" character varying NOT NULL,
    CONSTRAINT school_staffs_archived_together CHECK (((archived_at IS NULL) = (archived_by_id IS NULL))),
    CONSTRAINT school_staffs_joined_via_values CHECK (((joined_via)::text = ANY (ARRAY[('invitation'::character varying)::text, ('code'::character varying)::text]))),
    CONSTRAINT school_staffs_position_values CHECK ((("position")::text = ANY (ARRAY[('head'::character varying)::text, ('deputy'::character varying)::text, ('educator'::character varying)::text, ('secretary'::character varying)::text])))
);
CREATE SEQUENCE public.school_staffs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.school_staffs_id_seq OWNED BY public.school_staffs.id;
CREATE TABLE public.schools (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    drena_id bigint NOT NULL,
    name character varying(150) NOT NULL,
    sigle character varying(20),
    school_type character varying NOT NULL,
    cycle character varying DEFAULT 'both'::character varying NOT NULL,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    school_code character varying(6) NOT NULL,
    school_code_rotated_at timestamp(6) without time zone,
    national_code character varying(6),
    direction_invite_token character varying(12) DEFAULT substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12) NOT NULL,
    team_invite_token character varying(12) DEFAULT substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12) NOT NULL,
    CONSTRAINT schools_cycle_values CHECK (((cycle)::text = ANY (ARRAY[('first'::character varying)::text, ('both'::character varying)::text]))),
    CONSTRAINT schools_direction_invite_token_format CHECK (((direction_invite_token)::text ~ '^[0-9a-f]{12}$'::text)),
    CONSTRAINT schools_national_code_format CHECK (((national_code)::text ~ '^[0-9]{6}$'::text)),
    CONSTRAINT schools_school_code_format CHECK (((school_code)::text ~ '^[a-hj-np-z2-9]{6}$'::text)),
    CONSTRAINT schools_school_type_values CHECK (((school_type)::text = ANY (ARRAY[('public'::character varying)::text, ('private'::character varying)::text, ('mixed'::character varying)::text]))),
    CONSTRAINT schools_status_values CHECK (((status)::text = ANY (ARRAY[('draft'::character varying)::text, ('active'::character varying)::text, ('inactive'::character varying)::text]))),
    CONSTRAINT schools_team_invite_token_format CHECK (((team_invite_token)::text ~ '^[0-9a-f]{12}$'::text))
);
CREATE SEQUENCE public.schools_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.schools_id_seq OWNED BY public.schools.id;
CREATE TABLE public.series (
    id bigint NOT NULL,
    name character varying(10) NOT NULL,
    slug character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.series_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.series_id_seq OWNED BY public.series.id;
CREATE TABLE public.sessions (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    token_digest character varying(64) NOT NULL,
    ip_address character varying(45),
    user_agent character varying(255),
    created_at timestamp(6) without time zone NOT NULL,
    last_seen_at timestamp(6) without time zone NOT NULL,
    second_factor_verified_at timestamp(6) without time zone,
    current_school_id bigint
);
CREATE SEQUENCE public.sessions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.sessions_id_seq OWNED BY public.sessions.id;
CREATE TABLE public.signup_attributions (
    id bigint NOT NULL,
    student_id bigint NOT NULL,
    classroom_id bigint NOT NULL,
    source character varying NOT NULL,
    inviter_id bigint,
    created_at timestamp(6) without time zone DEFAULT now() NOT NULL,
    CONSTRAINT signup_attributions_inviter_not_self CHECK (((inviter_id IS NULL) OR (inviter_id <> student_id))),
    CONSTRAINT signup_attributions_inviter_only_for_invite CHECK (((inviter_id IS NULL) OR ((source)::text = 'student_invite'::text))),
    CONSTRAINT signup_attributions_source_known CHECK (((source)::text = ANY (ARRAY[('qr'::character varying)::text, ('student_invite'::character varying)::text, ('teacher_link'::character varying)::text, ('code'::character varying)::text, ('cold'::character varying)::text])))
);
CREATE SEQUENCE public.signup_attributions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.signup_attributions_id_seq OWNED BY public.signup_attributions.id;
CREATE TABLE public.solid_cable_messages (
    id bigint NOT NULL,
    channel bytea NOT NULL,
    payload bytea NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    channel_hash bigint NOT NULL
);
CREATE SEQUENCE public.solid_cable_messages_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_cable_messages_id_seq OWNED BY public.solid_cable_messages.id;
CREATE TABLE public.solid_cache_entries (
    id bigint NOT NULL,
    key bytea NOT NULL,
    value bytea NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    key_hash bigint NOT NULL,
    byte_size integer NOT NULL
);
CREATE SEQUENCE public.solid_cache_entries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_cache_entries_id_seq OWNED BY public.solid_cache_entries.id;
CREATE TABLE public.solid_queue_batch_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    batch_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_batch_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_batch_executions_id_seq OWNED BY public.solid_queue_batch_executions.id;
CREATE TABLE public.solid_queue_batches (
    id bigint NOT NULL,
    active_job_batch_id character varying,
    description character varying,
    on_finish text,
    on_success text,
    on_failure text,
    metadata text,
    total_jobs integer DEFAULT 0 NOT NULL,
    completed_jobs integer DEFAULT 0 NOT NULL,
    failed_jobs integer DEFAULT 0 NOT NULL,
    enqueued_at timestamp(6) without time zone,
    finished_at timestamp(6) without time zone,
    failed_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_batches_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_batches_id_seq OWNED BY public.solid_queue_batches.id;
CREATE TABLE public.solid_queue_blocked_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    queue_name character varying NOT NULL,
    priority integer DEFAULT 0 NOT NULL,
    concurrency_key character varying NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_blocked_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_blocked_executions_id_seq OWNED BY public.solid_queue_blocked_executions.id;
CREATE TABLE public.solid_queue_claimed_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    process_id bigint,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_claimed_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_claimed_executions_id_seq OWNED BY public.solid_queue_claimed_executions.id;
CREATE TABLE public.solid_queue_failed_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    error text,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_failed_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_failed_executions_id_seq OWNED BY public.solid_queue_failed_executions.id;
CREATE TABLE public.solid_queue_jobs (
    id bigint NOT NULL,
    queue_name character varying NOT NULL,
    class_name character varying NOT NULL,
    arguments text,
    priority integer DEFAULT 0 NOT NULL,
    active_job_id character varying,
    scheduled_at timestamp(6) without time zone,
    finished_at timestamp(6) without time zone,
    concurrency_key character varying,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    batch_id bigint
);
CREATE SEQUENCE public.solid_queue_jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_jobs_id_seq OWNED BY public.solid_queue_jobs.id;
CREATE TABLE public.solid_queue_pauses (
    id bigint NOT NULL,
    queue_name character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_pauses_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_pauses_id_seq OWNED BY public.solid_queue_pauses.id;
CREATE TABLE public.solid_queue_processes (
    id bigint NOT NULL,
    kind character varying NOT NULL,
    last_heartbeat_at timestamp(6) without time zone NOT NULL,
    supervisor_id bigint,
    pid integer NOT NULL,
    hostname character varying,
    metadata text,
    created_at timestamp(6) without time zone NOT NULL,
    name character varying NOT NULL
);
CREATE SEQUENCE public.solid_queue_processes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_processes_id_seq OWNED BY public.solid_queue_processes.id;
CREATE TABLE public.solid_queue_ready_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    queue_name character varying NOT NULL,
    priority integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_ready_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_ready_executions_id_seq OWNED BY public.solid_queue_ready_executions.id;
CREATE TABLE public.solid_queue_recurring_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    task_key character varying NOT NULL,
    run_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_recurring_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_recurring_executions_id_seq OWNED BY public.solid_queue_recurring_executions.id;
CREATE TABLE public.solid_queue_recurring_tasks (
    id bigint NOT NULL,
    key character varying NOT NULL,
    schedule character varying NOT NULL,
    command character varying(2048),
    class_name character varying,
    arguments text,
    queue_name character varying,
    priority integer DEFAULT 0,
    static boolean DEFAULT true NOT NULL,
    description text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_recurring_tasks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_recurring_tasks_id_seq OWNED BY public.solid_queue_recurring_tasks.id;
CREATE TABLE public.solid_queue_scheduled_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    queue_name character varying NOT NULL,
    priority integer DEFAULT 0 NOT NULL,
    scheduled_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_scheduled_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_scheduled_executions_id_seq OWNED BY public.solid_queue_scheduled_executions.id;
CREATE TABLE public.solid_queue_semaphores (
    id bigint NOT NULL,
    key character varying NOT NULL,
    value integer DEFAULT 1 NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.solid_queue_semaphores_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.solid_queue_semaphores_id_seq OWNED BY public.solid_queue_semaphores.id;
CREATE TABLE public.student_invite_codes (
    id bigint NOT NULL,
    student_id bigint NOT NULL,
    code character varying(8) NOT NULL,
    created_at timestamp(6) without time zone DEFAULT now() NOT NULL,
    CONSTRAINT student_invite_codes_code_format CHECK (((code)::text ~ '^[a-hjkmnp-z2-9]{8}$'::text))
);
CREATE SEQUENCE public.student_invite_codes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.student_invite_codes_id_seq OWNED BY public.student_invite_codes.id;
CREATE TABLE public.study_room_answer_keys (
    id bigint NOT NULL,
    study_room_session_id bigint NOT NULL,
    entries jsonb DEFAULT '{}'::jsonb NOT NULL,
    published_by_id bigint,
    published_by_invitation_id bigint,
    published_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT study_answer_keys_one_author CHECK (((published_by_id IS NOT NULL) <> (published_by_invitation_id IS NOT NULL)))
);
CREATE SEQUENCE public.study_room_answer_keys_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_answer_keys_id_seq OWNED BY public.study_room_answer_keys.id;
CREATE TABLE public.study_room_copies (
    id bigint NOT NULL,
    study_room_session_id bigint NOT NULL,
    student_id bigint NOT NULL,
    answers jsonb DEFAULT '{}'::jsonb NOT NULL,
    revision integer DEFAULT 0 NOT NULL,
    saved_at timestamp(6) without time zone NOT NULL,
    frozen_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT study_copies_revision CHECK ((revision >= 0))
);
CREATE SEQUENCE public.study_room_copies_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_copies_id_seq OWNED BY public.study_room_copies.id;
CREATE TABLE public.study_room_grades (
    id bigint NOT NULL,
    study_room_session_id bigint NOT NULL,
    student_id bigint NOT NULL,
    mark numeric(4,2),
    comment text,
    graded_by_id bigint,
    graded_by_invitation_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    question_points jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT study_grades_content CHECK (((mark IS NOT NULL) OR (comment IS NOT NULL))),
    CONSTRAINT study_grades_mark_range CHECK (((mark IS NULL) OR ((mark >= (0)::numeric) AND (mark <= (20)::numeric)))),
    CONSTRAINT study_grades_one_author CHECK (((graded_by_id IS NOT NULL) <> (graded_by_invitation_id IS NOT NULL))),
    CONSTRAINT study_grades_points_object CHECK ((jsonb_typeof(question_points) = 'object'::text))
);
CREATE SEQUENCE public.study_room_grades_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_grades_id_seq OWNED BY public.study_room_grades.id;
CREATE TABLE public.study_room_mutes (
    id bigint NOT NULL,
    classroom_id bigint NOT NULL,
    student_id bigint NOT NULL,
    teacher_id bigint NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.study_room_mutes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_mutes_id_seq OWNED BY public.study_room_mutes.id;
CREATE TABLE public.study_room_participations (
    id bigint NOT NULL,
    study_room_session_id bigint NOT NULL,
    student_id bigint NOT NULL,
    removed_at timestamp(6) without time zone,
    removed_by_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.study_room_participations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_participations_id_seq OWNED BY public.study_room_participations.id;
CREATE TABLE public.study_room_posts (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    classroom_id bigint,
    private_study_room_id bigint,
    author_id bigint,
    author_invitation_id bigint,
    reply_to_id bigint,
    study_room_session_id bigint,
    hidden_by_id bigint,
    hidden_at timestamp(6) without time zone,
    kind character varying(12) NOT NULL,
    body text NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT study_post_author CHECK ((num_nonnulls(author_id, author_invitation_id) = 1)),
    CONSTRAINT study_post_kind CHECK (((kind)::text = ANY (ARRAY[('message'::character varying)::text, ('announcement'::character varying)::text]))),
    CONSTRAINT study_post_reply_target CHECK ((num_nonnulls(reply_to_id, study_room_session_id) <= 1)),
    CONSTRAINT study_post_room CHECK ((num_nonnulls(classroom_id, private_study_room_id) = 1))
);
CREATE SEQUENCE public.study_room_posts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_posts_id_seq OWNED BY public.study_room_posts.id;
CREATE TABLE public.study_room_reports (
    id bigint NOT NULL,
    study_room_post_id bigint NOT NULL,
    reporter_id bigint NOT NULL,
    resolved_by_id bigint,
    resolved_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.study_room_reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_reports_id_seq OWNED BY public.study_room_reports.id;
CREATE TABLE public.study_room_sessions (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    classroom_id bigint,
    private_study_room_id bigint,
    organizer_id bigint,
    organizer_invitation_id bigint,
    course_id bigint,
    sheet_key character varying(150),
    exercise_public_ids character varying[] DEFAULT '{}'::character varying[] NOT NULL,
    custom_questions jsonb DEFAULT '[]'::jsonb NOT NULL,
    title character varying(120) NOT NULL,
    instructions text DEFAULT ''::text NOT NULL,
    starts_at timestamp(6) without time zone NOT NULL,
    ends_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    closed_at timestamp(6) without time zone,
    CONSTRAINT study_session_organizer CHECK ((num_nonnulls(organizer_id, organizer_invitation_id) = 1)),
    CONSTRAINT study_session_room CHECK ((num_nonnulls(classroom_id, private_study_room_id) = 1)),
    CONSTRAINT study_session_source CHECK ((((course_id IS NULL) AND (sheet_key IS NULL) AND (cardinality(exercise_public_ids) = 0) AND (jsonb_array_length(custom_questions) > 0)) OR ((course_id IS NOT NULL) AND (sheet_key IS NOT NULL) AND (cardinality(exercise_public_ids) > 0) AND (jsonb_array_length(custom_questions) = 0)))),
    CONSTRAINT study_session_times CHECK ((starts_at < ends_at))
);
CREATE SEQUENCE public.study_room_sessions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_sessions_id_seq OWNED BY public.study_room_sessions.id;
CREATE TABLE public.study_room_subjects (
    id bigint NOT NULL,
    study_room_session_id bigint NOT NULL,
    questions jsonb DEFAULT '[]'::jsonb NOT NULL,
    corrections jsonb DEFAULT '{}'::jsonb NOT NULL,
    frozen_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.study_room_subjects_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.study_room_subjects_id_seq OWNED BY public.study_room_subjects.id;
CREATE TABLE public.subjects (
    id bigint NOT NULL,
    course_id bigint NOT NULL,
    "position" integer NOT NULL,
    title character varying(200) NOT NULL,
    notions text NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT subjects_notions_length CHECK (((char_length(btrim(notions)) >= 1) AND (char_length(btrim(notions)) <= 600))),
    CONSTRAINT subjects_title_present CHECK ((char_length(btrim((title)::text)) >= 1))
);
CREATE SEQUENCE public.subjects_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.subjects_id_seq OWNED BY public.subjects.id;
CREATE TABLE public.teacher_classrooms (
    id bigint NOT NULL,
    teacher_id bigint NOT NULL,
    classroom_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.teacher_classrooms_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.teacher_classrooms_id_seq OWNED BY public.teacher_classrooms.id;
CREATE TABLE public.teacher_profiles (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    onboarding_completed_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    referral_token character varying(12) DEFAULT substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12) NOT NULL,
    joined_via character varying NOT NULL,
    CONSTRAINT teacher_profiles_joined_via_values CHECK (((joined_via)::text = ANY (ARRAY[('standard'::character varying)::text, ('colleague'::character varying)::text, ('direction'::character varying)::text, ('team'::character varying)::text, ('code'::character varying)::text]))),
    CONSTRAINT teacher_profiles_referral_token_format CHECK (((referral_token)::text ~ '^[0-9a-f]{12}$'::text))
);
CREATE SEQUENCE public.teacher_profiles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.teacher_profiles_id_seq OWNED BY public.teacher_profiles.id;
CREATE TABLE public.teacher_school_departures (
    id bigint NOT NULL,
    teacher_id bigint NOT NULL,
    school_id bigint NOT NULL,
    detached_by_id bigint NOT NULL,
    detached_at timestamp(6) without time zone NOT NULL,
    reinstated_by_id bigint,
    reinstated_at timestamp(6) without time zone,
    CONSTRAINT teacher_school_departures_reinstated_together CHECK (((reinstated_at IS NULL) = (reinstated_by_id IS NULL)))
);
CREATE SEQUENCE public.teacher_school_departures_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.teacher_school_departures_id_seq OWNED BY public.teacher_school_departures.id;
CREATE TABLE public.teacher_school_materials (
    id bigint NOT NULL,
    teacher_id bigint NOT NULL,
    school_id bigint NOT NULL,
    material_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.teacher_school_materials_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.teacher_school_materials_id_seq OWNED BY public.teacher_school_materials.id;
CREATE TABLE public.teacher_schools (
    id bigint NOT NULL,
    teacher_id bigint NOT NULL,
    school_id bigint NOT NULL,
    "primary" boolean DEFAULT false NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    invite_token character varying(12) DEFAULT substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12) NOT NULL,
    CONSTRAINT teacher_schools_invite_token_format CHECK (((invite_token)::text ~ '^[0-9a-f]{12}$'::text))
);
CREATE SEQUENCE public.teacher_schools_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.teacher_schools_id_seq OWNED BY public.teacher_schools.id;
CREATE TABLE public.totp_credentials (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    secret text NOT NULL,
    confirmed_at timestamp(6) without time zone,
    last_used_step bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);
CREATE SEQUENCE public.totp_credentials_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.totp_credentials_id_seq OWNED BY public.totp_credentials.id;
CREATE TABLE public.users (
    id bigint NOT NULL,
    public_id character varying(14) NOT NULL,
    last_name character varying(50) NOT NULL,
    first_name character varying(80) NOT NULL,
    contact character varying(10),
    gender character varying NOT NULL,
    role character varying NOT NULL,
    team_role character varying,
    pin_digest character varying NOT NULL,
    anonymized_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    app_opened_at timestamp(6) without time zone,
    android_opened_at timestamp(6) without time zone,
    origin_source character varying(24),
    origin_campaign character varying(64),
    origin_visitor_id uuid,
    origin_seen_at timestamp(6) without time zone,
    CONSTRAINT users_contact_format CHECK (((contact)::text ~ '^0[157][0-9]{8}$'::text)),
    CONSTRAINT users_gender_values CHECK (((gender)::text = ANY (ARRAY[('male'::character varying)::text, ('female'::character varying)::text]))),
    CONSTRAINT users_role_values CHECK (((role)::text = ANY (ARRAY[('student'::character varying)::text, ('teacher'::character varying)::text, ('school_admin'::character varying)::text, ('team'::character varying)::text]))),
    CONSTRAINT users_team_role_iff_team CHECK ((((role)::text = 'team'::text) = (team_role IS NOT NULL))),
    CONSTRAINT users_team_role_values CHECK (((team_role)::text = ANY (ARRAY[('admin'::character varying)::text, ('content'::character varying)::text, ('field'::character varying)::text])))
);
CREATE SEQUENCE public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;
ALTER TABLE ONLY public.account_deletion_requests ALTER COLUMN id SET DEFAULT nextval('public.account_deletion_requests_id_seq'::regclass);
ALTER TABLE ONLY public.action_text_rich_texts ALTER COLUMN id SET DEFAULT nextval('public.action_text_rich_texts_id_seq'::regclass);
ALTER TABLE ONLY public.active_storage_attachments ALTER COLUMN id SET DEFAULT nextval('public.active_storage_attachments_id_seq'::regclass);
ALTER TABLE ONLY public.active_storage_blobs ALTER COLUMN id SET DEFAULT nextval('public.active_storage_blobs_id_seq'::regclass);
ALTER TABLE ONLY public.active_storage_variant_records ALTER COLUMN id SET DEFAULT nextval('public.active_storage_variant_records_id_seq'::regclass);
ALTER TABLE ONLY public.analytics_daily_actives ALTER COLUMN id SET DEFAULT nextval('public.analytics_daily_actives_id_seq'::regclass);
ALTER TABLE ONLY public.analytics_daily_counts ALTER COLUMN id SET DEFAULT nextval('public.analytics_daily_counts_id_seq'::regclass);
ALTER TABLE ONLY public.analytics_daily_presences ALTER COLUMN id SET DEFAULT nextval('public.analytics_daily_presences_id_seq'::regclass);
ALTER TABLE ONLY public.analytics_events ALTER COLUMN id SET DEFAULT nextval('public.analytics_events_id_seq'::regclass);
ALTER TABLE ONLY public.analytics_student_facts ALTER COLUMN id SET DEFAULT nextval('public.analytics_student_facts_id_seq'::regclass);
ALTER TABLE ONLY public.analytics_teacher_facts ALTER COLUMN id SET DEFAULT nextval('public.analytics_teacher_facts_id_seq'::regclass);
ALTER TABLE ONLY public.analytics_user_interviews ALTER COLUMN id SET DEFAULT nextval('public.analytics_user_interviews_id_seq'::regclass);
ALTER TABLE ONLY public.analytics_weekly_actives ALTER COLUMN id SET DEFAULT nextval('public.analytics_weekly_actives_id_seq'::regclass);
ALTER TABLE ONLY public.answers ALTER COLUMN id SET DEFAULT nextval('public.answers_id_seq'::regclass);
ALTER TABLE ONLY public.article_images ALTER COLUMN id SET DEFAULT nextval('public.article_images_id_seq'::regclass);
ALTER TABLE ONLY public.articles ALTER COLUMN id SET DEFAULT nextval('public.articles_id_seq'::regclass);
ALTER TABLE ONLY public.audit_events ALTER COLUMN id SET DEFAULT nextval('public.audit_events_id_seq'::regclass);
ALTER TABLE ONLY public.backup_codes ALTER COLUMN id SET DEFAULT nextval('public.backup_codes_id_seq'::regclass);
ALTER TABLE ONLY public.billing_activation_cards ALTER COLUMN id SET DEFAULT nextval('public.billing_activation_cards_id_seq'::regclass);
ALTER TABLE ONLY public.billing_activation_cards ALTER COLUMN serial SET DEFAULT nextval('public.billing_activation_cards_serial_seq'::regclass);
ALTER TABLE ONLY public.billing_card_batches ALTER COLUMN id SET DEFAULT nextval('public.billing_card_batches_id_seq'::regclass);
ALTER TABLE ONLY public.billing_relay_point_schools ALTER COLUMN id SET DEFAULT nextval('public.billing_relay_point_schools_id_seq'::regclass);
ALTER TABLE ONLY public.billing_relay_points ALTER COLUMN id SET DEFAULT nextval('public.billing_relay_points_id_seq'::regclass);
ALTER TABLE ONLY public.billing_remittances ALTER COLUMN id SET DEFAULT nextval('public.billing_remittances_id_seq'::regclass);
ALTER TABLE ONLY public.classroom_assignments ALTER COLUMN id SET DEFAULT nextval('public.classroom_assignments_id_seq'::regclass);
ALTER TABLE ONLY public.classroom_plan_entries ALTER COLUMN id SET DEFAULT nextval('public.classroom_plan_entries_id_seq'::regclass);
ALTER TABLE ONLY public.classroom_session_days ALTER COLUMN id SET DEFAULT nextval('public.classroom_session_days_id_seq'::regclass);
ALTER TABLE ONLY public.classroom_students ALTER COLUMN id SET DEFAULT nextval('public.classroom_students_id_seq'::regclass);
ALTER TABLE ONLY public.classrooms ALTER COLUMN id SET DEFAULT nextval('public.classrooms_id_seq'::regclass);
ALTER TABLE ONLY public.courses ALTER COLUMN id SET DEFAULT nextval('public.courses_id_seq'::regclass);
ALTER TABLE ONLY public.crm_accounts ALTER COLUMN id SET DEFAULT nextval('public.crm_accounts_id_seq'::regclass);
ALTER TABLE ONLY public.crm_contacts ALTER COLUMN id SET DEFAULT nextval('public.crm_contacts_id_seq'::regclass);
ALTER TABLE ONLY public.crm_follow_ups ALTER COLUMN id SET DEFAULT nextval('public.crm_follow_ups_id_seq'::regclass);
ALTER TABLE ONLY public.crm_generations ALTER COLUMN id SET DEFAULT nextval('public.crm_generations_id_seq'::regclass);
ALTER TABLE ONLY public.crm_interactions ALTER COLUMN id SET DEFAULT nextval('public.crm_interactions_id_seq'::regclass);
ALTER TABLE ONLY public.drenas ALTER COLUMN id SET DEFAULT nextval('public.drenas_id_seq'::regclass);
ALTER TABLE ONLY public.essential_reads ALTER COLUMN id SET DEFAULT nextval('public.essential_reads_id_seq'::regclass);
ALTER TABLE ONLY public.essentials ALTER COLUMN id SET DEFAULT nextval('public.essentials_id_seq'::regclass);
ALTER TABLE ONLY public.exercise_badges ALTER COLUMN id SET DEFAULT nextval('public.exercise_badges_id_seq'::regclass);
ALTER TABLE ONLY public.exercise_sessions ALTER COLUMN id SET DEFAULT nextval('public.exercise_sessions_id_seq'::regclass);
ALTER TABLE ONLY public.exercises ALTER COLUMN id SET DEFAULT nextval('public.exercises_id_seq'::regclass);
ALTER TABLE ONLY public.growth_visits ALTER COLUMN id SET DEFAULT nextval('public.growth_visits_id_seq'::regclass);
ALTER TABLE ONLY public.health_samples ALTER COLUMN id SET DEFAULT nextval('public.health_samples_id_seq'::regclass);
ALTER TABLE ONLY public.import_reports ALTER COLUMN id SET DEFAULT nextval('public.import_reports_id_seq'::regclass);
ALTER TABLE ONLY public.invitations ALTER COLUMN id SET DEFAULT nextval('public.invitations_id_seq'::regclass);
ALTER TABLE ONLY public.knowledge_gaps ALTER COLUMN id SET DEFAULT nextval('public.knowledge_gaps_id_seq'::regclass);
ALTER TABLE ONLY public.known_device_accounts ALTER COLUMN id SET DEFAULT nextval('public.known_device_accounts_id_seq'::regclass);
ALTER TABLE ONLY public.known_devices ALTER COLUMN id SET DEFAULT nextval('public.known_devices_id_seq'::regclass);
ALTER TABLE ONLY public.level_series ALTER COLUMN id SET DEFAULT nextval('public.level_series_id_seq'::regclass);
ALTER TABLE ONLY public.levels ALTER COLUMN id SET DEFAULT nextval('public.levels_id_seq'::regclass);
ALTER TABLE ONLY public.login_attempts ALTER COLUMN id SET DEFAULT nextval('public.login_attempts_id_seq'::regclass);
ALTER TABLE ONLY public.materials ALTER COLUMN id SET DEFAULT nextval('public.materials_id_seq'::regclass);
ALTER TABLE ONLY public.message_classrooms ALTER COLUMN id SET DEFAULT nextval('public.message_classrooms_id_seq'::regclass);
ALTER TABLE ONLY public.message_dismissals ALTER COLUMN id SET DEFAULT nextval('public.message_dismissals_id_seq'::regclass);
ALTER TABLE ONLY public.message_illustrations ALTER COLUMN id SET DEFAULT nextval('public.message_illustrations_id_seq'::regclass);
ALTER TABLE ONLY public.messages ALTER COLUMN id SET DEFAULT nextval('public.messages_id_seq'::regclass);
ALTER TABLE ONLY public.offline_pack_deliveries ALTER COLUMN id SET DEFAULT nextval('public.offline_pack_deliveries_id_seq'::regclass);
ALTER TABLE ONLY public.pin_recovery_codes ALTER COLUMN id SET DEFAULT nextval('public.pin_recovery_codes_id_seq'::regclass);
ALTER TABLE ONLY public.private_study_room_invitations ALTER COLUMN id SET DEFAULT nextval('public.private_study_room_invitations_id_seq'::regclass);
ALTER TABLE ONLY public.private_study_room_memberships ALTER COLUMN id SET DEFAULT nextval('public.private_study_room_memberships_id_seq'::regclass);
ALTER TABLE ONLY public.private_study_rooms ALTER COLUMN id SET DEFAULT nextval('public.private_study_rooms_id_seq'::regclass);
ALTER TABLE ONLY public.push_approval_recipients ALTER COLUMN id SET DEFAULT nextval('public.push_approval_recipients_id_seq'::regclass);
ALTER TABLE ONLY public.push_approvals ALTER COLUMN id SET DEFAULT nextval('public.push_approvals_id_seq'::regclass);
ALTER TABLE ONLY public.push_deliveries ALTER COLUMN id SET DEFAULT nextval('public.push_deliveries_id_seq'::regclass);
ALTER TABLE ONLY public.push_motive_setting_changes ALTER COLUMN id SET DEFAULT nextval('public.push_motive_setting_changes_id_seq'::regclass);
ALTER TABLE ONLY public.push_motive_settings ALTER COLUMN id SET DEFAULT nextval('public.push_motive_settings_id_seq'::regclass);
ALTER TABLE ONLY public.push_preferences ALTER COLUMN id SET DEFAULT nextval('public.push_preferences_id_seq'::regclass);
ALTER TABLE ONLY public.push_subscriptions ALTER COLUMN id SET DEFAULT nextval('public.push_subscriptions_id_seq'::regclass);
ALTER TABLE ONLY public.question_attempts ALTER COLUMN id SET DEFAULT nextval('public.question_attempts_id_seq'::regclass);
ALTER TABLE ONLY public.question_images ALTER COLUMN id SET DEFAULT nextval('public.question_images_id_seq'::regclass);
ALTER TABLE ONLY public.questions ALTER COLUMN id SET DEFAULT nextval('public.questions_id_seq'::regclass);
ALTER TABLE ONLY public.referral_shares ALTER COLUMN id SET DEFAULT nextval('public.referral_shares_id_seq'::regclass);
ALTER TABLE ONLY public.referrals ALTER COLUMN id SET DEFAULT nextval('public.referrals_id_seq'::regclass);
ALTER TABLE ONLY public.revision_campaign_contacts ALTER COLUMN id SET DEFAULT nextval('public.revision_campaign_contacts_id_seq'::regclass);
ALTER TABLE ONLY public.revision_campaign_destinations ALTER COLUMN id SET DEFAULT nextval('public.revision_campaign_destinations_id_seq'::regclass);
ALTER TABLE ONLY public.revision_campaigns ALTER COLUMN id SET DEFAULT nextval('public.revision_campaigns_id_seq'::regclass);
ALTER TABLE ONLY public.school_holidays ALTER COLUMN id SET DEFAULT nextval('public.school_holidays_id_seq'::regclass);
ALTER TABLE ONLY public.school_join_requests ALTER COLUMN id SET DEFAULT nextval('public.school_join_requests_id_seq'::regclass);
ALTER TABLE ONLY public.school_staffs ALTER COLUMN id SET DEFAULT nextval('public.school_staffs_id_seq'::regclass);
ALTER TABLE ONLY public.schools ALTER COLUMN id SET DEFAULT nextval('public.schools_id_seq'::regclass);
ALTER TABLE ONLY public.series ALTER COLUMN id SET DEFAULT nextval('public.series_id_seq'::regclass);
ALTER TABLE ONLY public.sessions ALTER COLUMN id SET DEFAULT nextval('public.sessions_id_seq'::regclass);
ALTER TABLE ONLY public.signup_attributions ALTER COLUMN id SET DEFAULT nextval('public.signup_attributions_id_seq'::regclass);
ALTER TABLE ONLY public.solid_cable_messages ALTER COLUMN id SET DEFAULT nextval('public.solid_cable_messages_id_seq'::regclass);
ALTER TABLE ONLY public.solid_cache_entries ALTER COLUMN id SET DEFAULT nextval('public.solid_cache_entries_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_batch_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_batch_executions_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_batches ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_batches_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_blocked_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_blocked_executions_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_claimed_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_claimed_executions_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_failed_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_failed_executions_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_jobs ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_jobs_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_pauses ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_pauses_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_processes ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_processes_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_ready_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_ready_executions_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_recurring_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_recurring_executions_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_recurring_tasks ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_recurring_tasks_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_scheduled_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_scheduled_executions_id_seq'::regclass);
ALTER TABLE ONLY public.solid_queue_semaphores ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_semaphores_id_seq'::regclass);
ALTER TABLE ONLY public.student_invite_codes ALTER COLUMN id SET DEFAULT nextval('public.student_invite_codes_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_answer_keys ALTER COLUMN id SET DEFAULT nextval('public.study_room_answer_keys_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_copies ALTER COLUMN id SET DEFAULT nextval('public.study_room_copies_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_grades ALTER COLUMN id SET DEFAULT nextval('public.study_room_grades_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_mutes ALTER COLUMN id SET DEFAULT nextval('public.study_room_mutes_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_participations ALTER COLUMN id SET DEFAULT nextval('public.study_room_participations_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_posts ALTER COLUMN id SET DEFAULT nextval('public.study_room_posts_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_reports ALTER COLUMN id SET DEFAULT nextval('public.study_room_reports_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_sessions ALTER COLUMN id SET DEFAULT nextval('public.study_room_sessions_id_seq'::regclass);
ALTER TABLE ONLY public.study_room_subjects ALTER COLUMN id SET DEFAULT nextval('public.study_room_subjects_id_seq'::regclass);
ALTER TABLE ONLY public.subjects ALTER COLUMN id SET DEFAULT nextval('public.subjects_id_seq'::regclass);
ALTER TABLE ONLY public.teacher_classrooms ALTER COLUMN id SET DEFAULT nextval('public.teacher_classrooms_id_seq'::regclass);
ALTER TABLE ONLY public.teacher_profiles ALTER COLUMN id SET DEFAULT nextval('public.teacher_profiles_id_seq'::regclass);
ALTER TABLE ONLY public.teacher_school_departures ALTER COLUMN id SET DEFAULT nextval('public.teacher_school_departures_id_seq'::regclass);
ALTER TABLE ONLY public.teacher_school_materials ALTER COLUMN id SET DEFAULT nextval('public.teacher_school_materials_id_seq'::regclass);
ALTER TABLE ONLY public.teacher_schools ALTER COLUMN id SET DEFAULT nextval('public.teacher_schools_id_seq'::regclass);
ALTER TABLE ONLY public.totp_credentials ALTER COLUMN id SET DEFAULT nextval('public.totp_credentials_id_seq'::regclass);
ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);
ALTER TABLE ONLY public.account_deletion_requests
    ADD CONSTRAINT account_deletion_requests_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.action_text_rich_texts
    ADD CONSTRAINT action_text_rich_texts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.active_storage_attachments
    ADD CONSTRAINT active_storage_attachments_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.active_storage_blobs
    ADD CONSTRAINT active_storage_blobs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.active_storage_variant_records
    ADD CONSTRAINT active_storage_variant_records_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.analytics_daily_actives
    ADD CONSTRAINT analytics_daily_actives_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.analytics_daily_counts
    ADD CONSTRAINT analytics_daily_counts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.analytics_daily_presences
    ADD CONSTRAINT analytics_daily_presences_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.analytics_events
    ADD CONSTRAINT analytics_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.analytics_student_facts
    ADD CONSTRAINT analytics_student_facts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.analytics_teacher_facts
    ADD CONSTRAINT analytics_teacher_facts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.analytics_user_interviews
    ADD CONSTRAINT analytics_user_interviews_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.analytics_weekly_actives
    ADD CONSTRAINT analytics_weekly_actives_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.answers
    ADD CONSTRAINT answers_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.ar_internal_metadata
    ADD CONSTRAINT ar_internal_metadata_pkey PRIMARY KEY (key);
ALTER TABLE ONLY public.article_images
    ADD CONSTRAINT article_images_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.articles
    ADD CONSTRAINT articles_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.backup_codes
    ADD CONSTRAINT backup_codes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.billing_activation_cards
    ADD CONSTRAINT billing_activation_cards_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.billing_card_batches
    ADD CONSTRAINT billing_card_batches_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.billing_relay_point_schools
    ADD CONSTRAINT billing_relay_point_schools_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.billing_relay_points
    ADD CONSTRAINT billing_relay_points_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.billing_remittances
    ADD CONSTRAINT billing_remittances_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.classroom_assignments
    ADD CONSTRAINT classroom_assignments_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.classroom_plan_entries
    ADD CONSTRAINT classroom_plan_entries_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.classroom_session_days
    ADD CONSTRAINT classroom_session_days_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.classroom_students
    ADD CONSTRAINT classroom_students_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.classrooms
    ADD CONSTRAINT classrooms_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.crm_accounts
    ADD CONSTRAINT crm_accounts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.crm_contacts
    ADD CONSTRAINT crm_contacts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.crm_follow_ups
    ADD CONSTRAINT crm_follow_ups_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.crm_generations
    ADD CONSTRAINT crm_generations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.crm_interactions
    ADD CONSTRAINT crm_interactions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.drenas
    ADD CONSTRAINT drenas_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.essential_reads
    ADD CONSTRAINT essential_reads_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.essentials
    ADD CONSTRAINT essentials_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.exercise_badges
    ADD CONSTRAINT exercise_badges_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.exercise_sessions
    ADD CONSTRAINT exercise_sessions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.exercises
    ADD CONSTRAINT exercises_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.growth_visits
    ADD CONSTRAINT growth_visits_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.health_samples
    ADD CONSTRAINT health_samples_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.import_reports
    ADD CONSTRAINT import_reports_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT invitations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.knowledge_gaps
    ADD CONSTRAINT knowledge_gaps_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.known_device_accounts
    ADD CONSTRAINT known_device_accounts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.known_devices
    ADD CONSTRAINT known_devices_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.level_series
    ADD CONSTRAINT level_series_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.levels
    ADD CONSTRAINT levels_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.login_attempts
    ADD CONSTRAINT login_attempts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.materials
    ADD CONSTRAINT materials_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.message_classrooms
    ADD CONSTRAINT message_classrooms_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.message_dismissals
    ADD CONSTRAINT message_dismissals_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.message_illustrations
    ADD CONSTRAINT message_illustrations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.offline_pack_deliveries
    ADD CONSTRAINT offline_pack_deliveries_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.pin_recovery_codes
    ADD CONSTRAINT pin_recovery_codes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.private_study_room_invitations
    ADD CONSTRAINT private_study_room_invitations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.private_study_room_memberships
    ADD CONSTRAINT private_study_room_memberships_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.private_study_rooms
    ADD CONSTRAINT private_study_rooms_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.push_approval_recipients
    ADD CONSTRAINT push_approval_recipients_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.push_approvals
    ADD CONSTRAINT push_approvals_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.push_deliveries
    ADD CONSTRAINT push_deliveries_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.push_motive_setting_changes
    ADD CONSTRAINT push_motive_setting_changes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.push_motive_settings
    ADD CONSTRAINT push_motive_settings_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.push_preferences
    ADD CONSTRAINT push_preferences_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.question_attempts
    ADD CONSTRAINT question_attempts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.question_images
    ADD CONSTRAINT question_images_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.referral_shares
    ADD CONSTRAINT referral_shares_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.revision_campaign_contacts
    ADD CONSTRAINT revision_campaign_contacts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.revision_campaign_destinations
    ADD CONSTRAINT revision_campaign_destinations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.revision_campaigns
    ADD CONSTRAINT revision_campaigns_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);
ALTER TABLE ONLY public.school_holidays
    ADD CONSTRAINT school_holidays_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.school_join_requests
    ADD CONSTRAINT school_join_requests_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.school_staffs
    ADD CONSTRAINT school_staffs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.schools
    ADD CONSTRAINT schools_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.series
    ADD CONSTRAINT series_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.signup_attributions
    ADD CONSTRAINT signup_attributions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_cable_messages
    ADD CONSTRAINT solid_cable_messages_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_cache_entries
    ADD CONSTRAINT solid_cache_entries_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_batch_executions
    ADD CONSTRAINT solid_queue_batch_executions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_batches
    ADD CONSTRAINT solid_queue_batches_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_blocked_executions
    ADD CONSTRAINT solid_queue_blocked_executions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_claimed_executions
    ADD CONSTRAINT solid_queue_claimed_executions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_failed_executions
    ADD CONSTRAINT solid_queue_failed_executions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_jobs
    ADD CONSTRAINT solid_queue_jobs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_pauses
    ADD CONSTRAINT solid_queue_pauses_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_processes
    ADD CONSTRAINT solid_queue_processes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_ready_executions
    ADD CONSTRAINT solid_queue_ready_executions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_recurring_executions
    ADD CONSTRAINT solid_queue_recurring_executions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_recurring_tasks
    ADD CONSTRAINT solid_queue_recurring_tasks_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_scheduled_executions
    ADD CONSTRAINT solid_queue_scheduled_executions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.solid_queue_semaphores
    ADD CONSTRAINT solid_queue_semaphores_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.student_invite_codes
    ADD CONSTRAINT student_invite_codes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_answer_keys
    ADD CONSTRAINT study_room_answer_keys_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_copies
    ADD CONSTRAINT study_room_copies_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_grades
    ADD CONSTRAINT study_room_grades_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_mutes
    ADD CONSTRAINT study_room_mutes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_participations
    ADD CONSTRAINT study_room_participations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_posts
    ADD CONSTRAINT study_room_posts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_reports
    ADD CONSTRAINT study_room_reports_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_sessions
    ADD CONSTRAINT study_room_sessions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.study_room_subjects
    ADD CONSTRAINT study_room_subjects_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT subjects_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.teacher_classrooms
    ADD CONSTRAINT teacher_classrooms_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.teacher_profiles
    ADD CONSTRAINT teacher_profiles_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.teacher_school_departures
    ADD CONSTRAINT teacher_school_departures_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.teacher_school_materials
    ADD CONSTRAINT teacher_school_materials_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.teacher_schools
    ADD CONSTRAINT teacher_schools_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.totp_credentials
    ADD CONSTRAINT totp_credentials_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);
CREATE INDEX idx_on_assignable_type_assignable_id_89cda988b0 ON public.classroom_assignments USING btree (assignable_type, assignable_id);
CREATE INDEX index_account_deletion_requests_on_closed_by_id ON public.account_deletion_requests USING btree (closed_by_id);
CREATE INDEX index_account_deletion_requests_on_recorded_by_id ON public.account_deletion_requests USING btree (recorded_by_id);
CREATE INDEX index_account_deletion_requests_on_status_and_requested_on ON public.account_deletion_requests USING btree (status, requested_on);
CREATE INDEX index_account_deletion_requests_on_user_id ON public.account_deletion_requests USING btree (user_id);
CREATE UNIQUE INDEX index_account_deletion_requests_one_pending ON public.account_deletion_requests USING btree (user_id) WHERE ((status)::text = 'pending'::text);
CREATE UNIQUE INDEX index_action_text_rich_texts_uniqueness ON public.action_text_rich_texts USING btree (record_type, record_id, name);
CREATE INDEX index_active_storage_attachments_on_blob_id ON public.active_storage_attachments USING btree (blob_id);
CREATE UNIQUE INDEX index_active_storage_attachments_uniqueness ON public.active_storage_attachments USING btree (record_type, record_id, name, blob_id);
CREATE UNIQUE INDEX index_active_storage_blobs_on_key ON public.active_storage_blobs USING btree (key);
CREATE UNIQUE INDEX index_active_storage_variant_records_uniqueness ON public.active_storage_variant_records USING btree (blob_id, variation_digest);
CREATE INDEX index_analytics_daily_actives_on_all_schools_and_role_and_day ON public.analytics_daily_actives USING btree (all_schools, role, day);
CREATE UNIQUE INDEX index_analytics_daily_actives_on_key ON public.analytics_daily_actives USING btree (day, role, school_id, all_schools) NULLS NOT DISTINCT;
CREATE INDEX index_analytics_daily_actives_on_school_id_and_role_and_day ON public.analytics_daily_actives USING btree (school_id, role, day);
CREATE UNIQUE INDEX index_analytics_daily_counts_on_key ON public.analytics_daily_counts USING btree (day, name, role, school_id, classroom_id, source) NULLS NOT DISTINCT;
CREATE INDEX index_analytics_daily_counts_on_name_and_day ON public.analytics_daily_counts USING btree (name, day);
CREATE INDEX index_analytics_daily_presences_on_day ON public.analytics_daily_presences USING btree (day);
CREATE UNIQUE INDEX index_analytics_daily_presences_on_user_id_and_day ON public.analytics_daily_presences USING btree (user_id, day);
CREATE UNIQUE INDEX index_analytics_events_on_name_and_dedup_key ON public.analytics_events USING btree (name, dedup_key) WHERE (dedup_key IS NOT NULL);
CREATE INDEX index_analytics_events_on_name_and_occurred_on ON public.analytics_events USING btree (name, occurred_on);
CREATE INDEX index_analytics_events_on_occurred_at ON public.analytics_events USING brin (occurred_at);
CREATE INDEX index_analytics_events_on_user_id_and_name_and_occurred_on ON public.analytics_events USING btree (user_id, name, occurred_on) WHERE (user_id IS NOT NULL);
CREATE INDEX index_analytics_events_revision_visitor ON public.analytics_events USING btree (visitor_id, occurred_at, id) WHERE ((name)::text = 'revision_sheet_opened'::text);
CREATE INDEX index_analytics_events_school_admin_on_day ON public.analytics_events USING btree (occurred_on, user_id) WHERE ((role)::text = 'school_admin'::text);
CREATE INDEX index_analytics_student_facts_on_school_id_and_signed_up_on ON public.analytics_student_facts USING btree (school_id, signed_up_on);
CREATE INDEX index_analytics_student_facts_on_signed_up_on ON public.analytics_student_facts USING btree (signed_up_on);
CREATE UNIQUE INDEX index_analytics_student_facts_on_user_id ON public.analytics_student_facts USING btree (user_id);
CREATE INDEX index_analytics_teacher_facts_on_school_id_and_signed_up_on ON public.analytics_teacher_facts USING btree (school_id, signed_up_on);
CREATE INDEX index_analytics_teacher_facts_on_signed_up_on ON public.analytics_teacher_facts USING btree (signed_up_on);
CREATE UNIQUE INDEX index_analytics_teacher_facts_on_user_id ON public.analytics_teacher_facts USING btree (user_id);
CREATE INDEX index_analytics_user_interviews_on_updated_by_id ON public.analytics_user_interviews USING btree (updated_by_id);
CREATE UNIQUE INDEX index_analytics_user_interviews_on_user_id ON public.analytics_user_interviews USING btree (user_id);
CREATE UNIQUE INDEX index_analytics_weekly_actives_on_key ON public.analytics_weekly_actives USING btree (week_start, role, user_id, school_id, classroom_id) NULLS NOT DISTINCT;
CREATE INDEX index_analytics_weekly_actives_on_role_and_user_id ON public.analytics_weekly_actives USING btree (role, user_id);
CREATE INDEX index_analytics_weekly_actives_on_week_start_and_role ON public.analytics_weekly_actives USING btree (week_start, role);
CREATE UNIQUE INDEX index_answers_on_question_id_and_position ON public.answers USING btree (question_id, "position");
CREATE INDEX index_article_images_on_article_id ON public.article_images USING btree (article_id);
CREATE UNIQUE INDEX index_article_images_on_public_id ON public.article_images USING btree (public_id);
CREATE INDEX index_articles_on_author_id ON public.articles USING btree (author_id);
CREATE UNIQUE INDEX index_articles_on_public_id ON public.articles USING btree (public_id);
CREATE UNIQUE INDEX index_articles_on_slug ON public.articles USING btree (slug);
CREATE INDEX index_articles_published ON public.articles USING btree (published_at DESC, id DESC) WHERE ((status)::text = 'published'::text);
CREATE INDEX index_audit_events_on_actor_id_and_created_at ON public.audit_events USING btree (actor_id, created_at);
CREATE INDEX index_audit_events_on_subject_type_and_subject_id ON public.audit_events USING btree (subject_type, subject_id);
CREATE INDEX index_audit_events_with_ip_on_created_at ON public.audit_events USING btree (created_at) WHERE (ip_address IS NOT NULL);
CREATE INDEX index_backup_codes_on_user_id ON public.backup_codes USING btree (user_id) WHERE (used_at IS NULL);
CREATE INDEX index_billing_activation_cards_on_batch_id ON public.billing_activation_cards USING btree (batch_id);
CREATE INDEX index_billing_activation_cards_on_cancelled_by_id ON public.billing_activation_cards USING btree (cancelled_by_id);
CREATE UNIQUE INDEX index_billing_activation_cards_on_code ON public.billing_activation_cards USING btree (code);
CREATE UNIQUE INDEX index_billing_activation_cards_on_public_id ON public.billing_activation_cards USING btree (public_id);
CREATE INDEX index_billing_activation_cards_on_relay_point_id ON public.billing_activation_cards USING btree (relay_point_id);
CREATE INDEX index_billing_activation_cards_on_relay_point_id_and_state ON public.billing_activation_cards USING btree (relay_point_id, state);
CREATE INDEX index_billing_activation_cards_on_school_id ON public.billing_activation_cards USING btree (school_id);
CREATE UNIQUE INDEX index_billing_activation_cards_on_serial ON public.billing_activation_cards USING btree (serial);
CREATE INDEX index_billing_activation_cards_on_student_id ON public.billing_activation_cards USING btree (student_id);
CREATE UNIQUE INDEX index_billing_activation_cards_one_subscription_per_year ON public.billing_activation_cards USING btree (student_id, valid_until) WHERE ((state)::text = 'activated'::text);
CREATE INDEX index_billing_card_batches_on_created_by_id ON public.billing_card_batches USING btree (created_by_id);
CREATE UNIQUE INDEX index_billing_card_batches_on_public_id ON public.billing_card_batches USING btree (public_id);
CREATE INDEX index_billing_card_batches_on_relay_point_id ON public.billing_card_batches USING btree (relay_point_id);
CREATE UNIQUE INDEX index_billing_relay_point_schools_on_pair ON public.billing_relay_point_schools USING btree (relay_point_id, school_id);
CREATE INDEX index_billing_relay_point_schools_on_school_id ON public.billing_relay_point_schools USING btree (school_id);
CREATE UNIQUE INDEX index_billing_relay_points_on_public_id ON public.billing_relay_points USING btree (public_id);
CREATE UNIQUE INDEX index_billing_remittances_on_public_id ON public.billing_remittances USING btree (public_id);
CREATE INDEX index_billing_remittances_on_recorded_by_id ON public.billing_remittances USING btree (recorded_by_id);
CREATE INDEX index_billing_remittances_on_relay_point_id ON public.billing_remittances USING btree (relay_point_id);
CREATE INDEX index_classroom_assignments_on_archived_by_id ON public.classroom_assignments USING btree (archived_by_id);
CREATE INDEX index_classroom_assignments_on_assigned_at ON public.classroom_assignments USING btree (assigned_at);
CREATE INDEX index_classroom_assignments_on_assigned_by_id ON public.classroom_assignments USING btree (assigned_by_id);
CREATE INDEX index_classroom_assignments_on_classroom_and_batch ON public.classroom_assignments USING btree (classroom_id, batch_public_id);
CREATE INDEX index_classroom_assignments_on_classroom_id ON public.classroom_assignments USING btree (classroom_id);
CREATE UNIQUE INDEX index_classroom_assignments_on_public_id ON public.classroom_assignments USING btree (public_id);
CREATE UNIQUE INDEX index_classroom_assignments_one_active ON public.classroom_assignments USING btree (classroom_id, assignable_type, assignable_id) WHERE ((status)::text = 'active'::text);
CREATE UNIQUE INDEX index_classroom_plan_entries_on_level ON public.classroom_plan_entries USING btree (school_type, level_id) WHERE (series_id IS NULL);
CREATE UNIQUE INDEX index_classroom_plan_entries_on_pair ON public.classroom_plan_entries USING btree (school_type, level_id, series_id) WHERE (series_id IS NOT NULL);
CREATE INDEX index_classroom_plan_entries_on_series_id ON public.classroom_plan_entries USING btree (series_id);
CREATE INDEX index_classroom_session_days_on_classroom_id ON public.classroom_session_days USING btree (classroom_id);
CREATE UNIQUE INDEX index_classroom_session_days_unique ON public.classroom_session_days USING btree (teacher_id, classroom_id, weekday);
CREATE UNIQUE INDEX index_classroom_students_on_classroom_id_and_student_id ON public.classroom_students USING btree (classroom_id, student_id);
CREATE INDEX index_classroom_students_on_removed_by_id ON public.classroom_students USING btree (removed_by_id) WHERE (removed_by_id IS NOT NULL);
CREATE INDEX index_classroom_students_on_student_id ON public.classroom_students USING btree (student_id);
CREATE UNIQUE INDEX index_classroom_students_one_active_primary ON public.classroom_students USING btree (student_id) WHERE ("primary" AND (left_at IS NULL));
CREATE UNIQUE INDEX index_classrooms_on_join_code ON public.classrooms USING btree (join_code);
CREATE INDEX index_classrooms_on_level_id ON public.classrooms USING btree (level_id);
CREATE UNIQUE INDEX index_classrooms_on_link_token ON public.classrooms USING btree (link_token);
CREATE UNIQUE INDEX index_classrooms_on_public_id ON public.classrooms USING btree (public_id);
CREATE UNIQUE INDEX index_classrooms_on_school_id_and_school_year_and_name ON public.classrooms USING btree (school_id, school_year, name);
CREATE INDEX index_classrooms_on_series_id ON public.classrooms USING btree (series_id);
CREATE INDEX index_courses_on_author_id ON public.courses USING btree (author_id);
CREATE INDEX index_courses_on_material_id ON public.courses USING btree (material_id);
CREATE INDEX index_courses_on_series_id ON public.courses USING btree (series_id);
CREATE UNIQUE INDEX index_courses_on_slug ON public.courses USING btree (slug);
CREATE INDEX index_courses_on_status ON public.courses USING btree (status);
CREATE UNIQUE INDEX index_courses_unique_with_series ON public.courses USING btree (level_id, material_id, series_id, name) WHERE (series_id IS NOT NULL);
CREATE UNIQUE INDEX index_courses_unique_without_series ON public.courses USING btree (level_id, material_id, name) WHERE (series_id IS NULL);
CREATE INDEX index_crm_accounts_on_owner_id ON public.crm_accounts USING btree (owner_id);
CREATE UNIQUE INDEX index_crm_accounts_on_school_id ON public.crm_accounts USING btree (school_id);
CREATE INDEX index_crm_contacts_on_created_by_id ON public.crm_contacts USING btree (created_by_id);
CREATE UNIQUE INDEX index_crm_contacts_on_public_id ON public.crm_contacts USING btree (public_id);
CREATE INDEX index_crm_contacts_on_school_and_archived ON public.crm_contacts USING btree (school_id, archived_at);
CREATE INDEX index_crm_contacts_on_school_id ON public.crm_contacts USING btree (school_id);
CREATE INDEX index_crm_follow_ups_on_assignee_id ON public.crm_follow_ups USING btree (assignee_id);
CREATE INDEX index_crm_follow_ups_on_assignee_status_due ON public.crm_follow_ups USING btree (assignee_id, status, due_on);
CREATE INDEX index_crm_follow_ups_on_created_by_id ON public.crm_follow_ups USING btree (created_by_id);
CREATE INDEX index_crm_follow_ups_on_done_by_id ON public.crm_follow_ups USING btree (done_by_id);
CREATE INDEX index_crm_follow_ups_on_interaction_id ON public.crm_follow_ups USING btree (interaction_id);
CREATE UNIQUE INDEX index_crm_follow_ups_on_public_id ON public.crm_follow_ups USING btree (public_id);
CREATE INDEX index_crm_follow_ups_on_school_id ON public.crm_follow_ups USING btree (school_id);
CREATE INDEX index_crm_generations_on_follow_up_id ON public.crm_generations USING btree (follow_up_id);
CREATE UNIQUE INDEX index_crm_generations_on_public_id ON public.crm_generations USING btree (public_id);
CREATE INDEX index_crm_generations_on_requested_by_id ON public.crm_generations USING btree (requested_by_id);
CREATE INDEX index_crm_generations_on_school_id ON public.crm_generations USING btree (school_id);
CREATE INDEX index_crm_generations_on_school_kind_created ON public.crm_generations USING btree (school_id, kind, created_at);
CREATE UNIQUE INDEX index_crm_generations_one_pending ON public.crm_generations USING btree (school_id, kind) WHERE ((status)::text = 'pending'::text);
CREATE INDEX index_crm_interactions_on_author_id ON public.crm_interactions USING btree (author_id);
CREATE INDEX index_crm_interactions_on_contact_id ON public.crm_interactions USING btree (contact_id);
CREATE UNIQUE INDEX index_crm_interactions_on_public_id ON public.crm_interactions USING btree (public_id);
CREATE INDEX index_crm_interactions_on_school_and_occurred_at ON public.crm_interactions USING btree (school_id, occurred_at);
CREATE INDEX index_crm_interactions_on_school_id ON public.crm_interactions USING btree (school_id);
CREATE UNIQUE INDEX index_drenas_on_name ON public.drenas USING btree (name);
CREATE UNIQUE INDEX index_drenas_on_public_id ON public.drenas USING btree (public_id);
CREATE UNIQUE INDEX index_drenas_on_slug ON public.drenas USING btree (slug);
CREATE INDEX index_essential_reads_on_essential_id ON public.essential_reads USING btree (essential_id);
CREATE UNIQUE INDEX index_essential_reads_on_student_id_and_essential_id ON public.essential_reads USING btree (student_id, essential_id);
CREATE INDEX index_essential_reads_on_student_id_and_last_read_at ON public.essential_reads USING btree (student_id, last_read_at);
CREATE INDEX index_essentials_on_author_id ON public.essentials USING btree (author_id);
CREATE UNIQUE INDEX index_essentials_on_course_id_and_name ON public.essentials USING btree (course_id, name);
CREATE UNIQUE INDEX index_essentials_on_course_id_and_position ON public.essentials USING btree (course_id, "position");
CREATE UNIQUE INDEX index_essentials_on_slug ON public.essentials USING btree (slug);
CREATE INDEX index_essentials_on_status ON public.essentials USING btree (status);
CREATE INDEX index_exercise_badges_on_exercise_id ON public.exercise_badges USING btree (exercise_id);
CREATE INDEX index_exercise_badges_on_exercise_session_id ON public.exercise_badges USING btree (exercise_session_id);
CREATE UNIQUE INDEX index_exercise_badges_on_student_id_and_exercise_id ON public.exercise_badges USING btree (student_id, exercise_id);
CREATE INDEX index_exercise_sessions_completed_on_completed_at ON public.exercise_sessions USING btree (completed_at) INCLUDE (student_id, score_percent) WHERE ((status)::text = 'completed'::text);
CREATE INDEX index_exercise_sessions_handed_in ON public.exercise_sessions USING btree (classroom_assignment_id, student_id) INCLUDE (score_percent) WHERE ((status)::text = 'completed'::text);
CREATE INDEX index_exercise_sessions_on_classroom_assignment_id ON public.exercise_sessions USING btree (classroom_assignment_id);
CREATE INDEX index_exercise_sessions_on_exercise_id ON public.exercise_sessions USING btree (exercise_id);
CREATE INDEX index_exercise_sessions_on_knowledge_gap_id ON public.exercise_sessions USING btree (knowledge_gap_id);
CREATE UNIQUE INDEX index_exercise_sessions_on_public_id ON public.exercise_sessions USING btree (public_id);
CREATE INDEX index_exercise_sessions_on_started_at_and_student_id ON public.exercise_sessions USING btree (started_at, student_id);
CREATE UNIQUE INDEX index_exercise_sessions_on_student_and_client_copy ON public.exercise_sessions USING btree (student_id, client_copy_id);
CREATE INDEX index_exercise_sessions_on_student_id_and_completed_at ON public.exercise_sessions USING btree (student_id, completed_at);
CREATE UNIQUE INDEX index_exercise_sessions_one_started ON public.exercise_sessions USING btree (student_id, exercise_id) WHERE ((status)::text = 'started'::text);
CREATE INDEX index_exercises_on_author_id ON public.exercises USING btree (author_id);
CREATE INDEX index_exercises_on_course_id ON public.exercises USING btree (course_id);
CREATE UNIQUE INDEX index_exercises_on_course_id_and_position ON public.exercises USING btree (course_id, "position");
CREATE INDEX index_exercises_on_essential_id_and_status ON public.exercises USING btree (essential_id, status);
CREATE UNIQUE INDEX index_exercises_on_public_id ON public.exercises USING btree (public_id);
CREATE INDEX index_exercises_on_status ON public.exercises USING btree (status);
CREATE INDEX index_exercises_on_subject_id ON public.exercises USING btree (subject_id);
CREATE INDEX index_growth_visits_on_created_at ON public.growth_visits USING btree (created_at);
CREATE UNIQUE INDEX index_growth_visits_on_student_id ON public.growth_visits USING btree (student_id);
CREATE UNIQUE INDEX index_health_samples_on_hour_and_kind_and_key ON public.health_samples USING btree (hour, kind, key);
CREATE INDEX index_health_samples_on_kind_and_hour ON public.health_samples USING btree (kind, hour);
CREATE INDEX index_import_reports_on_imported_by_id ON public.import_reports USING btree (imported_by_id);
CREATE INDEX index_import_reports_on_kind_and_created_at ON public.import_reports USING btree (kind, created_at);
CREATE UNIQUE INDEX index_import_reports_on_public_id ON public.import_reports USING btree (public_id);
CREATE UNIQUE INDEX index_import_reports_one_running_per_kind ON public.import_reports USING btree (kind) WHERE ((status)::text = ANY (ARRAY[('queued'::character varying)::text, ('validating'::character varying)::text, ('importing'::character varying)::text]));
CREATE INDEX index_invitations_on_accepted_user_id ON public.invitations USING btree (accepted_user_id);
CREATE INDEX index_invitations_on_invited_by_id ON public.invitations USING btree (invited_by_id);
CREATE INDEX index_invitations_on_school_id ON public.invitations USING btree (school_id);
CREATE UNIQUE INDEX index_invitations_on_token_digest ON public.invitations USING btree (token_digest);
CREATE UNIQUE INDEX index_invitations_one_pending ON public.invitations USING btree (kind, contact) WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL));
CREATE INDEX index_knowledge_gaps_on_essential_id ON public.knowledge_gaps USING btree (essential_id);
CREATE UNIQUE INDEX index_knowledge_gaps_on_public_id ON public.knowledge_gaps USING btree (public_id);
CREATE INDEX index_knowledge_gaps_on_resolved_by_session_id ON public.knowledge_gaps USING btree (resolved_by_session_id);
CREATE INDEX index_knowledge_gaps_on_source_session_id ON public.knowledge_gaps USING btree (source_session_id);
CREATE UNIQUE INDEX index_knowledge_gaps_one_pending ON public.knowledge_gaps USING btree (student_id, essential_id) WHERE ((status)::text = 'pending'::text);
CREATE UNIQUE INDEX index_known_device_accounts_on_known_device_id_and_user_id ON public.known_device_accounts USING btree (known_device_id, user_id);
CREATE INDEX index_known_device_accounts_on_last_used_at ON public.known_device_accounts USING btree (last_used_at);
CREATE UNIQUE INDEX index_known_device_accounts_on_public_id ON public.known_device_accounts USING btree (public_id);
CREATE INDEX index_known_device_accounts_on_user_id ON public.known_device_accounts USING btree (user_id);
CREATE UNIQUE INDEX index_known_devices_on_token_digest ON public.known_devices USING btree (token_digest);
CREATE UNIQUE INDEX index_level_series_on_level_id_and_series_id ON public.level_series USING btree (level_id, series_id);
CREATE INDEX index_level_series_on_series_id ON public.level_series USING btree (series_id);
CREATE UNIQUE INDEX index_levels_on_name ON public.levels USING btree (name);
CREATE UNIQUE INDEX index_levels_on_position ON public.levels USING btree ("position");
CREATE UNIQUE INDEX index_levels_on_slug ON public.levels USING btree (slug);
CREATE INDEX index_login_attempts_on_contact_and_created_at ON public.login_attempts USING btree (contact, created_at);
CREATE INDEX index_login_attempts_on_user_id ON public.login_attempts USING btree (user_id);
CREATE UNIQUE INDEX index_materials_on_name ON public.materials USING btree (name);
CREATE UNIQUE INDEX index_materials_on_shortname ON public.materials USING btree (shortname);
CREATE UNIQUE INDEX index_materials_on_slug ON public.materials USING btree (slug);
CREATE INDEX index_message_classrooms_on_classroom_id ON public.message_classrooms USING btree (classroom_id);
CREATE UNIQUE INDEX index_message_classrooms_on_message_id_and_classroom_id ON public.message_classrooms USING btree (message_id, classroom_id);
CREATE UNIQUE INDEX index_message_dismissals_on_message_id_and_user_id ON public.message_dismissals USING btree (message_id, user_id);
CREATE INDEX index_message_dismissals_on_user_id ON public.message_dismissals USING btree (user_id);
CREATE INDEX index_message_illustrations_on_created_by_id ON public.message_illustrations USING btree (created_by_id);
CREATE UNIQUE INDEX index_message_illustrations_on_public_id ON public.message_illustrations USING btree (public_id);
CREATE INDEX index_messages_on_author_id_and_created_at ON public.messages USING btree (author_id, created_at);
CREATE INDEX index_messages_on_illustration_id ON public.messages USING btree (illustration_id);
CREATE UNIQUE INDEX index_messages_on_public_id ON public.messages USING btree (public_id);
CREATE INDEX index_messages_on_school_id ON public.messages USING btree (school_id);
CREATE INDEX index_messages_on_status_and_published_at ON public.messages USING btree (status, published_at);
CREATE INDEX index_offline_pack_deliveries_on_exercise_id ON public.offline_pack_deliveries USING btree (exercise_id);
CREATE UNIQUE INDEX index_offline_pack_deliveries_on_student_and_exercise ON public.offline_pack_deliveries USING btree (student_id, exercise_id);
CREATE INDEX index_pin_recovery_codes_on_issued_by_id ON public.pin_recovery_codes USING btree (issued_by_id);
CREATE UNIQUE INDEX index_pin_recovery_codes_one_active ON public.pin_recovery_codes USING btree (user_id) WHERE ((used_at IS NULL) AND (revoked_at IS NULL));
CREATE UNIQUE INDEX index_private_study_room_invitations_on_code_digest ON public.private_study_room_invitations USING btree (code_digest);
CREATE INDEX index_private_study_room_invitations_on_private_study_room_id ON public.private_study_room_invitations USING btree (private_study_room_id);
CREATE UNIQUE INDEX index_private_study_room_invitations_on_public_id ON public.private_study_room_invitations USING btree (public_id);
CREATE INDEX index_private_study_room_memberships_on_student_id ON public.private_study_room_memberships USING btree (student_id);
CREATE INDEX index_private_study_rooms_on_owner_id ON public.private_study_rooms USING btree (owner_id);
CREATE UNIQUE INDEX index_private_study_rooms_on_public_id ON public.private_study_rooms USING btree (public_id);
CREATE INDEX index_push_approval_recipients_on_user_id ON public.push_approval_recipients USING btree (user_id);
CREATE UNIQUE INDEX index_push_approval_recipients_unique ON public.push_approval_recipients USING btree (push_approval_id, user_id, object_key);
CREATE INDEX index_push_approvals_on_approved_by_id ON public.push_approvals USING btree (approved_by_id);
CREATE UNIQUE INDEX index_push_approvals_on_on_date_and_motive ON public.push_approvals USING btree (on_date, motive);
CREATE INDEX index_push_deliveries_on_sent_at ON public.push_deliveries USING btree (sent_at);
CREATE INDEX index_push_deliveries_on_user_id_and_sent_at ON public.push_deliveries USING btree (user_id, sent_at);
CREATE UNIQUE INDEX index_push_deliveries_on_user_motive_object ON public.push_deliveries USING btree (user_id, motive, object_key);
CREATE INDEX index_push_motive_setting_changes_on_changed_at ON public.push_motive_setting_changes USING btree (changed_at);
CREATE INDEX index_push_motive_setting_changes_on_changed_by_id ON public.push_motive_setting_changes USING btree (changed_by_id);
CREATE UNIQUE INDEX index_push_motive_settings_on_motive ON public.push_motive_settings USING btree (motive);
CREATE INDEX index_push_motive_settings_on_updated_by_id ON public.push_motive_settings USING btree (updated_by_id);
CREATE UNIQUE INDEX index_push_preferences_on_user_id ON public.push_preferences USING btree (user_id);
CREATE UNIQUE INDEX index_push_subscriptions_on_endpoint ON public.push_subscriptions USING btree (endpoint);
CREATE INDEX index_push_subscriptions_on_session_id ON public.push_subscriptions USING btree (session_id);
CREATE INDEX index_push_subscriptions_on_user_id ON public.push_subscriptions USING btree (user_id);
CREATE UNIQUE INDEX index_question_attempts_on_exercise_session_id_and_question_id ON public.question_attempts USING btree (exercise_session_id, question_id);
CREATE INDEX index_question_attempts_on_question_id ON public.question_attempts USING btree (question_id);
CREATE UNIQUE INDEX index_question_images_on_public_id ON public.question_images USING btree (public_id);
CREATE UNIQUE INDEX index_question_images_on_question_id ON public.question_images USING btree (question_id) WHERE (question_id IS NOT NULL);
CREATE UNIQUE INDEX index_questions_on_exercise_id_and_position ON public.questions USING btree (exercise_id, "position");
CREATE INDEX index_referral_shares_on_created_at ON public.referral_shares USING btree (created_at);
CREATE INDEX index_referral_shares_on_user_id_and_created_at ON public.referral_shares USING btree (user_id, created_at);
CREATE INDEX index_referrals_on_created_at ON public.referrals USING btree (created_at);
CREATE UNIQUE INDEX index_referrals_on_referee_id ON public.referrals USING btree (referee_id);
CREATE INDEX index_referrals_on_referrer_id ON public.referrals USING btree (referrer_id);
CREATE INDEX index_referrals_on_school_id ON public.referrals USING btree (school_id);
CREATE UNIQUE INDEX index_revision_campaign_contacts_on_campaign_and_phone ON public.revision_campaign_contacts USING btree (revision_campaign_id, phone);
CREATE INDEX index_revision_campaign_destinations_on_author_id ON public.revision_campaign_destinations USING btree (author_id);
CREATE INDEX index_revision_campaign_destinations_on_campaign ON public.revision_campaign_destinations USING btree (revision_campaign_id, id);
CREATE UNIQUE INDEX index_revision_campaign_destinations_on_public_id ON public.revision_campaign_destinations USING btree (public_id);
CREATE INDEX index_revision_campaigns_on_author_id ON public.revision_campaigns USING btree (author_id);
CREATE INDEX index_revision_campaigns_on_essential_id ON public.revision_campaigns USING btree (essential_id);
CREATE UNIQUE INDEX index_revision_campaigns_on_public_id ON public.revision_campaigns USING btree (public_id);
CREATE UNIQUE INDEX index_revision_campaigns_on_short_path ON public.revision_campaigns USING btree (short_path);
CREATE UNIQUE INDEX index_school_holidays_on_public_id ON public.school_holidays USING btree (public_id);
CREATE INDEX index_school_holidays_on_starts_on ON public.school_holidays USING btree (starts_on);
CREATE INDEX index_school_join_requests_on_decided_by_id ON public.school_join_requests USING btree (decided_by_id);
CREATE UNIQUE INDEX index_school_join_requests_on_public_id ON public.school_join_requests USING btree (public_id);
CREATE INDEX index_school_join_requests_on_school_id_and_status ON public.school_join_requests USING btree (school_id, status);
CREATE UNIQUE INDEX index_school_join_requests_on_teacher_id ON public.school_join_requests USING btree (teacher_id);
CREATE INDEX index_school_staffs_on_archived_at ON public.school_staffs USING btree (archived_at) WHERE (archived_at IS NOT NULL);
CREATE INDEX index_school_staffs_on_archived_by_id ON public.school_staffs USING btree (archived_by_id);
CREATE INDEX index_school_staffs_on_invited_by_id ON public.school_staffs USING btree (invited_by_id);
CREATE INDEX index_school_staffs_on_school_id ON public.school_staffs USING btree (school_id);
CREATE INDEX index_school_staffs_on_school_id_and_joined_via ON public.school_staffs USING btree (school_id, joined_via) WHERE (archived_at IS NULL);
CREATE UNIQUE INDEX index_school_staffs_on_user_id ON public.school_staffs USING btree (user_id);
CREATE UNIQUE INDEX index_school_staffs_one_active_head ON public.school_staffs USING btree (school_id) WHERE ((("position")::text = 'head'::text) AND (archived_at IS NULL));
CREATE UNIQUE INDEX index_schools_on_direction_invite_token ON public.schools USING btree (direction_invite_token);
CREATE INDEX index_schools_on_drena_id ON public.schools USING btree (drena_id);
CREATE UNIQUE INDEX index_schools_on_drena_id_and_name ON public.schools USING btree (drena_id, name);
CREATE UNIQUE INDEX index_schools_on_national_code ON public.schools USING btree (national_code) WHERE (national_code IS NOT NULL);
CREATE INDEX index_schools_on_national_code_trigram ON public.schools USING gin (national_code public.gin_trgm_ops);
CREATE UNIQUE INDEX index_schools_on_public_id ON public.schools USING btree (public_id);
CREATE UNIQUE INDEX index_schools_on_school_code ON public.schools USING btree (school_code);
CREATE INDEX index_schools_on_searchable_name ON public.schools USING gin (translate(lower((name)::text), 'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ'::text, 'aaaceeeeiioouuuyaaaceeeeiioouuuy'::text) public.gin_trgm_ops);
CREATE INDEX index_schools_on_searchable_sigle ON public.schools USING gin (translate(lower((sigle)::text), 'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ'::text, 'aaaceeeeiioouuuyaaaceeeeiioouuuy'::text) public.gin_trgm_ops);
CREATE UNIQUE INDEX index_schools_on_team_invite_token ON public.schools USING btree (team_invite_token);
CREATE UNIQUE INDEX index_series_on_name ON public.series USING btree (name);
CREATE UNIQUE INDEX index_series_on_slug ON public.series USING btree (slug);
CREATE UNIQUE INDEX index_sessions_on_token_digest ON public.sessions USING btree (token_digest);
CREATE INDEX index_sessions_on_user_id ON public.sessions USING btree (user_id);
CREATE INDEX index_signup_attributions_on_classroom_id ON public.signup_attributions USING btree (classroom_id);
CREATE INDEX index_signup_attributions_on_created_at ON public.signup_attributions USING btree (created_at);
CREATE INDEX index_signup_attributions_on_inviter_id ON public.signup_attributions USING btree (inviter_id) WHERE (inviter_id IS NOT NULL);
CREATE UNIQUE INDEX index_signup_attributions_on_student_id ON public.signup_attributions USING btree (student_id);
CREATE INDEX index_solid_cable_messages_on_channel ON public.solid_cable_messages USING btree (channel);
CREATE INDEX index_solid_cable_messages_on_channel_hash ON public.solid_cable_messages USING btree (channel_hash);
CREATE INDEX index_solid_cable_messages_on_created_at ON public.solid_cable_messages USING btree (created_at);
CREATE INDEX index_solid_cache_entries_on_byte_size ON public.solid_cache_entries USING btree (byte_size);
CREATE UNIQUE INDEX index_solid_cache_entries_on_key_hash ON public.solid_cache_entries USING btree (key_hash);
CREATE INDEX index_solid_cache_entries_on_key_hash_and_byte_size ON public.solid_cache_entries USING btree (key_hash, byte_size);
CREATE INDEX index_solid_queue_batch_executions_on_batch_id ON public.solid_queue_batch_executions USING btree (batch_id);
CREATE UNIQUE INDEX index_solid_queue_batch_executions_on_job_id ON public.solid_queue_batch_executions USING btree (job_id);
CREATE UNIQUE INDEX index_solid_queue_batches_on_active_job_batch_id ON public.solid_queue_batches USING btree (active_job_batch_id);
CREATE INDEX index_solid_queue_batches_on_finished_at ON public.solid_queue_batches USING btree (finished_at);
CREATE INDEX index_solid_queue_blocked_executions_for_maintenance ON public.solid_queue_blocked_executions USING btree (expires_at, concurrency_key);
CREATE INDEX index_solid_queue_blocked_executions_for_release ON public.solid_queue_blocked_executions USING btree (concurrency_key, priority, job_id);
CREATE UNIQUE INDEX index_solid_queue_blocked_executions_on_job_id ON public.solid_queue_blocked_executions USING btree (job_id);
CREATE UNIQUE INDEX index_solid_queue_claimed_executions_on_job_id ON public.solid_queue_claimed_executions USING btree (job_id);
CREATE INDEX index_solid_queue_claimed_executions_on_process_id_and_job_id ON public.solid_queue_claimed_executions USING btree (process_id, job_id);
CREATE INDEX index_solid_queue_dispatch_all ON public.solid_queue_scheduled_executions USING btree (scheduled_at, priority, job_id);
CREATE UNIQUE INDEX index_solid_queue_failed_executions_on_job_id ON public.solid_queue_failed_executions USING btree (job_id);
CREATE INDEX index_solid_queue_jobs_for_alerting ON public.solid_queue_jobs USING btree (scheduled_at, finished_at);
CREATE INDEX index_solid_queue_jobs_for_filtering ON public.solid_queue_jobs USING btree (queue_name, finished_at);
CREATE INDEX index_solid_queue_jobs_on_active_job_id ON public.solid_queue_jobs USING btree (active_job_id);
CREATE INDEX index_solid_queue_jobs_on_batch_id ON public.solid_queue_jobs USING btree (batch_id);
CREATE INDEX index_solid_queue_jobs_on_class_name ON public.solid_queue_jobs USING btree (class_name);
CREATE INDEX index_solid_queue_jobs_on_finished_at ON public.solid_queue_jobs USING btree (finished_at);
CREATE UNIQUE INDEX index_solid_queue_pauses_on_queue_name ON public.solid_queue_pauses USING btree (queue_name);
CREATE INDEX index_solid_queue_poll_all ON public.solid_queue_ready_executions USING btree (priority, job_id);
CREATE INDEX index_solid_queue_poll_by_queue ON public.solid_queue_ready_executions USING btree (queue_name, priority, job_id);
CREATE INDEX index_solid_queue_processes_on_last_heartbeat_at ON public.solid_queue_processes USING btree (last_heartbeat_at);
CREATE UNIQUE INDEX index_solid_queue_processes_on_name_and_supervisor_id ON public.solid_queue_processes USING btree (name, supervisor_id);
CREATE INDEX index_solid_queue_processes_on_supervisor_id ON public.solid_queue_processes USING btree (supervisor_id);
CREATE UNIQUE INDEX index_solid_queue_ready_executions_on_job_id ON public.solid_queue_ready_executions USING btree (job_id);
CREATE UNIQUE INDEX index_solid_queue_recurring_executions_on_job_id ON public.solid_queue_recurring_executions USING btree (job_id);
CREATE UNIQUE INDEX index_solid_queue_recurring_executions_on_task_key_and_run_at ON public.solid_queue_recurring_executions USING btree (task_key, run_at);
CREATE UNIQUE INDEX index_solid_queue_recurring_tasks_on_key ON public.solid_queue_recurring_tasks USING btree (key);
CREATE INDEX index_solid_queue_recurring_tasks_on_static ON public.solid_queue_recurring_tasks USING btree (static);
CREATE UNIQUE INDEX index_solid_queue_scheduled_executions_on_job_id ON public.solid_queue_scheduled_executions USING btree (job_id);
CREATE INDEX index_solid_queue_semaphores_on_expires_at ON public.solid_queue_semaphores USING btree (expires_at);
CREATE UNIQUE INDEX index_solid_queue_semaphores_on_key ON public.solid_queue_semaphores USING btree (key);
CREATE INDEX index_solid_queue_semaphores_on_key_and_value ON public.solid_queue_semaphores USING btree (key, value);
CREATE UNIQUE INDEX index_student_invite_codes_on_code ON public.student_invite_codes USING btree (code);
CREATE UNIQUE INDEX index_student_invite_codes_on_student_id ON public.student_invite_codes USING btree (student_id);
CREATE INDEX index_study_room_answer_keys_on_published_by_id ON public.study_room_answer_keys USING btree (published_by_id);
CREATE INDEX index_study_room_answer_keys_on_published_by_invitation_id ON public.study_room_answer_keys USING btree (published_by_invitation_id);
CREATE UNIQUE INDEX index_study_room_answer_keys_on_study_room_session_id ON public.study_room_answer_keys USING btree (study_room_session_id);
CREATE INDEX index_study_room_copies_on_student_id ON public.study_room_copies USING btree (student_id);
CREATE INDEX index_study_room_grades_on_graded_by_id ON public.study_room_grades USING btree (graded_by_id);
CREATE INDEX index_study_room_grades_on_graded_by_invitation_id ON public.study_room_grades USING btree (graded_by_invitation_id);
CREATE INDEX index_study_room_grades_on_student_id ON public.study_room_grades USING btree (student_id);
CREATE UNIQUE INDEX index_study_room_memberships_on_room_and_student ON public.private_study_room_memberships USING btree (private_study_room_id, student_id);
CREATE UNIQUE INDEX index_study_room_mutes_on_classroom_id_and_student_id ON public.study_room_mutes USING btree (classroom_id, student_id);
CREATE INDEX index_study_room_mutes_on_student_id ON public.study_room_mutes USING btree (student_id);
CREATE INDEX index_study_room_mutes_on_teacher_id ON public.study_room_mutes USING btree (teacher_id);
CREATE INDEX index_study_room_participations_on_removed_by_id ON public.study_room_participations USING btree (removed_by_id);
CREATE INDEX index_study_room_participations_on_student_id ON public.study_room_participations USING btree (student_id);
CREATE INDEX index_study_room_posts_on_author_id ON public.study_room_posts USING btree (author_id);
CREATE INDEX index_study_room_posts_on_author_invitation_id ON public.study_room_posts USING btree (author_invitation_id);
CREATE INDEX index_study_room_posts_on_classroom_id ON public.study_room_posts USING btree (classroom_id);
CREATE INDEX index_study_room_posts_on_hidden_by_id ON public.study_room_posts USING btree (hidden_by_id);
CREATE INDEX index_study_room_posts_on_private_study_room_id ON public.study_room_posts USING btree (private_study_room_id);
CREATE UNIQUE INDEX index_study_room_posts_on_public_id ON public.study_room_posts USING btree (public_id);
CREATE INDEX index_study_room_posts_on_reply_to_id ON public.study_room_posts USING btree (reply_to_id);
CREATE INDEX index_study_room_posts_on_study_room_session_id ON public.study_room_posts USING btree (study_room_session_id);
CREATE INDEX index_study_room_reports_on_reporter_id ON public.study_room_reports USING btree (reporter_id);
CREATE INDEX index_study_room_reports_on_resolved_by_id ON public.study_room_reports USING btree (resolved_by_id);
CREATE INDEX index_study_room_sessions_on_classroom_id ON public.study_room_sessions USING btree (classroom_id);
CREATE INDEX index_study_room_sessions_on_course_id ON public.study_room_sessions USING btree (course_id);
CREATE INDEX index_study_room_sessions_on_organizer_id ON public.study_room_sessions USING btree (organizer_id);
CREATE INDEX index_study_room_sessions_on_organizer_invitation_id ON public.study_room_sessions USING btree (organizer_invitation_id);
CREATE INDEX index_study_room_sessions_on_private_study_room_id ON public.study_room_sessions USING btree (private_study_room_id);
CREATE UNIQUE INDEX index_study_room_sessions_on_public_id ON public.study_room_sessions USING btree (public_id);
CREATE UNIQUE INDEX index_study_room_subjects_on_study_room_session_id ON public.study_room_subjects USING btree (study_room_session_id);
CREATE INDEX index_subjects_on_course_id ON public.subjects USING btree (course_id);
CREATE UNIQUE INDEX index_subjects_on_course_id_and_position ON public.subjects USING btree (course_id, "position");
CREATE INDEX index_teacher_classrooms_on_classroom_id ON public.teacher_classrooms USING btree (classroom_id);
CREATE UNIQUE INDEX index_teacher_classrooms_on_teacher_id_and_classroom_id ON public.teacher_classrooms USING btree (teacher_id, classroom_id);
CREATE UNIQUE INDEX index_teacher_profiles_on_referral_token ON public.teacher_profiles USING btree (referral_token);
CREATE UNIQUE INDEX index_teacher_profiles_on_user_id ON public.teacher_profiles USING btree (user_id);
CREATE INDEX index_teacher_school_departures_on_detached_by_id ON public.teacher_school_departures USING btree (detached_by_id);
CREATE INDEX index_teacher_school_departures_on_reinstated_by_id ON public.teacher_school_departures USING btree (reinstated_by_id);
CREATE INDEX index_teacher_school_departures_on_school_id_and_detached_at ON public.teacher_school_departures USING btree (school_id, detached_at);
CREATE UNIQUE INDEX index_teacher_school_departures_one_open ON public.teacher_school_departures USING btree (teacher_id, school_id) WHERE (reinstated_at IS NULL);
CREATE INDEX index_teacher_school_materials_on_material_id ON public.teacher_school_materials USING btree (material_id);
CREATE INDEX index_teacher_school_materials_on_school_id ON public.teacher_school_materials USING btree (school_id);
CREATE UNIQUE INDEX index_teacher_school_materials_unique ON public.teacher_school_materials USING btree (teacher_id, school_id, material_id);
CREATE UNIQUE INDEX index_teacher_schools_on_invite_token ON public.teacher_schools USING btree (invite_token);
CREATE INDEX index_teacher_schools_on_school_id ON public.teacher_schools USING btree (school_id);
CREATE UNIQUE INDEX index_teacher_schools_on_teacher_id_and_school_id ON public.teacher_schools USING btree (teacher_id, school_id);
CREATE UNIQUE INDEX index_teacher_schools_one_primary ON public.teacher_schools USING btree (teacher_id) WHERE "primary";
CREATE UNIQUE INDEX index_totp_credentials_on_user_id ON public.totp_credentials USING btree (user_id);
CREATE UNIQUE INDEX index_users_on_contact ON public.users USING btree (contact) WHERE (contact IS NOT NULL);
CREATE INDEX index_users_on_created_at_and_id ON public.users USING btree (created_at, id);
CREATE UNIQUE INDEX index_users_on_public_id ON public.users USING btree (public_id);
CREATE INDEX index_users_on_role ON public.users USING btree (role);
CREATE INDEX index_users_on_searchable_full_name ON public.users USING gin (translate(lower((((first_name)::text || ' '::text) || (last_name)::text)), 'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ'::text, 'aaaceeeeiioouuuyaaaceeeeiioouuuy'::text) public.gin_trgm_ops);
CREATE INDEX index_users_on_searchable_reversed_name ON public.users USING gin (translate(lower((((last_name)::text || ' '::text) || (first_name)::text)), 'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ'::text, 'aaaceeeeiioouuuyaaaceeeeiioouuuy'::text) public.gin_trgm_ops);
CREATE UNIQUE INDEX study_copies_session_student ON public.study_room_copies USING btree (study_room_session_id, student_id);
CREATE UNIQUE INDEX study_grades_session_student ON public.study_room_grades USING btree (study_room_session_id, student_id);
CREATE UNIQUE INDEX study_participations_session_student ON public.study_room_participations USING btree (study_room_session_id, student_id);
CREATE UNIQUE INDEX study_reports_post_reporter ON public.study_room_reports USING btree (study_room_post_id, reporter_id);
ALTER TABLE ONLY public.study_room_participations
    ADD CONSTRAINT fk_rails_046b27c5ef FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.school_join_requests
    ADD CONSTRAINT fk_rails_0537a71dc8 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.courses
    ADD CONSTRAINT fk_rails_054c69d6d0 FOREIGN KEY (material_id) REFERENCES public.materials(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_plan_entries
    ADD CONSTRAINT fk_rails_059211afaf FOREIGN KEY (series_id) REFERENCES public.series(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_generations
    ADD CONSTRAINT fk_rails_061538ec8d FOREIGN KEY (requested_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.exercises
    ADD CONSTRAINT fk_rails_061a10148e FOREIGN KEY (essential_id) REFERENCES public.essentials(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_posts
    ADD CONSTRAINT fk_rails_0719da8083 FOREIGN KEY (reply_to_id) REFERENCES public.study_room_posts(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_assignments
    ADD CONSTRAINT fk_rails_0985303a8e FOREIGN KEY (archived_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.teacher_schools
    ADD CONSTRAINT fk_rails_0a9d272d44 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.signup_attributions
    ADD CONSTRAINT fk_rails_0b8efb795b FOREIGN KEY (inviter_id) REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.study_room_copies
    ADD CONSTRAINT fk_rails_0c5e7ad7ea FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_activation_cards
    ADD CONSTRAINT fk_rails_0da167a62d FOREIGN KEY (cancelled_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_assignments
    ADD CONSTRAINT fk_rails_0ead5f1f39 FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_relay_point_schools
    ADD CONSTRAINT fk_rails_10fd48a5b0 FOREIGN KEY (relay_point_id) REFERENCES public.billing_relay_points(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.exercise_sessions
    ADD CONSTRAINT fk_rails_13a71db4e2 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.revision_campaigns
    ADD CONSTRAINT fk_rails_13b46463fc FOREIGN KEY (essential_id) REFERENCES public.essentials(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.private_study_room_memberships
    ADD CONSTRAINT fk_rails_13deafa6b5 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_posts
    ADD CONSTRAINT fk_rails_15e31badc3 FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.referral_shares
    ADD CONSTRAINT fk_rails_175c3e6a86 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_grades
    ADD CONSTRAINT fk_rails_1a1ee17ef5 FOREIGN KEY (study_room_session_id) REFERENCES public.study_room_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.signup_attributions
    ADD CONSTRAINT fk_rails_1b03dcd104 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.study_room_reports
    ADD CONSTRAINT fk_rails_1d1b6706ca FOREIGN KEY (study_room_post_id) REFERENCES public.study_room_posts(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_reports
    ADD CONSTRAINT fk_rails_1faaca64f5 FOREIGN KEY (resolved_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_posts
    ADD CONSTRAINT fk_rails_216c8ad60c FOREIGN KEY (study_room_session_id) REFERENCES public.study_room_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.push_motive_setting_changes
    ADD CONSTRAINT fk_rails_261fd94dad FOREIGN KEY (changed_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT fk_rails_2684ef2190 FOREIGN KEY (current_school_id) REFERENCES public.schools(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.teacher_school_materials
    ADD CONSTRAINT fk_rails_26d1c7a0d2 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.offline_pack_deliveries
    ADD CONSTRAINT fk_rails_276c6b141f FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.essentials
    ADD CONSTRAINT fk_rails_282c4eedb3 FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_students
    ADD CONSTRAINT fk_rails_28f7a80e9d FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_activation_cards
    ADD CONSTRAINT fk_rails_293244e292 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.analytics_user_interviews
    ADD CONSTRAINT fk_rails_2a6e80c8b3 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.question_attempts
    ADD CONSTRAINT fk_rails_2ab8d70693 FOREIGN KEY (exercise_session_id) REFERENCES public.exercise_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_contacts
    ADD CONSTRAINT fk_rails_2ae6939d5b FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT fk_rails_2c6e76abf7 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.account_deletion_requests
    ADD CONSTRAINT fk_rails_2d276ec39f FOREIGN KEY (recorded_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT fk_rails_2eb0614166 FOREIGN KEY (referrer_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_participations
    ADD CONSTRAINT fk_rails_2ec4064326 FOREIGN KEY (removed_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.push_preferences
    ADD CONSTRAINT fk_rails_2edec2f42c FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.solid_queue_recurring_executions
    ADD CONSTRAINT fk_rails_318a5533ed FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.study_room_grades
    ADD CONSTRAINT fk_rails_335450f0d7 FOREIGN KEY (graded_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.level_series
    ADD CONSTRAINT fk_rails_34dfe39feb FOREIGN KEY (level_id) REFERENCES public.levels(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.teacher_classrooms
    ADD CONSTRAINT fk_rails_350259a348 FOREIGN KEY (teacher_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.teacher_school_departures
    ADD CONSTRAINT fk_rails_359afa1a9b FOREIGN KEY (reinstated_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_rails_35d27c7cb9 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_session_days
    ADD CONSTRAINT fk_rails_37a774be67 FOREIGN KEY (teacher_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.login_attempts
    ADD CONSTRAINT fk_rails_385cb7f39e FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.solid_queue_failed_executions
    ADD CONSTRAINT fk_rails_39bbc7a631 FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.teacher_school_materials
    ADD CONSTRAINT fk_rails_3a256fe3ad FOREIGN KEY (material_id) REFERENCES public.materials(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.known_device_accounts
    ADD CONSTRAINT fk_rails_3b4580094b FOREIGN KEY (known_device_id) REFERENCES public.known_devices(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT fk_rails_3b55e485b8 FOREIGN KEY (referee_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_contacts
    ADD CONSTRAINT fk_rails_3d1f9e914c FOREIGN KEY (created_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.answers
    ADD CONSTRAINT fk_rails_3d5ed4418f FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_card_batches
    ADD CONSTRAINT fk_rails_3f2212a64f FOREIGN KEY (relay_point_id) REFERENCES public.billing_relay_points(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.level_series
    ADD CONSTRAINT fk_rails_410cc00703 FOREIGN KEY (series_id) REFERENCES public.series(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.exercises
    ADD CONSTRAINT fk_rails_41b1911302 FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.message_classrooms
    ADD CONSTRAINT fk_rails_41f3489dee FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT fk_rails_43d43720fc FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_accounts
    ADD CONSTRAINT fk_rails_446b2d179b FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.exercise_sessions
    ADD CONSTRAINT fk_rails_47498a9cf9 FOREIGN KEY (exercise_id) REFERENCES public.exercises(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.revision_campaign_destinations
    ADD CONSTRAINT fk_rails_499d2562b2 FOREIGN KEY (revision_campaign_id) REFERENCES public.revision_campaigns(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.essentials
    ADD CONSTRAINT fk_rails_49fac3e1d6 FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.school_staffs
    ADD CONSTRAINT fk_rails_4a1bb47ab0 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.analytics_daily_presences
    ADD CONSTRAINT fk_rails_4b2fd9388e FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.solid_queue_blocked_executions
    ADD CONSTRAINT fk_rails_4cd34e2228 FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.messages
    ADD CONSTRAINT fk_rails_4cdded86e4 FOREIGN KEY (illustration_id) REFERENCES public.message_illustrations(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.essential_reads
    ADD CONSTRAINT fk_rails_4e1f8ddfb9 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_reports
    ADD CONSTRAINT fk_rails_50003fbb09 FOREIGN KEY (reporter_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.school_join_requests
    ADD CONSTRAINT fk_rails_50ad51aa99 FOREIGN KEY (teacher_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_follow_ups
    ADD CONSTRAINT fk_rails_536cf166f7 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.message_illustrations
    ADD CONSTRAINT fk_rails_53e8f59600 FOREIGN KEY (created_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.backup_codes
    ADD CONSTRAINT fk_rails_556c1feac3 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.articles
    ADD CONSTRAINT fk_rails_5679358d82 FOREIGN KEY (cover_image_id) REFERENCES public.article_images(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_accounts
    ADD CONSTRAINT fk_rails_57b6dd1eee FOREIGN KEY (owner_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.exercise_badges
    ADD CONSTRAINT fk_rails_5915c8ccbd FOREIGN KEY (exercise_session_id) REFERENCES public.exercise_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.courses
    ADD CONSTRAINT fk_rails_591ecbcfd6 FOREIGN KEY (series_id) REFERENCES public.series(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.questions
    ADD CONSTRAINT fk_rails_5ba13b3a6e FOREIGN KEY (exercise_id) REFERENCES public.exercises(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.push_deliveries
    ADD CONSTRAINT fk_rails_5c0cc8e602 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.totp_credentials
    ADD CONSTRAINT fk_rails_5cda686716 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.exercise_sessions
    ADD CONSTRAINT fk_rails_6070bc373d FOREIGN KEY (knowledge_gap_id) REFERENCES public.knowledge_gaps(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_sessions
    ADD CONSTRAINT fk_rails_60eec8f5e4 FOREIGN KEY (private_study_room_id) REFERENCES public.private_study_rooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.knowledge_gaps
    ADD CONSTRAINT fk_rails_62c618f26a FOREIGN KEY (resolved_by_session_id) REFERENCES public.exercise_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_sessions
    ADD CONSTRAINT fk_rails_66d485a918 FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.school_staffs
    ADD CONSTRAINT fk_rails_68e0ea3a0f FOREIGN KEY (invited_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_activation_cards
    ADD CONSTRAINT fk_rails_693f93cdc0 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.growth_visits
    ADD CONSTRAINT fk_rails_6988c8f6c2 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.pin_recovery_codes
    ADD CONSTRAINT fk_rails_6be2528c0d FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.study_room_sessions
    ADD CONSTRAINT fk_rails_73543d51c5 FOREIGN KEY (organizer_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT fk_rails_758836b4f0 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.teacher_classrooms
    ADD CONSTRAINT fk_rails_76de3604d0 FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_answer_keys
    ADD CONSTRAINT fk_rails_7736d87e2e FOREIGN KEY (published_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.question_attempts
    ADD CONSTRAINT fk_rails_791c19f01d FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.solid_queue_batch_executions
    ADD CONSTRAINT fk_rails_7c5e073422 FOREIGN KEY (batch_id) REFERENCES public.solid_queue_batches(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.classroom_students
    ADD CONSTRAINT fk_rails_7d6724e419 FOREIGN KEY (removed_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.solid_queue_ready_executions
    ADD CONSTRAINT fk_rails_81fcbd66af FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.knowledge_gaps
    ADD CONSTRAINT fk_rails_8326188fcd FOREIGN KEY (source_session_id) REFERENCES public.exercise_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_mutes
    ADD CONSTRAINT fk_rails_83750872f9 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.courses
    ADD CONSTRAINT fk_rails_8419f1d78e FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.exercise_badges
    ADD CONSTRAINT fk_rails_845bd21a93 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_subjects
    ADD CONSTRAINT fk_rails_84b41d71c3 FOREIGN KEY (study_room_session_id) REFERENCES public.study_room_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT fk_rails_855264bb6c FOREIGN KEY (session_id) REFERENCES public.sessions(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.study_room_posts
    ADD CONSTRAINT fk_rails_864b828e74 FOREIGN KEY (private_study_room_id) REFERENCES public.private_study_rooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_posts
    ADD CONSTRAINT fk_rails_8695d15dd7 FOREIGN KEY (hidden_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.teacher_school_departures
    ADD CONSTRAINT fk_rails_87bb541736 FOREIGN KEY (teacher_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_posts
    ADD CONSTRAINT fk_rails_8810761b9b FOREIGN KEY (author_invitation_id) REFERENCES public.private_study_room_invitations(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_activation_cards
    ADD CONSTRAINT fk_rails_8abe003a9b FOREIGN KEY (relay_point_id) REFERENCES public.billing_relay_points(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_plan_entries
    ADD CONSTRAINT fk_rails_8c733af6a0 FOREIGN KEY (level_id) REFERENCES public.levels(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_card_batches
    ADD CONSTRAINT fk_rails_9000b5efa6 FOREIGN KEY (created_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classrooms
    ADD CONSTRAINT fk_rails_91fa4665f5 FOREIGN KEY (level_id) REFERENCES public.levels(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_activation_cards
    ADD CONSTRAINT fk_rails_9204d73b5d FOREIGN KEY (batch_id) REFERENCES public.billing_card_batches(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.message_dismissals
    ADD CONSTRAINT fk_rails_9306cde790 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.exercises
    ADD CONSTRAINT fk_rails_93425244cc FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.article_images
    ADD CONSTRAINT fk_rails_95824e00d3 FOREIGN KEY (article_id) REFERENCES public.articles(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.school_staffs
    ADD CONSTRAINT fk_rails_982048b274 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.active_storage_variant_records
    ADD CONSTRAINT fk_rails_993965df05 FOREIGN KEY (blob_id) REFERENCES public.active_storage_blobs(id);
ALTER TABLE ONLY public.messages
    ADD CONSTRAINT fk_rails_995937c106 FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.knowledge_gaps
    ADD CONSTRAINT fk_rails_99e20b6964 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.messages
    ADD CONSTRAINT fk_rails_9b18a00f9c FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_mutes
    ADD CONSTRAINT fk_rails_9b5898affd FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.essential_reads
    ADD CONSTRAINT fk_rails_9b739b978d FOREIGN KEY (essential_id) REFERENCES public.essentials(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.solid_queue_claimed_executions
    ADD CONSTRAINT fk_rails_9cfe4d4944 FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.teacher_school_materials
    ADD CONSTRAINT fk_rails_9f1f4ecf77 FOREIGN KEY (teacher_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.account_deletion_requests
    ADD CONSTRAINT fk_rails_a005719fa4 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.signup_attributions
    ADD CONSTRAINT fk_rails_a06a7d9d9b FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.revision_campaign_contacts
    ADD CONSTRAINT fk_rails_a07700f491 FOREIGN KEY (revision_campaign_id) REFERENCES public.revision_campaigns(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.private_study_room_invitations
    ADD CONSTRAINT fk_rails_a14ba1f5f1 FOREIGN KEY (private_study_room_id) REFERENCES public.private_study_rooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.pin_recovery_codes
    ADD CONSTRAINT fk_rails_a20c9b2ebd FOREIGN KEY (issued_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classrooms
    ADD CONSTRAINT fk_rails_a25c8939da FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_interactions
    ADD CONSTRAINT fk_rails_a350139d29 FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_session_days
    ADD CONSTRAINT fk_rails_a4fab1e93f FOREIGN KEY (teacher_id, classroom_id) REFERENCES public.teacher_classrooms(teacher_id, classroom_id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.exercises
    ADD CONSTRAINT fk_rails_a6cf942e18 FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.schools
    ADD CONSTRAINT fk_rails_a74d4f0f75 FOREIGN KEY (drena_id) REFERENCES public.drenas(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_follow_ups
    ADD CONSTRAINT fk_rails_a7b9ad66ab FOREIGN KEY (assignee_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.account_deletion_requests
    ADD CONSTRAINT fk_rails_a7c2363069 FOREIGN KEY (closed_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_grades
    ADD CONSTRAINT fk_rails_a7d49c3e96 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.push_approvals
    ADD CONSTRAINT fk_rails_aa4168d9fb FOREIGN KEY (approved_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_answer_keys
    ADD CONSTRAINT fk_rails_acd3ce5428 FOREIGN KEY (study_room_session_id) REFERENCES public.study_room_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_relay_point_schools
    ADD CONSTRAINT fk_rails_ad168fb8fb FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_posts
    ADD CONSTRAINT fk_rails_aeae57a39e FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.import_reports
    ADD CONSTRAINT fk_rails_b12d6e02e9 FOREIGN KEY (imported_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_follow_ups
    ADD CONSTRAINT fk_rails_b44acc1195 FOREIGN KEY (interaction_id) REFERENCES public.crm_interactions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_remittances
    ADD CONSTRAINT fk_rails_b4692e7075 FOREIGN KEY (recorded_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.message_classrooms
    ADD CONSTRAINT fk_rails_b51e0860d0 FOREIGN KEY (message_id) REFERENCES public.messages(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.study_room_sessions
    ADD CONSTRAINT fk_rails_b9c98275bd FOREIGN KEY (organizer_invitation_id) REFERENCES public.private_study_room_invitations(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_students
    ADD CONSTRAINT fk_rails_ba01058956 FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_rails_bbf4c77a36 FOREIGN KEY (accepted_user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.solid_queue_batch_executions
    ADD CONSTRAINT fk_rails_bc9f981155 FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.study_room_grades
    ADD CONSTRAINT fk_rails_bd05daf088 FOREIGN KEY (graded_by_invitation_id) REFERENCES public.private_study_room_invitations(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.billing_remittances
    ADD CONSTRAINT fk_rails_bf45b83283 FOREIGN KEY (relay_point_id) REFERENCES public.billing_relay_points(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.revision_campaigns
    ADD CONSTRAINT fk_rails_c05d82f9ee FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_interactions
    ADD CONSTRAINT fk_rails_c08b21ea5a FOREIGN KEY (contact_id) REFERENCES public.crm_contacts(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_sessions
    ADD CONSTRAINT fk_rails_c0ebe05579 FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.teacher_schools
    ADD CONSTRAINT fk_rails_c10005b483 FOREIGN KEY (teacher_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.private_study_rooms
    ADD CONSTRAINT fk_rails_c16e18a6bc FOREIGN KEY (owner_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.messages
    ADD CONSTRAINT fk_rails_c394cf8e56 FOREIGN KEY (withdrawn_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.active_storage_attachments
    ADD CONSTRAINT fk_rails_c3b3935057 FOREIGN KEY (blob_id) REFERENCES public.active_storage_blobs(id);
ALTER TABLE ONLY public.solid_queue_scheduled_executions
    ADD CONSTRAINT fk_rails_c4316f352d FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.push_approval_recipients
    ADD CONSTRAINT fk_rails_c7fba5ea8e FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.offline_pack_deliveries
    ADD CONSTRAINT fk_rails_c9d74c712f FOREIGN KEY (exercise_id) REFERENCES public.exercises(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.teacher_school_departures
    ADD CONSTRAINT fk_rails_ca0cf39d0b FOREIGN KEY (detached_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.school_join_requests
    ADD CONSTRAINT fk_rails_ce8a66dd1f FOREIGN KEY (decided_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classrooms
    ADD CONSTRAINT fk_rails_d011dfa4b8 FOREIGN KEY (series_id) REFERENCES public.series(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.student_invite_codes
    ADD CONSTRAINT fk_rails_d1dfff5932 FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.push_approval_recipients
    ADD CONSTRAINT fk_rails_d22c29b87b FOREIGN KEY (push_approval_id) REFERENCES public.push_approvals(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT fk_rails_d31cccf6a9 FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.classroom_assignments
    ADD CONSTRAINT fk_rails_d598b94760 FOREIGN KEY (assigned_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_generations
    ADD CONSTRAINT fk_rails_d5abc9694a FOREIGN KEY (follow_up_id) REFERENCES public.crm_follow_ups(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_follow_ups
    ADD CONSTRAINT fk_rails_d5aefaa13e FOREIGN KEY (created_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_copies
    ADD CONSTRAINT fk_rails_d6c2c587d7 FOREIGN KEY (study_room_session_id) REFERENCES public.study_room_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_rails_d799c974a1 FOREIGN KEY (invited_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_follow_ups
    ADD CONSTRAINT fk_rails_d7b07a66cd FOREIGN KEY (done_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.message_dismissals
    ADD CONSTRAINT fk_rails_d9586c8e71 FOREIGN KEY (message_id) REFERENCES public.messages(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.exercise_sessions
    ADD CONSTRAINT fk_rails_d9d2c6714f FOREIGN KEY (classroom_assignment_id) REFERENCES public.classroom_assignments(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.private_study_room_memberships
    ADD CONSTRAINT fk_rails_daffeaf95d FOREIGN KEY (private_study_room_id) REFERENCES public.private_study_rooms(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.known_device_accounts
    ADD CONSTRAINT fk_rails_db2810dbf5 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT fk_rails_dd1f3a471a FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.analytics_user_interviews
    ADD CONSTRAINT fk_rails_df139abd3c FOREIGN KEY (updated_by_id) REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.knowledge_gaps
    ADD CONSTRAINT fk_rails_e1db7c513b FOREIGN KEY (essential_id) REFERENCES public.essentials(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_participations
    ADD CONSTRAINT fk_rails_e2d1dcb355 FOREIGN KEY (study_room_session_id) REFERENCES public.study_room_sessions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.teacher_profiles
    ADD CONSTRAINT fk_rails_e412eb60d6 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_generations
    ADD CONSTRAINT fk_rails_e50000e326 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.articles
    ADD CONSTRAINT fk_rails_e74ce85cbc FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.push_motive_settings
    ADD CONSTRAINT fk_rails_eb57c2fb1e FOREIGN KEY (updated_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.question_images
    ADD CONSTRAINT fk_rails_f15555bb19 FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_answer_keys
    ADD CONSTRAINT fk_rails_f63b3d0a24 FOREIGN KEY (published_by_invitation_id) REFERENCES public.private_study_room_invitations(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.crm_interactions
    ADD CONSTRAINT fk_rails_f656229f9e FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.exercise_badges
    ADD CONSTRAINT fk_rails_f88a5f04c5 FOREIGN KEY (exercise_id) REFERENCES public.exercises(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.teacher_school_departures
    ADD CONSTRAINT fk_rails_fa82267ab7 FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.school_staffs
    ADD CONSTRAINT fk_rails_fc6cedfa57 FOREIGN KEY (archived_by_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.revision_campaign_destinations
    ADD CONSTRAINT fk_rails_fd88f93ca1 FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.courses
    ADD CONSTRAINT fk_rails_fef2e49bba FOREIGN KEY (level_id) REFERENCES public.levels(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.study_room_mutes
    ADD CONSTRAINT fk_rails_ff326eff79 FOREIGN KEY (teacher_id) REFERENCES public.users(id) ON DELETE RESTRICT;
