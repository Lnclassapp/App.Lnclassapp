# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_30_100000) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"
  enable_extension "pg_trgm"

  create_table "account_deletion_requests", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.date "requested_on", null: false
    t.bigint "recorded_by_id", null: false
    t.string "status", default: "pending", null: false
    t.datetime "closed_at"
    t.bigint "closed_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["closed_by_id"], name: "index_account_deletion_requests_on_closed_by_id"
    t.index ["recorded_by_id"], name: "index_account_deletion_requests_on_recorded_by_id"
    t.index ["status", "requested_on"], name: "index_account_deletion_requests_on_status_and_requested_on"
    t.index ["user_id"], name: "index_account_deletion_requests_on_user_id"
    t.index ["user_id"], name: "index_account_deletion_requests_one_pending", unique: true, where: "((status)::text = 'pending'::text)"
    t.check_constraint "(closed_at IS NULL) = (closed_by_id IS NULL)", name: "account_deletion_requests_closed_together"
    t.check_constraint "(status::text = 'pending'::text) = (closed_at IS NULL)", name: "account_deletion_requests_closed_iff_not_pending"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying, 'processed'::character varying, 'cancelled'::character varying]::text[])", name: "account_deletion_requests_status_values"
  end

  create_table "action_text_rich_texts", force: :cascade do |t|
    t.string "name", null: false
    t.text "body"
    t.string "record_type", null: false
    t.bigint "record_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["record_type", "record_id", "name"], name: "index_action_text_rich_texts_uniqueness", unique: true
  end

  create_table "active_storage_attachments", force: :cascade do |t|
    t.string "name", null: false
    t.string "record_type", null: false
    t.bigint "record_id", null: false
    t.bigint "blob_id", null: false
    t.datetime "created_at", null: false
    t.index ["blob_id"], name: "index_active_storage_attachments_on_blob_id"
    t.index ["record_type", "record_id", "name", "blob_id"], name: "index_active_storage_attachments_uniqueness", unique: true
  end

  create_table "active_storage_blobs", force: :cascade do |t|
    t.string "key", null: false
    t.string "filename", null: false
    t.string "content_type"
    t.text "metadata"
    t.string "service_name", null: false
    t.bigint "byte_size", null: false
    t.string "checksum"
    t.datetime "created_at", null: false
    t.index ["key"], name: "index_active_storage_blobs_on_key", unique: true
  end

  create_table "active_storage_variant_records", force: :cascade do |t|
    t.bigint "blob_id", null: false
    t.string "variation_digest", null: false
    t.index ["blob_id", "variation_digest"], name: "index_active_storage_variant_records_uniqueness", unique: true
  end

  create_table "analytics_daily_actives", force: :cascade do |t|
    t.date "day", null: false
    t.string "role", limit: 16, null: false
    t.bigint "school_id"
    t.boolean "all_schools", default: false, null: false
    t.integer "dau", default: 0, null: false
    t.integer "wau", default: 0, null: false
    t.integer "mau", default: 0, null: false
    t.integer "actives_by_hour", default: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], null: false, array: true
    t.integer "signups_by_hour", default: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], null: false, array: true
    t.integer "exercises_by_hour", default: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], null: false, array: true
    t.index ["all_schools", "role", "day"], name: "index_analytics_daily_actives_on_all_schools_and_role_and_day"
    t.index ["day", "role", "school_id", "all_schools"], name: "index_analytics_daily_actives_on_key", unique: true, nulls_not_distinct: true
    t.index ["school_id", "role", "day"], name: "index_analytics_daily_actives_on_school_id_and_role_and_day"
    t.check_constraint "role::text = ANY (ARRAY['student'::character varying, 'teacher'::character varying, 'school_admin'::character varying]::text[])", name: "analytics_daily_actives_role_values"
  end

  create_table "analytics_daily_counts", force: :cascade do |t|
    t.date "day", null: false
    t.string "name", limit: 32, null: false
    t.string "role", limit: 16
    t.bigint "school_id"
    t.bigint "classroom_id"
    t.string "source", limit: 24
    t.integer "events", default: 0, null: false
    t.integer "users", default: 0, null: false
    t.index ["day", "name", "role", "school_id", "classroom_id", "source"], name: "index_analytics_daily_counts_on_key", unique: true, nulls_not_distinct: true
    t.index ["name", "day"], name: "index_analytics_daily_counts_on_name_and_day"
  end

  create_table "analytics_daily_presences", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.date "day", null: false
    t.integer "seconds", default: 0, null: false
    t.datetime "last_beat_at", null: false
    t.index ["day"], name: "index_analytics_daily_presences_on_day"
    t.index ["user_id", "day"], name: "index_analytics_daily_presences_on_user_id_and_day", unique: true
    t.check_constraint "seconds >= 0 AND seconds <= 86400", name: "analytics_daily_presences_seconds_range"
  end

  create_table "analytics_events", force: :cascade do |t|
    t.string "name", limit: 32, null: false
    t.bigint "user_id"
    t.uuid "visitor_id"
    t.string "role", limit: 16
    t.bigint "school_id"
    t.bigint "classroom_id"
    t.datetime "occurred_at", null: false
    t.date "occurred_on", null: false
    t.jsonb "properties", default: {}, null: false
    t.string "dedup_key", limit: 80
    t.boolean "backfilled", default: false, null: false
    t.index ["name", "dedup_key"], name: "index_analytics_events_on_name_and_dedup_key", unique: true, where: "(dedup_key IS NOT NULL)"
    t.index ["name", "occurred_on"], name: "index_analytics_events_on_name_and_occurred_on"
    t.index ["occurred_at"], name: "index_analytics_events_on_occurred_at", using: :brin
    t.index ["occurred_on", "user_id"], name: "index_analytics_events_school_admin_on_day", where: "((role)::text = 'school_admin'::text)"
    t.index ["user_id", "name", "occurred_on"], name: "index_analytics_events_on_user_id_and_name_and_occurred_on", where: "(user_id IS NOT NULL)"
    t.index ["visitor_id", "occurred_at", "id"], name: "index_analytics_events_revision_visitor", where: "((name)::text = 'revision_sheet_opened'::text)"
    t.check_constraint "name::text = ANY (ARRAY['visit_landed'::character varying::text, 'signup_started'::character varying::text, 'signup_completed'::character varying::text, 'classroom_joined'::character varying::text, 'login_succeeded'::character varying::text, 'lesson_read'::character varying::text, 'exercise_started'::character varying::text, 'exercise_completed'::character varying::text, 'class_created'::character varying::text, 'assignment_created'::character varying::text, 'active_day'::character varying::text, 'app_opened'::character varying::text, 'pwa_installed'::character varying::text, 'push_sent'::character varying::text, 'push_opened'::character varying::text, 'share_clicked'::character varying::text, 'invite_opened'::character varying::text, 'referral_signup'::character varying::text, 'card_activated'::character varying::text, 'card_cancelled'::character varying::text, 'remittance_recorded'::character varying::text, 'revision_sheet_opened'::character varying::text, 'notion_practice_started'::character varying::text, 'notion_practice_completed'::character varying::text, 'revision_contact_submitted'::character varying::text, 'revision_pdf_requested'::character varying::text, 'whatsapp_group_clicked'::character varying::text, 'followup_viewed'::character varying::text, 'reminder_sent'::character varying::text, 'class_link_shared'::character varying::text, 'school_joined'::character varying::text, 'exercise_abandoned'::character varying::text, 'correction_opened'::character varying::text, 'remediation_assigned'::character varying::text, 'study_room_created'::character varying::text, 'study_room_joined'::character varying::text, 'study_room_session_completed'::character varying::text, 'study_room_reported'::character varying::text, 'announcement_published'::character varying::text, 'announcement_viewed'::character varying::text, 'offline_copy_downloaded'::character varying::text, 'offline_copy_synced'::character varying::text, 'push_opted_out'::character varying::text, 'pin_reset_requested'::character varying::text, 'pin_reset_completed'::character varying::text, 'help_requested'::character varying::text, 'feature_interest'::character varying::text, 'empty_state_seen'::character varying::text])", name: "analytics_events_name_values"
    t.check_constraint "role IS NULL OR (role::text = ANY (ARRAY['student'::character varying, 'teacher'::character varying, 'school_admin'::character varying, 'team'::character varying]::text[]))", name: "analytics_events_role_values"
  end

  create_table "analytics_student_facts", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "school_id"
    t.bigint "classroom_id"
    t.date "signed_up_on", null: false
    t.datetime "signed_up_at", null: false
    t.date "first_lesson_on"
    t.date "first_exercise_on"
    t.boolean "activated", default: false, null: false
    t.boolean "active_week_2", default: false, null: false
    t.boolean "active_day_7", default: false, null: false
    t.date "card_activated_on"
    t.date "last_active_on"
    t.integer "active_offsets", default: [], null: false, array: true
    t.integer "active_weeks", default: [], null: false, array: true
    t.index ["school_id", "signed_up_on"], name: "index_analytics_student_facts_on_school_id_and_signed_up_on"
    t.index ["signed_up_on"], name: "index_analytics_student_facts_on_signed_up_on"
    t.index ["user_id"], name: "index_analytics_student_facts_on_user_id", unique: true
  end

  create_table "analytics_teacher_facts", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "school_id"
    t.date "signed_up_on", null: false
    t.integer "active_offsets", default: [], null: false, array: true
    t.index ["school_id", "signed_up_on"], name: "index_analytics_teacher_facts_on_school_id_and_signed_up_on"
    t.index ["signed_up_on"], name: "index_analytics_teacher_facts_on_signed_up_on"
    t.index ["user_id"], name: "index_analytics_teacher_facts_on_user_id", unique: true
  end

  create_table "analytics_user_interviews", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.datetime "contacted_at"
    t.datetime "interviewed_at"
    t.text "notes"
    t.bigint "updated_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["updated_by_id"], name: "index_analytics_user_interviews_on_updated_by_id"
    t.index ["user_id"], name: "index_analytics_user_interviews_on_user_id", unique: true
    t.check_constraint "notes IS NULL OR char_length(notes) <= 2000", name: "analytics_user_interviews_notes_length"
  end

  create_table "analytics_weekly_actives", force: :cascade do |t|
    t.date "week_start", null: false
    t.bigint "user_id", null: false
    t.string "role", limit: 16, null: false
    t.bigint "school_id"
    t.bigint "classroom_id"
    t.index ["role", "user_id"], name: "index_analytics_weekly_actives_on_role_and_user_id"
    t.index ["week_start", "role", "user_id", "school_id", "classroom_id"], name: "index_analytics_weekly_actives_on_key", unique: true, nulls_not_distinct: true
    t.index ["week_start", "role"], name: "index_analytics_weekly_actives_on_week_start_and_role"
    t.check_constraint "role::text = ANY (ARRAY['student'::character varying, 'teacher'::character varying]::text[])", name: "analytics_weekly_actives_role_values"
  end

  create_table "answers", force: :cascade do |t|
    t.bigint "question_id", null: false
    t.integer "position", null: false
    t.string "content", limit: 500, null: false
    t.boolean "correct", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "match_content", limit: 500
    t.integer "blank", limit: 2, default: 0, null: false
    t.index ["question_id", "position"], name: "index_answers_on_question_id_and_position", unique: true
    t.check_constraint "blank >= 0 AND blank <= 5", name: "answers_blank_range"
  end

  create_table "article_images", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "article_id"
    t.string "alt", limit: 150
    t.string "content_type", null: false
    t.integer "byte_size", null: false
    t.integer "width", null: false
    t.integer "height", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["article_id"], name: "index_article_images_on_article_id"
    t.index ["public_id"], name: "index_article_images_on_public_id", unique: true
    t.check_constraint "byte_size >= 1 AND byte_size <= 1048576", name: "article_images_byte_size"
    t.check_constraint "content_type::text = ANY (ARRAY['image/jpeg'::character varying, 'image/png'::character varying, 'image/webp'::character varying]::text[])", name: "article_images_content_type_values"
    t.check_constraint "width >= 1 AND width <= 1600 AND height >= 1 AND height <= 1600", name: "article_images_sides"
  end

  create_table "articles", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.string "slug", limit: 140, null: false
    t.string "title", limit: 120, null: false
    t.string "excerpt", limit: 200
    t.bigint "cover_image_id"
    t.string "cover_alt", limit: 150
    t.string "signature", default: "team", null: false
    t.string "status", default: "draft", null: false
    t.datetime "published_at"
    t.datetime "archived_at"
    t.bigint "author_id", null: false
    t.integer "reads_count", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_articles_on_author_id"
    t.index ["public_id"], name: "index_articles_on_public_id", unique: true
    t.index ["published_at", "id"], name: "index_articles_published", order: :desc, where: "((status)::text = 'published'::text)"
    t.index ["slug"], name: "index_articles_on_slug", unique: true
    t.check_constraint "(status::text = 'archived'::text) = (archived_at IS NOT NULL)", name: "articles_archived_at"
    t.check_constraint "char_length(btrim(title::text)) >= 1", name: "articles_title_present"
    t.check_constraint "reads_count >= 0", name: "articles_reads_count_positive"
    t.check_constraint "signature::text = ANY (ARRAY['team'::character varying, 'author'::character varying]::text[])", name: "articles_signature_values"
    t.check_constraint "status::text = 'draft'::text OR published_at IS NOT NULL AND btrim(excerpt::text) <> ''::text", name: "articles_published_complete"
    t.check_constraint "status::text = ANY (ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying]::text[])", name: "articles_status_values"
  end

  create_table "audit_events", force: :cascade do |t|
    t.bigint "actor_id"
    t.string "action", limit: 60, null: false
    t.string "subject_type", limit: 40
    t.bigint "subject_id"
    t.jsonb "metadata", default: {}, null: false
    t.string "ip_address", limit: 45
    t.datetime "created_at", null: false
    t.index ["actor_id", "created_at"], name: "index_audit_events_on_actor_id_and_created_at"
    t.index ["created_at"], name: "index_audit_events_with_ip_on_created_at", where: "(ip_address IS NOT NULL)"
    t.index ["subject_type", "subject_id"], name: "index_audit_events_on_subject_type_and_subject_id"
  end

  create_table "backup_codes", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "code_digest", limit: 64, null: false
    t.datetime "used_at"
    t.datetime "created_at", null: false
    t.index ["user_id"], name: "index_backup_codes_on_user_id", where: "(used_at IS NULL)"
  end

  create_table "billing_activation_cards", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "batch_id", null: false
    t.bigint "relay_point_id", null: false
    t.bigserial "serial", null: false
    t.string "code", null: false
    t.integer "price_xof", null: false
    t.date "valid_until", null: false
    t.string "state", default: "issued", null: false
    t.bigint "student_id"
    t.bigint "school_id"
    t.datetime "activated_at"
    t.datetime "cancelled_at"
    t.bigint "cancelled_by_id"
    t.string "cancel_reason", limit: 200
    t.index ["batch_id"], name: "index_billing_activation_cards_on_batch_id"
    t.index ["cancelled_by_id"], name: "index_billing_activation_cards_on_cancelled_by_id"
    t.index ["code"], name: "index_billing_activation_cards_on_code", unique: true
    t.index ["public_id"], name: "index_billing_activation_cards_on_public_id", unique: true
    t.index ["relay_point_id", "state"], name: "index_billing_activation_cards_on_relay_point_id_and_state"
    t.index ["relay_point_id"], name: "index_billing_activation_cards_on_relay_point_id"
    t.index ["school_id"], name: "index_billing_activation_cards_on_school_id"
    t.index ["serial"], name: "index_billing_activation_cards_on_serial", unique: true
    t.index ["student_id", "valid_until"], name: "index_billing_activation_cards_one_subscription_per_year", unique: true, where: "((state)::text = 'activated'::text)"
    t.index ["student_id"], name: "index_billing_activation_cards_on_student_id"
    t.check_constraint "price_xof >= 0", name: "billing_activation_cards_price_positive"
    t.check_constraint "state::text = ANY (ARRAY['issued'::character varying, 'activated'::character varying, 'cancelled'::character varying]::text[])", name: "billing_activation_cards_state_values"
  end

  create_table "billing_card_batches", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "relay_point_id", null: false
    t.integer "quantity", null: false
    t.integer "unit_price_xof", null: false
    t.date "valid_until", null: false
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.index ["created_by_id"], name: "index_billing_card_batches_on_created_by_id"
    t.index ["public_id"], name: "index_billing_card_batches_on_public_id", unique: true
    t.index ["relay_point_id"], name: "index_billing_card_batches_on_relay_point_id"
    t.check_constraint "quantity >= 1 AND quantity <= 200", name: "billing_card_batches_quantity_range"
    t.check_constraint "unit_price_xof >= 0", name: "billing_card_batches_price_positive"
  end

  create_table "billing_relay_point_schools", force: :cascade do |t|
    t.bigint "relay_point_id", null: false
    t.bigint "school_id", null: false
    t.index ["relay_point_id", "school_id"], name: "index_billing_relay_point_schools_on_pair", unique: true
    t.index ["school_id"], name: "index_billing_relay_point_schools_on_school_id"
  end

  create_table "billing_relay_points", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.string "name", limit: 80, null: false
    t.string "location", limit: 120, null: false
    t.string "phone", limit: 20, null: false
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["public_id"], name: "index_billing_relay_points_on_public_id", unique: true
  end

  create_table "billing_remittances", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "relay_point_id", null: false
    t.integer "amount_xof", null: false
    t.datetime "received_at", null: false
    t.string "reference", limit: 60
    t.string "reason", limit: 200
    t.bigint "recorded_by_id"
    t.datetime "created_at", null: false
    t.index ["public_id"], name: "index_billing_remittances_on_public_id", unique: true
    t.index ["recorded_by_id"], name: "index_billing_remittances_on_recorded_by_id"
    t.index ["relay_point_id"], name: "index_billing_remittances_on_relay_point_id"
    t.check_constraint "amount_xof <> 0", name: "billing_remittances_amount_not_zero"
    t.check_constraint "amount_xof > 0 OR char_length(btrim(COALESCE(reason, ''::character varying)::text)) > 0", name: "billing_remittances_correction_has_reason"
  end

  create_table "classroom_assignments", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "classroom_id", null: false
    t.string "assignable_type", null: false
    t.bigint "assignable_id", null: false
    t.bigint "assigned_by_id", null: false
    t.string "status", default: "active", null: false
    t.datetime "assigned_at", null: false
    t.datetime "archived_at"
    t.bigint "archived_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.date "due_on"
    t.string "batch_public_id", limit: 14
    t.index ["archived_by_id"], name: "index_classroom_assignments_on_archived_by_id"
    t.index ["assignable_type", "assignable_id"], name: "idx_on_assignable_type_assignable_id_89cda988b0"
    t.index ["assigned_at"], name: "index_classroom_assignments_on_assigned_at"
    t.index ["assigned_by_id"], name: "index_classroom_assignments_on_assigned_by_id"
    t.index ["classroom_id", "assignable_type", "assignable_id"], name: "index_classroom_assignments_one_active", unique: true, where: "((status)::text = 'active'::text)"
    t.index ["classroom_id", "batch_public_id"], name: "index_classroom_assignments_on_classroom_and_batch"
    t.index ["classroom_id"], name: "index_classroom_assignments_on_classroom_id"
    t.index ["public_id"], name: "index_classroom_assignments_on_public_id", unique: true
    t.check_constraint "(status::text = 'archived'::text) = (archived_at IS NOT NULL)", name: "classroom_assignments_archived_at_iff_archived"
    t.check_constraint "assignable_type::text = 'Exercise'::text", name: "classroom_assignments_type_values"
    t.check_constraint "due_on IS NULL OR (due_on - ((assigned_at AT TIME ZONE 'UTC'::text) AT TIME ZONE 'Africa/Abidjan'::text)::date) >= 1 AND (due_on - ((assigned_at AT TIME ZONE 'UTC'::text) AT TIME ZONE 'Africa/Abidjan'::text)::date) <= 7", name: "classroom_assignments_due_on_within_a_week"
    t.check_constraint "status::text = ANY (ARRAY['active'::character varying, 'archived'::character varying]::text[])", name: "classroom_assignments_status_values"
  end

  create_table "classroom_plan_entries", force: :cascade do |t|
    t.string "school_type", null: false
    t.bigint "level_id", null: false
    t.bigint "series_id"
    t.integer "count", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["school_type", "level_id", "series_id"], name: "index_classroom_plan_entries_on_pair", unique: true, where: "(series_id IS NOT NULL)"
    t.index ["school_type", "level_id"], name: "index_classroom_plan_entries_on_level", unique: true, where: "(series_id IS NULL)"
    t.index ["series_id"], name: "index_classroom_plan_entries_on_series_id"
    t.check_constraint "count >= 0 AND count <= 30", name: "classroom_plan_entries_count_range"
    t.check_constraint "school_type::text = ANY (ARRAY['public'::character varying, 'private'::character varying]::text[])", name: "classroom_plan_entries_school_type_values"
  end

  create_table "classroom_session_days", force: :cascade do |t|
    t.bigint "teacher_id", null: false
    t.bigint "classroom_id", null: false
    t.integer "weekday", limit: 2, null: false
    t.datetime "created_at", null: false
    t.index ["classroom_id"], name: "index_classroom_session_days_on_classroom_id"
    t.index ["teacher_id", "classroom_id", "weekday"], name: "index_classroom_session_days_unique", unique: true
    t.check_constraint "weekday >= 1 AND weekday <= 6", name: "classroom_session_days_weekday_range"
  end

  create_table "classroom_students", force: :cascade do |t|
    t.bigint "classroom_id", null: false
    t.bigint "student_id", null: false
    t.boolean "primary", default: false, null: false
    t.datetime "joined_at", null: false
    t.datetime "left_at"
    t.string "joined_via", null: false
    t.datetime "removed_at"
    t.bigint "removed_by_id"
    t.index ["classroom_id", "student_id"], name: "index_classroom_students_on_classroom_id_and_student_id", unique: true
    t.index ["removed_by_id"], name: "index_classroom_students_on_removed_by_id", where: "(removed_by_id IS NOT NULL)"
    t.index ["student_id"], name: "index_classroom_students_on_student_id"
    t.index ["student_id"], name: "index_classroom_students_one_active_primary", unique: true, where: "(\"primary\" AND (left_at IS NULL))"
    t.check_constraint "(removed_at IS NULL) = (removed_by_id IS NULL)", name: "classroom_students_removed_by_iff_removed"
    t.check_constraint "joined_via::text = ANY (ARRAY['standard'::character varying, 'link'::character varying, 'code'::character varying]::text[])", name: "classroom_students_joined_via_values"
    t.check_constraint "removed_at IS NULL OR left_at IS NOT NULL", name: "classroom_students_removed_only_when_left"
  end

  create_table "classrooms", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "school_id", null: false
    t.bigint "level_id", null: false
    t.bigint "series_id"
    t.string "name", limit: 15, null: false
    t.string "school_year", limit: 9, null: false
    t.string "status", default: "active", null: false
    t.datetime "archived_at"
    t.integer "max_students", default: 80, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "link_token", limit: 12, default: -> { "substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)" }, null: false
    t.datetime "link_token_rotated_at"
    t.string "join_code", limit: 6, default: -> { "(((((substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1)) || substr('abcdefghjkmnpqrstuvwxyz23456789'::text, ((((get_byte(uuid_send(gen_random_uuid()), 0) * 256) + get_byte(uuid_send(gen_random_uuid()), 1)) % 31) + 1), 1))" }, null: false
    t.boolean "study_room_pilot", default: false, null: false
    t.index ["join_code"], name: "index_classrooms_on_join_code", unique: true
    t.index ["level_id"], name: "index_classrooms_on_level_id"
    t.index ["link_token"], name: "index_classrooms_on_link_token", unique: true
    t.index ["public_id"], name: "index_classrooms_on_public_id", unique: true
    t.index ["school_id", "school_year", "name"], name: "index_classrooms_on_school_id_and_school_year_and_name", unique: true
    t.index ["series_id"], name: "index_classrooms_on_series_id"
    t.check_constraint "(status::text = 'archived'::text) = (archived_at IS NOT NULL)", name: "classrooms_archived_at_iff_archived"
    t.check_constraint "join_code::text ~ '^[a-hjkmnp-z2-9]{6}$'::text", name: "classrooms_join_code_format"
    t.check_constraint "link_token::text ~ '^[0-9a-f]{12}$'::text", name: "classrooms_link_token_format"
    t.check_constraint "max_students >= 1 AND max_students <= 150", name: "classrooms_max_students_range"
    t.check_constraint "school_year::text ~ '^[0-9]{4}-[0-9]{4}$'::text AND \"right\"(school_year::text, 4)::integer = (\"left\"(school_year::text, 4)::integer + 1)", name: "classrooms_school_year_format"
    t.check_constraint "status::text = ANY (ARRAY['active'::character varying, 'archived'::character varying]::text[])", name: "classrooms_status_values"
  end

  create_table "courses", force: :cascade do |t|
    t.string "slug", null: false
    t.string "name", limit: 200, null: false
    t.string "subtitle", limit: 150
    t.bigint "level_id", null: false
    t.bigint "material_id", null: false
    t.bigint "series_id"
    t.bigint "author_id", null: false
    t.string "status", default: "draft", null: false
    t.datetime "published_at"
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "figures", default: [], null: false
    t.string "sheet_theme", default: "blue", null: false
    t.index ["author_id"], name: "index_courses_on_author_id"
    t.index ["level_id", "material_id", "name"], name: "index_courses_unique_without_series", unique: true, where: "(series_id IS NULL)"
    t.index ["level_id", "material_id", "series_id", "name"], name: "index_courses_unique_with_series", unique: true, where: "(series_id IS NOT NULL)"
    t.index ["material_id"], name: "index_courses_on_material_id"
    t.index ["series_id"], name: "index_courses_on_series_id"
    t.index ["slug"], name: "index_courses_on_slug", unique: true
    t.index ["status"], name: "index_courses_on_status"
    t.check_constraint "jsonb_typeof(figures) = 'array'::text", name: "courses_figures_array"
    t.check_constraint "sheet_theme::text = ANY (ARRAY['blue'::character varying, 'teal'::character varying, 'burgundy'::character varying]::text[])", name: "courses_sheet_theme_known"
    t.check_constraint "status::text = ANY (ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying]::text[])", name: "courses_status_values"
  end

  create_table "crm_accounts", force: :cascade do |t|
    t.bigint "school_id", null: false
    t.string "stage", default: "prospect", null: false
    t.bigint "owner_id"
    t.string "lost_reason"
    t.datetime "stage_changed_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["owner_id"], name: "index_crm_accounts_on_owner_id"
    t.index ["school_id"], name: "index_crm_accounts_on_school_id", unique: true
    t.check_constraint "lost_reason IS NULL OR (lost_reason::text = ANY (ARRAY['price'::character varying, 'equipment'::character varying, 'network'::character varying, 'calendar'::character varying, 'competitor'::character varying, 'no_interest'::character varying, 'other'::character varying]::text[]))", name: "crm_accounts_lost_reason_values"
    t.check_constraint "stage::text <> 'lost'::text OR lost_reason IS NOT NULL", name: "crm_accounts_lost_has_reason"
    t.check_constraint "stage::text = ANY (ARRAY['prospect'::character varying, 'demo_done'::character varying, 'subscribed'::character varying, 'lost'::character varying]::text[])", name: "crm_accounts_stage_values"
  end

  create_table "crm_contacts", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "school_id", null: false
    t.string "full_name", limit: 80, null: false
    t.string "position", null: false
    t.string "phone", limit: 10
    t.string "note", limit: 500
    t.bigint "created_by_id", null: false
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_crm_contacts_on_created_by_id"
    t.index ["public_id"], name: "index_crm_contacts_on_public_id", unique: true
    t.index ["school_id", "archived_at"], name: "index_crm_contacts_on_school_and_archived"
    t.index ["school_id"], name: "index_crm_contacts_on_school_id"
    t.check_constraint "\"position\"::text = ANY (ARRAY['director'::character varying, 'censor'::character varying, 'educator'::character varying, 'teacher'::character varying, 'founder'::character varying, 'other'::character varying]::text[])", name: "crm_contacts_position_values"
    t.check_constraint "btrim(full_name::text) <> ''::text", name: "crm_contacts_name_present"
    t.check_constraint "phone IS NULL OR phone::text ~ '^0[157][0-9]{8}$'::text", name: "crm_contacts_phone_format"
  end

  create_table "crm_follow_ups", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "school_id", null: false
    t.bigint "assignee_id", null: false
    t.date "due_on", null: false
    t.string "reason", limit: 200, null: false
    t.string "status", default: "open", null: false
    t.datetime "done_at"
    t.bigint "done_by_id"
    t.bigint "created_by_id", null: false
    t.bigint "interaction_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["assignee_id", "status", "due_on"], name: "index_crm_follow_ups_on_assignee_status_due"
    t.index ["assignee_id"], name: "index_crm_follow_ups_on_assignee_id"
    t.index ["created_by_id"], name: "index_crm_follow_ups_on_created_by_id"
    t.index ["done_by_id"], name: "index_crm_follow_ups_on_done_by_id"
    t.index ["interaction_id"], name: "index_crm_follow_ups_on_interaction_id"
    t.index ["public_id"], name: "index_crm_follow_ups_on_public_id", unique: true
    t.index ["school_id"], name: "index_crm_follow_ups_on_school_id"
    t.check_constraint "(status::text = 'done'::text) = (done_at IS NOT NULL AND done_by_id IS NOT NULL) AND (done_at IS NULL) = (done_by_id IS NULL)", name: "crm_follow_ups_done_together"
    t.check_constraint "status::text = ANY (ARRAY['open'::character varying, 'done'::character varying]::text[])", name: "crm_follow_ups_status_values"
  end

  create_table "crm_generations", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "school_id", null: false
    t.string "kind", null: false
    t.string "status", default: "pending", null: false
    t.bigint "requested_by_id", null: false
    t.bigint "follow_up_id"
    t.string "input_fingerprint", limit: 64
    t.text "content"
    t.string "error_code"
    t.string "model"
    t.integer "input_tokens"
    t.integer "output_tokens"
    t.integer "duration_ms"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["follow_up_id"], name: "index_crm_generations_on_follow_up_id"
    t.index ["public_id"], name: "index_crm_generations_on_public_id", unique: true
    t.index ["requested_by_id"], name: "index_crm_generations_on_requested_by_id"
    t.index ["school_id", "kind", "created_at"], name: "index_crm_generations_on_school_kind_created"
    t.index ["school_id", "kind"], name: "index_crm_generations_one_pending", unique: true, where: "((status)::text = 'pending'::text)"
    t.index ["school_id"], name: "index_crm_generations_on_school_id"
    t.check_constraint "kind::text = ANY (ARRAY['briefing'::character varying, 'dictation'::character varying, 'whatsapp_draft'::character varying, 'pedagogy_report'::character varying]::text[])", name: "crm_generations_kind_values"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying, 'done'::character varying, 'failed'::character varying]::text[])", name: "crm_generations_status_values"
  end

  create_table "crm_interactions", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "school_id", null: false
    t.bigint "author_id", null: false
    t.string "kind", null: false
    t.datetime "occurred_at", null: false
    t.bigint "contact_id"
    t.string "contact_name", limit: 80
    t.string "outcome", null: false
    t.string "next_step", limit: 200
    t.string "note", limit: 2000
    t.string "source", default: "manual", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_crm_interactions_on_author_id"
    t.index ["contact_id"], name: "index_crm_interactions_on_contact_id"
    t.index ["public_id"], name: "index_crm_interactions_on_public_id", unique: true
    t.index ["school_id", "occurred_at"], name: "index_crm_interactions_on_school_and_occurred_at"
    t.index ["school_id"], name: "index_crm_interactions_on_school_id"
    t.check_constraint "kind::text = ANY (ARRAY['call'::character varying, 'whatsapp'::character varying, 'visit'::character varying, 'demo'::character varying, 'other'::character varying]::text[])", name: "crm_interactions_kind_values"
    t.check_constraint "outcome::text = ANY (ARRAY['positive'::character varying, 'neutral'::character varying, 'negative'::character varying]::text[])", name: "crm_interactions_outcome_values"
    t.check_constraint "source::text = ANY (ARRAY['manual'::character varying, 'dictation'::character varying]::text[])", name: "crm_interactions_source_values"
  end

  create_table "drenas", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.string "name", limit: 80, null: false
    t.string "slug", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["name"], name: "index_drenas_on_name", unique: true
    t.index ["public_id"], name: "index_drenas_on_public_id", unique: true
    t.index ["slug"], name: "index_drenas_on_slug", unique: true
  end

  create_table "essential_reads", force: :cascade do |t|
    t.bigint "student_id", null: false
    t.bigint "essential_id", null: false
    t.datetime "first_read_at", null: false
    t.datetime "last_read_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["essential_id"], name: "index_essential_reads_on_essential_id"
    t.index ["student_id", "essential_id"], name: "index_essential_reads_on_student_id_and_essential_id", unique: true
    t.index ["student_id", "last_read_at"], name: "index_essential_reads_on_student_id_and_last_read_at"
  end

  create_table "essentials", force: :cascade do |t|
    t.bigint "course_id", null: false
    t.string "slug", null: false
    t.string "name", limit: 150, null: false
    t.string "subtitle", limit: 150
    t.integer "position", null: false
    t.bigint "author_id", null: false
    t.string "status", default: "draft", null: false
    t.datetime "published_at"
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "sheet", default: {}, null: false
    t.index ["author_id"], name: "index_essentials_on_author_id"
    t.index ["course_id", "name"], name: "index_essentials_on_course_id_and_name", unique: true
    t.index ["course_id", "position"], name: "index_essentials_on_course_id_and_position", unique: true
    t.index ["slug"], name: "index_essentials_on_slug", unique: true
    t.index ["status"], name: "index_essentials_on_status"
    t.check_constraint "jsonb_typeof(sheet) = 'object'::text", name: "essentials_sheet_object"
    t.check_constraint "status::text = ANY (ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying]::text[])", name: "essentials_status_values"
  end

  create_table "exercise_badges", force: :cascade do |t|
    t.bigint "student_id", null: false
    t.bigint "exercise_id", null: false
    t.bigint "exercise_session_id", null: false
    t.string "level", null: false
    t.datetime "awarded_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["exercise_id"], name: "index_exercise_badges_on_exercise_id"
    t.index ["exercise_session_id"], name: "index_exercise_badges_on_exercise_session_id"
    t.index ["student_id", "exercise_id"], name: "index_exercise_badges_on_student_id_and_exercise_id", unique: true
    t.check_constraint "level::text = ANY (ARRAY['bronze'::character varying, 'silver'::character varying, 'gold'::character varying, 'diamond'::character varying]::text[])", name: "exercise_badges_level_values"
  end

  create_table "exercise_sessions", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "student_id", null: false
    t.bigint "exercise_id", null: false
    t.string "status", default: "started", null: false
    t.integer "question_count", null: false
    t.integer "answered_count", default: 0, null: false
    t.integer "correct_count", default: 0, null: false
    t.integer "progress_percent", default: 0, null: false
    t.integer "score_percent"
    t.string "kind", default: "standard", null: false
    t.bigint "knowledge_gap_id"
    t.bigint "classroom_assignment_id"
    t.datetime "started_at", null: false
    t.datetime "completed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "hinted_question_ids", default: [], null: false, array: true
    t.uuid "client_copy_id"
    t.datetime "received_at"
    t.index ["classroom_assignment_id", "student_id"], name: "index_exercise_sessions_handed_in", where: "((status)::text = 'completed'::text)", include: ["score_percent"]
    t.index ["classroom_assignment_id"], name: "index_exercise_sessions_on_classroom_assignment_id"
    t.index ["completed_at"], name: "index_exercise_sessions_completed_on_completed_at", where: "((status)::text = 'completed'::text)", include: ["student_id", "score_percent"]
    t.index ["exercise_id"], name: "index_exercise_sessions_on_exercise_id"
    t.index ["knowledge_gap_id"], name: "index_exercise_sessions_on_knowledge_gap_id"
    t.index ["public_id"], name: "index_exercise_sessions_on_public_id", unique: true
    t.index ["started_at", "student_id"], name: "index_exercise_sessions_on_started_at_and_student_id"
    t.index ["student_id", "client_copy_id"], name: "index_exercise_sessions_on_student_and_client_copy", unique: true
    t.index ["student_id", "completed_at"], name: "index_exercise_sessions_on_student_id_and_completed_at"
    t.index ["student_id", "exercise_id"], name: "index_exercise_sessions_one_started", unique: true, where: "((status)::text = 'started'::text)"
    t.check_constraint "(kind::text = 'remediation'::text) = (knowledge_gap_id IS NOT NULL)", name: "exercise_sessions_remediation_iff_gap"
    t.check_constraint "kind::text = ANY (ARRAY['standard'::character varying, 'remediation'::character varying]::text[])", name: "exercise_sessions_kind_values"
    t.check_constraint "progress_percent >= 0 AND progress_percent <= 100", name: "exercise_sessions_progress_percent_range"
    t.check_constraint "question_count > 0", name: "exercise_sessions_question_count_positive"
    t.check_constraint "score_percent >= 0 AND score_percent <= 100", name: "exercise_sessions_score_percent_range"
    t.check_constraint "status::text <> 'completed'::text OR score_percent IS NOT NULL", name: "exercise_sessions_completed_has_score"
    t.check_constraint "status::text = ANY (ARRAY['started'::character varying, 'completed'::character varying, 'abandoned'::character varying]::text[])", name: "exercise_sessions_status_values"
  end

  create_table "exercises", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "essential_id"
    t.string "title", limit: 200, null: false
    t.text "statement"
    t.string "exercise_type", default: "fixation", null: false
    t.integer "position", null: false
    t.bigint "author_id", null: false
    t.string "status", default: "draft", null: false
    t.datetime "published_at"
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "course_id", null: false
    t.jsonb "statement_blocks"
    t.string "figure_key"
    t.bigint "subject_id"
    t.text "hint"
    t.index ["author_id"], name: "index_exercises_on_author_id"
    t.index ["course_id", "position"], name: "index_exercises_on_course_id_and_position", unique: true
    t.index ["course_id"], name: "index_exercises_on_course_id"
    t.index ["essential_id", "status"], name: "index_exercises_on_essential_id_and_status"
    t.index ["public_id"], name: "index_exercises_on_public_id", unique: true
    t.index ["status"], name: "index_exercises_on_status"
    t.index ["subject_id"], name: "index_exercises_on_subject_id"
    t.check_constraint "exercise_type::text = ANY (ARRAY['fixation'::character varying, 'evaluation'::character varying]::text[])", name: "exercises_exercise_type_values"
    t.check_constraint "hint IS NULL OR char_length(btrim(hint)) >= 1 AND char_length(btrim(hint)) <= 400", name: "exercises_hint_length"
    t.check_constraint "status::text = ANY (ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying]::text[])", name: "exercises_status_values"
    t.check_constraint "subject_id IS NULL OR essential_id IS NULL", name: "exercises_subject_without_essential"
  end

  create_table "growth_visits", force: :cascade do |t|
    t.string "source", limit: 24, null: false
    t.string "campaign", limit: 64
    t.bigint "student_id"
    t.datetime "created_at", null: false
    t.index ["created_at"], name: "index_growth_visits_on_created_at"
    t.index ["student_id"], name: "index_growth_visits_on_student_id", unique: true
  end

  create_table "health_samples", force: :cascade do |t|
    t.datetime "hour", null: false
    t.string "kind", limit: 8, null: false
    t.string "key", limit: 120, null: false
    t.integer "count", null: false
    t.integer "failures", default: 0, null: false
    t.bigint "duration_ms_sum", default: 0, null: false
    t.integer "duration_ms_max", default: 0, null: false
    t.integer "le_100", default: 0, null: false
    t.integer "le_200", default: 0, null: false
    t.integer "le_300", default: 0, null: false
    t.integer "le_500", default: 0, null: false
    t.integer "le_750", default: 0, null: false
    t.integer "le_1000", default: 0, null: false
    t.integer "le_1500", default: 0, null: false
    t.integer "le_2000", default: 0, null: false
    t.integer "le_3000", default: 0, null: false
    t.integer "le_10000", default: 0, null: false
    t.integer "gt_10000", default: 0, null: false
    t.index ["hour", "kind", "key"], name: "index_health_samples_on_hour_and_kind_and_key", unique: true
    t.index ["kind", "hour"], name: "index_health_samples_on_kind_and_hour"
    t.check_constraint "key::text !~ '[?=]'::text", name: "health_samples_key_is_not_a_url"
    t.check_constraint "kind::text = ANY (ARRAY['request'::character varying, 'job'::character varying, 'error'::character varying]::text[])", name: "health_samples_kind_values"
  end

  create_table "import_reports", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.string "kind", null: false
    t.integer "format_version"
    t.string "checksum_sha256", limit: 64
    t.string "status", default: "queued", null: false
    t.integer "total_count", default: 0, null: false
    t.integer "processed_count", default: 0, null: false
    t.integer "imported_count", default: 0, null: false
    t.integer "skipped_count", default: 0, null: false
    t.integer "error_count", default: 0, null: false
    t.jsonb "details", default: {}, null: false
    t.jsonb "import_errors", default: [], null: false
    t.bigint "imported_by_id", null: false
    t.datetime "started_at"
    t.datetime "finished_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "files", default: [], null: false
    t.index ["imported_by_id"], name: "index_import_reports_on_imported_by_id"
    t.index ["kind", "created_at"], name: "index_import_reports_on_kind_and_created_at"
    t.index ["kind"], name: "index_import_reports_one_running_per_kind", unique: true, where: "((status)::text = ANY ((ARRAY['queued'::character varying, 'validating'::character varying, 'importing'::character varying])::text[]))"
    t.index ["public_id"], name: "index_import_reports_on_public_id", unique: true
    t.check_constraint "(kind::text = ANY (ARRAY['classrooms'::character varying, 'school_codes'::character varying, 'classroom_links'::character varying]::text[])) OR checksum_sha256 IS NOT NULL", name: "import_reports_checksum_unless_generation"
    t.check_constraint "kind::text = ANY (ARRAY['schools'::character varying, 'course_tree'::character varying, 'exercises'::character varying, 'classrooms'::character varying, 'drenas'::character varying, 'school_codes'::character varying, 'classroom_links'::character varying]::text[])", name: "import_reports_kind_values"
    t.check_constraint "status::text <> 'completed'::text OR total_count = (imported_count + skipped_count + error_count)", name: "import_reports_completed_counts_add_up"
    t.check_constraint "status::text = ANY (ARRAY['queued'::character varying, 'validating'::character varying, 'importing'::character varying, 'completed'::character varying, 'rejected'::character varying, 'failed'::character varying]::text[])", name: "import_reports_status_values"
  end

  create_table "invitations", force: :cascade do |t|
    t.string "kind", null: false
    t.string "contact", limit: 10, null: false
    t.string "team_role"
    t.bigint "school_id"
    t.string "position"
    t.bigint "invited_by_id"
    t.string "token_digest", limit: 64, null: false
    t.datetime "expires_at", null: false
    t.datetime "accepted_at"
    t.bigint "accepted_user_id"
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["accepted_user_id"], name: "index_invitations_on_accepted_user_id"
    t.index ["invited_by_id"], name: "index_invitations_on_invited_by_id"
    t.index ["kind", "contact"], name: "index_invitations_one_pending", unique: true, where: "((accepted_at IS NULL) AND (revoked_at IS NULL))"
    t.index ["school_id"], name: "index_invitations_on_school_id"
    t.index ["token_digest"], name: "index_invitations_on_token_digest", unique: true
    t.check_constraint "\"position\"::text = ANY (ARRAY['head'::character varying, 'deputy'::character varying, 'educator'::character varying, 'secretary'::character varying]::text[])", name: "invitations_position_values"
    t.check_constraint "contact::text ~ '^0[157][0-9]{8}$'::text", name: "invitations_contact_format"
    t.check_constraint "kind::text <> 'school_staff'::text OR \"position\" IS NOT NULL", name: "invitations_staff_has_position"
    t.check_constraint "kind::text <> 'school_staff'::text OR school_id IS NOT NULL", name: "invitations_staff_has_school"
    t.check_constraint "kind::text <> 'team'::text OR team_role IS NOT NULL", name: "invitations_team_has_role"
    t.check_constraint "kind::text = ANY (ARRAY['team'::character varying, 'school_staff'::character varying]::text[])", name: "invitations_kind_values"
    t.check_constraint "team_role::text = ANY (ARRAY['admin'::character varying, 'content'::character varying, 'field'::character varying]::text[])", name: "invitations_team_role_values"
  end

  create_table "knowledge_gaps", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "student_id", null: false
    t.bigint "essential_id", null: false
    t.bigint "source_session_id", null: false
    t.string "status", default: "pending", null: false
    t.integer "failed_sessions_count", default: 1, null: false
    t.datetime "resolved_at"
    t.bigint "resolved_by_session_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["essential_id"], name: "index_knowledge_gaps_on_essential_id"
    t.index ["public_id"], name: "index_knowledge_gaps_on_public_id", unique: true
    t.index ["resolved_by_session_id"], name: "index_knowledge_gaps_on_resolved_by_session_id"
    t.index ["source_session_id"], name: "index_knowledge_gaps_on_source_session_id"
    t.index ["student_id", "essential_id"], name: "index_knowledge_gaps_one_pending", unique: true, where: "((status)::text = 'pending'::text)"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying, 'remediated'::character varying, 'self_corrected'::character varying]::text[])", name: "knowledge_gaps_status_values"
  end

  create_table "known_device_accounts", force: :cascade do |t|
    t.bigint "known_device_id", null: false
    t.bigint "user_id", null: false
    t.string "public_id", limit: 14, null: false
    t.datetime "last_used_at", null: false
    t.datetime "created_at", null: false
    t.index ["known_device_id", "user_id"], name: "index_known_device_accounts_on_known_device_id_and_user_id", unique: true
    t.index ["last_used_at"], name: "index_known_device_accounts_on_last_used_at"
    t.index ["public_id"], name: "index_known_device_accounts_on_public_id", unique: true
    t.index ["user_id"], name: "index_known_device_accounts_on_user_id"
  end

  create_table "known_devices", force: :cascade do |t|
    t.string "token_digest", limit: 64, null: false
    t.datetime "created_at", null: false
    t.index ["token_digest"], name: "index_known_devices_on_token_digest", unique: true
  end

  create_table "level_series", force: :cascade do |t|
    t.bigint "level_id", null: false
    t.bigint "series_id", null: false
    t.datetime "created_at", null: false
    t.index ["level_id", "series_id"], name: "index_level_series_on_level_id_and_series_id", unique: true
    t.index ["series_id"], name: "index_level_series_on_series_id"
  end

  create_table "levels", force: :cascade do |t|
    t.string "name", limit: 20, null: false
    t.string "slug", null: false
    t.integer "position", null: false
    t.string "cycle", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "study_room_pilot", default: false, null: false
    t.index ["name"], name: "index_levels_on_name", unique: true
    t.index ["position"], name: "index_levels_on_position", unique: true
    t.index ["slug"], name: "index_levels_on_slug", unique: true
    t.check_constraint "cycle::text = ANY (ARRAY['first'::character varying, 'second'::character varying]::text[])", name: "levels_cycle_values"
  end

  create_table "login_attempts", force: :cascade do |t|
    t.string "contact", limit: 20, null: false
    t.bigint "user_id"
    t.string "ip_address", limit: 45
    t.boolean "succeeded", null: false
    t.string "kind", null: false
    t.datetime "created_at", null: false
    t.index ["contact", "created_at"], name: "index_login_attempts_on_contact_and_created_at"
    t.index ["user_id"], name: "index_login_attempts_on_user_id"
    t.check_constraint "kind::text = ANY (ARRAY['pin'::character varying, 'second_factor'::character varying]::text[])", name: "login_attempts_kind_values"
  end

  create_table "materials", force: :cascade do |t|
    t.string "name", limit: 40, null: false
    t.string "shortname", limit: 10, null: false
    t.string "slug", null: false
    t.string "category", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "position"
    t.index ["name"], name: "index_materials_on_name", unique: true
    t.index ["shortname"], name: "index_materials_on_shortname", unique: true
    t.index ["slug"], name: "index_materials_on_slug", unique: true
    t.check_constraint "category::text = ANY (ARRAY['literature'::character varying, 'science'::character varying, 'other'::character varying]::text[])", name: "materials_category_values"
  end

  create_table "message_classrooms", force: :cascade do |t|
    t.bigint "message_id", null: false
    t.bigint "classroom_id", null: false
    t.index ["classroom_id"], name: "index_message_classrooms_on_classroom_id"
    t.index ["message_id", "classroom_id"], name: "index_message_classrooms_on_message_id_and_classroom_id", unique: true
  end

  create_table "message_dismissals", force: :cascade do |t|
    t.bigint "message_id", null: false
    t.bigint "user_id", null: false
    t.datetime "dismissed_at", null: false
    t.index ["message_id", "user_id"], name: "index_message_dismissals_on_message_id_and_user_id", unique: true
    t.index ["user_id"], name: "index_message_dismissals_on_user_id"
  end

  create_table "message_illustrations", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.string "name", limit: 30, null: false
    t.string "view_box", null: false
    t.jsonb "shapes", null: false
    t.bigint "created_by_id", null: false
    t.datetime "retired_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_message_illustrations_on_created_by_id"
    t.index ["public_id"], name: "index_message_illustrations_on_public_id", unique: true
    t.check_constraint "\nCASE\n    WHEN jsonb_typeof(shapes) = 'array'::text THEN jsonb_array_length(shapes) <= 500\n    ELSE true\nEND", name: "message_illustrations_shapes_max"
    t.check_constraint "btrim(name::text) <> ''::text", name: "message_illustrations_name_present"
    t.check_constraint "jsonb_typeof(shapes) = 'array'::text", name: "message_illustrations_shapes_array"
  end

  create_table "messages", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "author_id", null: false
    t.string "title", limit: 60, null: false
    t.string "body", limit: 140, null: false
    t.string "audience", null: false
    t.bigint "school_id"
    t.string "status", null: false
    t.string "illustration"
    t.datetime "published_at"
    t.datetime "ends_at"
    t.datetime "edited_at"
    t.datetime "withdrawn_at"
    t.bigint "withdrawn_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "theme", default: "ciel", null: false
    t.bigint "illustration_id"
    t.boolean "push_requested", default: false, null: false
    t.index ["author_id", "created_at"], name: "index_messages_on_author_id_and_created_at"
    t.index ["illustration_id"], name: "index_messages_on_illustration_id"
    t.index ["public_id"], name: "index_messages_on_public_id", unique: true
    t.index ["school_id"], name: "index_messages_on_school_id"
    t.index ["status", "published_at"], name: "index_messages_on_status_and_published_at"
    t.check_constraint "(status::text <> ALL (ARRAY['scheduled'::character varying, 'published'::character varying]::text[])) OR ends_at IS NOT NULL", name: "messages_ends_at_when_live"
    t.check_constraint "(status::text <> ALL (ARRAY['scheduled'::character varying, 'published'::character varying]::text[])) OR published_at IS NOT NULL", name: "messages_published_at_when_live"
    t.check_constraint "(status::text = 'withdrawn'::text) = (withdrawn_at IS NOT NULL AND withdrawn_by_id IS NOT NULL)", name: "messages_withdrawn_iff_withdrawal"
    t.check_constraint "audience::text <> 'classrooms'::text OR school_id IS NOT NULL", name: "messages_classrooms_need_school"
    t.check_constraint "audience::text = ANY (ARRAY['all'::character varying, 'students'::character varying, 'teachers'::character varying, 'school_admins'::character varying, 'classrooms'::character varying]::text[])", name: "messages_audience_values"
    t.check_constraint "btrim(body::text) <> ''::text", name: "messages_body_present"
    t.check_constraint "btrim(title::text) <> ''::text", name: "messages_title_present"
    t.check_constraint "ends_at IS NULL OR published_at IS NULL OR ends_at > published_at", name: "messages_ends_at_window"
    t.check_constraint "illustration::text = ANY (ARRAY['info'::character varying, 'calendar'::character varying, 'homework'::character varying, 'sheets'::character varying, 'exam'::character varying, 'meeting'::character varying, 'celebration'::character varying, 'holidays'::character varying]::text[])", name: "messages_illustration_values"
    t.check_constraint "num_nonnulls(illustration, illustration_id) = 1", name: "messages_one_illustration"
    t.check_constraint "status::text = ANY (ARRAY['draft'::character varying, 'scheduled'::character varying, 'published'::character varying, 'archived'::character varying, 'withdrawn'::character varying]::text[])", name: "messages_status_values"
    t.check_constraint "theme::text = ANY (ARRAY['ciel'::character varying, 'lagune'::character varying, 'menthe'::character varying, 'citron'::character varying, 'mangue'::character varying, 'corail'::character varying, 'hibiscus'::character varying, 'lavande'::character varying, 'indigo'::character varying, 'nuit'::character varying]::text[])", name: "messages_theme_values"
  end

  create_table "offline_pack_deliveries", force: :cascade do |t|
    t.bigint "student_id", null: false
    t.bigint "exercise_id", null: false
    t.datetime "first_delivered_at", null: false
    t.datetime "last_delivered_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["exercise_id"], name: "index_offline_pack_deliveries_on_exercise_id"
    t.index ["student_id", "exercise_id"], name: "index_offline_pack_deliveries_on_student_and_exercise", unique: true
  end

  create_table "pin_recovery_codes", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "issued_by_id", null: false
    t.string "code_digest", limit: 64, null: false
    t.datetime "expires_at", null: false
    t.integer "failed_attempts", default: 0, null: false
    t.datetime "used_at"
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.index ["issued_by_id"], name: "index_pin_recovery_codes_on_issued_by_id"
    t.index ["user_id"], name: "index_pin_recovery_codes_one_active", unique: true, where: "((used_at IS NULL) AND (revoked_at IS NULL))"
  end

  create_table "private_study_room_invitations", force: :cascade do |t|
    t.bigint "private_study_room_id", null: false
    t.string "public_id", limit: 14, null: false
    t.string "code_digest", limit: 64, null: false
    t.string "role", limit: 7, null: false
    t.string "guest_name", limit: 80
    t.datetime "expires_at", null: false
    t.datetime "activated_at"
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["code_digest"], name: "index_private_study_room_invitations_on_code_digest", unique: true
    t.index ["private_study_room_id"], name: "index_private_study_room_invitations_on_private_study_room_id"
    t.index ["public_id"], name: "index_private_study_room_invitations_on_public_id", unique: true
    t.check_constraint "(role::text = 'teacher'::text) = (guest_name IS NOT NULL)", name: "study_room_invitation_guest_name"
    t.check_constraint "role::text = ANY (ARRAY['student'::character varying, 'teacher'::character varying]::text[])", name: "study_room_invitation_role"
  end

  create_table "private_study_room_memberships", force: :cascade do |t|
    t.bigint "private_study_room_id", null: false
    t.bigint "student_id", null: false
    t.boolean "admin", default: false, null: false
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["private_study_room_id", "student_id"], name: "index_study_room_memberships_on_room_and_student", unique: true
    t.index ["student_id"], name: "index_private_study_room_memberships_on_student_id"
  end

  create_table "private_study_rooms", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.string "name", limit: 80, null: false
    t.bigint "owner_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["owner_id"], name: "index_private_study_rooms_on_owner_id"
    t.index ["public_id"], name: "index_private_study_rooms_on_public_id", unique: true
  end

  create_table "push_approval_recipients", force: :cascade do |t|
    t.bigint "push_approval_id", null: false
    t.bigint "user_id", null: false
    t.string "object_key", null: false
    t.index ["push_approval_id", "user_id", "object_key"], name: "index_push_approval_recipients_unique", unique: true
    t.index ["user_id"], name: "index_push_approval_recipients_on_user_id"
  end

  create_table "push_approvals", force: :cascade do |t|
    t.date "on_date", null: false
    t.string "motive", null: false
    t.bigint "approved_by_id", null: false
    t.datetime "approved_at", null: false
    t.integer "recipients_count", default: 0, null: false
    t.index ["approved_by_id"], name: "index_push_approvals_on_approved_by_id"
    t.index ["on_date", "motive"], name: "index_push_approvals_on_on_date_and_motive", unique: true
    t.check_constraint "motive::text = ANY (ARRAY['quiz_prep'::character varying, 'assignment_due'::character varying, 'assignment_new'::character varying, 'unfinished'::character varying, 'result'::character varying, 'inactive'::character varying]::text[])", name: "push_approvals_motive_check"
  end

  create_table "push_deliveries", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "motive", null: false
    t.string "object_key", null: false
    t.datetime "sent_at", null: false
    t.string "status", null: false
    t.index ["sent_at"], name: "index_push_deliveries_on_sent_at"
    t.index ["user_id", "motive", "object_key"], name: "index_push_deliveries_on_user_motive_object", unique: true
    t.index ["user_id", "sent_at"], name: "index_push_deliveries_on_user_id_and_sent_at"
    t.check_constraint "motive::text = ANY (ARRAY['inactive'::character varying, 'assignment_due'::character varying, 'assignment_new'::character varying, 'quiz_prep'::character varying, 'announcement'::character varying, 'result'::character varying, 'unfinished'::character varying, 'teacher_assignment'::character varying]::text[])", name: "push_deliveries_motive_check"
    t.check_constraint "status::text = ANY (ARRAY['delivered'::character varying, 'gone'::character varying, 'retry'::character varying, 'failed'::character varying, 'disabled'::character varying, 'not_configured'::character varying]::text[])", name: "push_deliveries_status_check"
  end

  create_table "push_motive_setting_changes", force: :cascade do |t|
    t.string "motive", null: false
    t.boolean "automatic", null: false
    t.bigint "changed_by_id", null: false
    t.datetime "changed_at", null: false
    t.index ["changed_at"], name: "index_push_motive_setting_changes_on_changed_at"
    t.index ["changed_by_id"], name: "index_push_motive_setting_changes_on_changed_by_id"
    t.check_constraint "motive::text = ANY (ARRAY['quiz_prep'::character varying, 'assignment_due'::character varying, 'assignment_new'::character varying, 'announcement'::character varying, 'unfinished'::character varying, 'result'::character varying, 'inactive'::character varying, 'teacher_assignment'::character varying]::text[])", name: "push_motive_setting_changes_motive_check"
  end

  create_table "push_motive_settings", force: :cascade do |t|
    t.string "motive", null: false
    t.boolean "automatic", default: false, null: false
    t.bigint "updated_by_id", null: false
    t.datetime "updated_at", null: false
    t.index ["motive"], name: "index_push_motive_settings_on_motive", unique: true
    t.index ["updated_by_id"], name: "index_push_motive_settings_on_updated_by_id"
    t.check_constraint "motive::text = ANY (ARRAY['quiz_prep'::character varying, 'assignment_due'::character varying, 'assignment_new'::character varying, 'announcement'::character varying, 'unfinished'::character varying, 'result'::character varying, 'inactive'::character varying, 'teacher_assignment'::character varying]::text[])", name: "push_motive_settings_motive_check"
  end

  create_table "push_preferences", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.datetime "turned_off_at"
    t.datetime "invitation_postponed_until"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id"], name: "index_push_preferences_on_user_id", unique: true
  end

  create_table "push_subscriptions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "session_id"
    t.text "endpoint", null: false
    t.string "p256dh", null: false
    t.string "auth", null: false
    t.datetime "last_success_at"
    t.integer "failure_count", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["endpoint"], name: "index_push_subscriptions_on_endpoint", unique: true
    t.index ["session_id"], name: "index_push_subscriptions_on_session_id"
    t.index ["user_id"], name: "index_push_subscriptions_on_user_id"
  end

  create_table "question_attempts", force: :cascade do |t|
    t.bigint "exercise_session_id", null: false
    t.bigint "question_id", null: false
    t.bigint "selected_answer_ids", null: false, array: true
    t.boolean "correct", null: false
    t.datetime "answered_at", null: false
    t.string "response_text", limit: 2000
    t.boolean "unanswered", default: false, null: false
    t.string "blank_responses", default: [], null: false, array: true
    t.boolean "blank_results", default: [], null: false, array: true
    t.index ["exercise_session_id", "question_id"], name: "index_question_attempts_on_exercise_session_id_and_question_id", unique: true
    t.index ["question_id"], name: "index_question_attempts_on_question_id"
    t.check_constraint "unanswered OR cardinality(selected_answer_ids) > 0 OR response_text IS NOT NULL", name: "question_attempts_selected_answer_ids_present"
  end

  create_table "question_images", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "question_id"
    t.string "alt", limit: 150
    t.string "content_type", null: false
    t.integer "byte_size", null: false
    t.integer "width", null: false
    t.integer "height", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["public_id"], name: "index_question_images_on_public_id", unique: true
    t.index ["question_id"], name: "index_question_images_on_question_id", unique: true, where: "(question_id IS NOT NULL)"
    t.check_constraint "byte_size >= 1 AND byte_size <= 307200", name: "question_images_byte_size"
    t.check_constraint "content_type::text = ANY (ARRAY['image/jpeg'::character varying, 'image/png'::character varying, 'image/webp'::character varying]::text[])", name: "question_images_content_type_values"
    t.check_constraint "width >= 1 AND width <= 1200 AND height >= 1 AND height <= 1200", name: "question_images_sides"
  end

  create_table "questions", force: :cascade do |t|
    t.bigint "exercise_id", null: false
    t.integer "position", null: false
    t.text "content", null: false
    t.text "explanation"
    t.string "question_type", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "image_description", limit: 150
    t.decimal "numeric_tolerance", precision: 12, scale: 4
    t.decimal "points", precision: 4, scale: 1, default: "1.0", null: false
    t.string "unit", limit: 10
    t.string "starter", limit: 150
    t.string "criteria", default: [], null: false, array: true
    t.string "hint", limit: 500
    t.index ["exercise_id", "position"], name: "index_questions_on_exercise_id_and_position", unique: true
    t.check_constraint "image_description IS NULL OR char_length(btrim(image_description::text)) >= 1", name: "questions_image_description_present"
    t.check_constraint "numeric_tolerance >= 0::numeric", name: "questions_numeric_tolerance_positive"
    t.check_constraint "points >= 0.5 AND points <= 20::numeric AND (points * 2::numeric) = round(points * 2::numeric)", name: "questions_points_range"
    t.check_constraint "question_type::text = ANY (ARRAY['true_false'::character varying, 'single_choice'::character varying, 'multiple_correct_2'::character varying, 'multiple_correct_3'::character varying, 'fill_blank'::character varying, 'numeric'::character varying, 'ordering'::character varying, 'matching'::character varying, 'select'::character varying, 'written'::character varying, 'notebook'::character varying]::text[])", name: "questions_question_type_values"
  end

  create_table "referral_shares", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "channel", null: false
    t.datetime "created_at", default: -> { "CURRENT_TIMESTAMP" }, null: false
    t.index ["created_at"], name: "index_referral_shares_on_created_at"
    t.index ["user_id", "created_at"], name: "index_referral_shares_on_user_id_and_created_at"
    t.check_constraint "channel::text = ANY (ARRAY['whatsapp'::character varying, 'sms'::character varying, 'copy'::character varying, 'native'::character varying]::text[])", name: "referral_shares_channel_values"
  end

  create_table "referrals", force: :cascade do |t|
    t.bigint "referrer_id", null: false
    t.bigint "referee_id", null: false
    t.bigint "school_id", null: false
    t.string "source", null: false
    t.datetime "created_at", default: -> { "CURRENT_TIMESTAMP" }, null: false
    t.index ["created_at"], name: "index_referrals_on_created_at"
    t.index ["referee_id"], name: "index_referrals_on_referee_id", unique: true
    t.index ["referrer_id"], name: "index_referrals_on_referrer_id"
    t.index ["school_id"], name: "index_referrals_on_school_id"
    t.check_constraint "referrer_id <> referee_id", name: "referrals_not_self"
    t.check_constraint "source::text = ANY (ARRAY['link'::character varying, 'sponsor'::character varying]::text[])", name: "referrals_source_values"
  end

  create_table "revision_campaign_contacts", force: :cascade do |t|
    t.bigint "revision_campaign_id", null: false
    t.string "phone", limit: 10, null: false
    t.datetime "created_at", null: false
    t.index ["revision_campaign_id", "phone"], name: "index_revision_campaign_contacts_on_campaign_and_phone", unique: true
    t.check_constraint "phone::text ~ '^0[157][0-9]{8}$'::text", name: "revision_campaign_contacts_phone_format"
  end

  create_table "revision_campaign_destinations", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "revision_campaign_id", null: false
    t.string "url", limit: 255, null: false
    t.bigint "author_id", null: false
    t.datetime "created_at", null: false
    t.index ["author_id"], name: "index_revision_campaign_destinations_on_author_id"
    t.index ["public_id"], name: "index_revision_campaign_destinations_on_public_id", unique: true
    t.index ["revision_campaign_id", "id"], name: "index_revision_campaign_destinations_on_campaign"
    t.check_constraint "url::text ~ '^https://chat[.]whatsapp[.]com/[A-Za-z0-9]+$'::text", name: "revision_campaign_destinations_url_format"
  end

  create_table "revision_campaigns", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "essential_id"
    t.string "short_path", limit: 40, null: false
    t.string "status", limit: 16, default: "draft", null: false
    t.bigint "author_id", null: false
    t.datetime "published_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_revision_campaigns_on_author_id"
    t.index ["essential_id"], name: "index_revision_campaigns_on_essential_id"
    t.index ["public_id"], name: "index_revision_campaigns_on_public_id", unique: true
    t.index ["short_path"], name: "index_revision_campaigns_on_short_path", unique: true
    t.check_constraint "short_path::text ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'::text", name: "revision_campaigns_short_path_format"
    t.check_constraint "status::text = ANY (ARRAY['draft'::character varying, 'active'::character varying, 'closed'::character varying]::text[])", name: "revision_campaigns_status_values"
  end

  create_table "school_holidays", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.date "starts_on", null: false
    t.date "ends_on", null: false
    t.string "label", limit: 60, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["public_id"], name: "index_school_holidays_on_public_id", unique: true
    t.index ["starts_on"], name: "index_school_holidays_on_starts_on"
    t.check_constraint "ends_on >= starts_on", name: "school_holidays_ends_on_not_before_starts_on"
  end

  create_table "school_join_requests", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "teacher_id", null: false
    t.bigint "school_id", null: false
    t.string "status", default: "pending", null: false
    t.datetime "decided_at"
    t.bigint "decided_by_id"
    t.string "decided_via"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["decided_by_id"], name: "index_school_join_requests_on_decided_by_id"
    t.index ["public_id"], name: "index_school_join_requests_on_public_id", unique: true
    t.index ["school_id", "status"], name: "index_school_join_requests_on_school_id_and_status"
    t.index ["teacher_id"], name: "index_school_join_requests_on_teacher_id", unique: true
    t.check_constraint "(status::text = 'pending'::text) = (decided_at IS NULL)", name: "school_join_requests_decided_iff_not_pending"
    t.check_constraint "decided_via::text = ANY (ARRAY['team'::character varying, 'sponsor'::character varying, 'auto'::character varying]::text[])", name: "school_join_requests_decided_via_values"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying]::text[])", name: "school_join_requests_status_values"
  end

  create_table "school_staffs", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "school_id", null: false
    t.bigint "invited_by_id"
    t.datetime "created_at", null: false
    t.string "joined_via", default: "invitation", null: false
    t.datetime "archived_at"
    t.bigint "archived_by_id"
    t.string "position", null: false
    t.index ["archived_at"], name: "index_school_staffs_on_archived_at", where: "(archived_at IS NOT NULL)"
    t.index ["archived_by_id"], name: "index_school_staffs_on_archived_by_id"
    t.index ["invited_by_id"], name: "index_school_staffs_on_invited_by_id"
    t.index ["school_id", "joined_via"], name: "index_school_staffs_on_school_id_and_joined_via", where: "(archived_at IS NULL)"
    t.index ["school_id"], name: "index_school_staffs_on_school_id"
    t.index ["school_id"], name: "index_school_staffs_one_active_head", unique: true, where: "(((\"position\")::text = 'head'::text) AND (archived_at IS NULL))"
    t.index ["user_id"], name: "index_school_staffs_on_user_id", unique: true
    t.check_constraint "(archived_at IS NULL) = (archived_by_id IS NULL)", name: "school_staffs_archived_together"
    t.check_constraint "\"position\"::text = ANY (ARRAY['head'::character varying, 'deputy'::character varying, 'educator'::character varying, 'secretary'::character varying]::text[])", name: "school_staffs_position_values"
    t.check_constraint "joined_via::text = ANY (ARRAY['invitation'::character varying, 'code'::character varying]::text[])", name: "school_staffs_joined_via_values"
  end

  create_table "schools", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "drena_id", null: false
    t.string "name", limit: 150, null: false
    t.string "sigle", limit: 20
    t.string "school_type", null: false
    t.string "cycle", default: "both", null: false
    t.string "status", default: "active", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "school_code", limit: 6, null: false
    t.datetime "school_code_rotated_at"
    t.string "national_code", limit: 6
    t.string "direction_invite_token", limit: 12, default: -> { "substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)" }, null: false
    t.string "team_invite_token", limit: 12, default: -> { "substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)" }, null: false
    t.index "translate(lower((name)::text), 'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ'::text, 'aaaceeeeiioouuuyaaaceeeeiioouuuy'::text) gin_trgm_ops", name: "index_schools_on_searchable_name", using: :gin
    t.index "translate(lower((sigle)::text), 'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ'::text, 'aaaceeeeiioouuuyaaaceeeeiioouuuy'::text) gin_trgm_ops", name: "index_schools_on_searchable_sigle", using: :gin
    t.index ["direction_invite_token"], name: "index_schools_on_direction_invite_token", unique: true
    t.index ["drena_id", "name"], name: "index_schools_on_drena_id_and_name", unique: true
    t.index ["drena_id"], name: "index_schools_on_drena_id"
    t.index ["national_code"], name: "index_schools_on_national_code", unique: true, where: "(national_code IS NOT NULL)"
    t.index ["national_code"], name: "index_schools_on_national_code_trigram", opclass: :gin_trgm_ops, using: :gin
    t.index ["public_id"], name: "index_schools_on_public_id", unique: true
    t.index ["school_code"], name: "index_schools_on_school_code", unique: true
    t.index ["team_invite_token"], name: "index_schools_on_team_invite_token", unique: true
    t.check_constraint "cycle::text = ANY (ARRAY['first'::character varying, 'both'::character varying]::text[])", name: "schools_cycle_values"
    t.check_constraint "direction_invite_token::text ~ '^[0-9a-f]{12}$'::text", name: "schools_direction_invite_token_format"
    t.check_constraint "national_code::text ~ '^[0-9]{6}$'::text", name: "schools_national_code_format"
    t.check_constraint "school_code::text ~ '^[a-hj-np-z2-9]{6}$'::text", name: "schools_school_code_format"
    t.check_constraint "school_type::text = ANY (ARRAY['public'::character varying, 'private'::character varying, 'mixed'::character varying]::text[])", name: "schools_school_type_values"
    t.check_constraint "status::text = ANY (ARRAY['draft'::character varying, 'active'::character varying, 'inactive'::character varying]::text[])", name: "schools_status_values"
    t.check_constraint "team_invite_token::text ~ '^[0-9a-f]{12}$'::text", name: "schools_team_invite_token_format"
  end

  create_table "series", force: :cascade do |t|
    t.string "name", limit: 10, null: false
    t.string "slug", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["name"], name: "index_series_on_name", unique: true
    t.index ["slug"], name: "index_series_on_slug", unique: true
  end

  create_table "sessions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "token_digest", limit: 64, null: false
    t.string "ip_address", limit: 45
    t.string "user_agent", limit: 255
    t.datetime "created_at", null: false
    t.datetime "last_seen_at", null: false
    t.datetime "second_factor_verified_at"
    t.bigint "current_school_id"
    t.index ["token_digest"], name: "index_sessions_on_token_digest", unique: true
    t.index ["user_id"], name: "index_sessions_on_user_id"
  end

  create_table "signup_attributions", force: :cascade do |t|
    t.bigint "student_id", null: false
    t.bigint "classroom_id", null: false
    t.string "source", null: false
    t.bigint "inviter_id"
    t.datetime "created_at", default: -> { "now()" }, null: false
    t.index ["classroom_id"], name: "index_signup_attributions_on_classroom_id"
    t.index ["created_at"], name: "index_signup_attributions_on_created_at"
    t.index ["inviter_id"], name: "index_signup_attributions_on_inviter_id", where: "(inviter_id IS NOT NULL)"
    t.index ["student_id"], name: "index_signup_attributions_on_student_id", unique: true
    t.check_constraint "inviter_id IS NULL OR inviter_id <> student_id", name: "signup_attributions_inviter_not_self"
    t.check_constraint "inviter_id IS NULL OR source::text = 'student_invite'::text", name: "signup_attributions_inviter_only_for_invite"
    t.check_constraint "source::text = ANY (ARRAY['qr'::character varying, 'student_invite'::character varying, 'teacher_link'::character varying, 'code'::character varying, 'cold'::character varying]::text[])", name: "signup_attributions_source_known"
  end

  create_table "solid_cable_messages", force: :cascade do |t|
    t.binary "channel", null: false
    t.binary "payload", null: false
    t.datetime "created_at", null: false
    t.bigint "channel_hash", null: false
    t.index ["channel"], name: "index_solid_cable_messages_on_channel"
    t.index ["channel_hash"], name: "index_solid_cable_messages_on_channel_hash"
    t.index ["created_at"], name: "index_solid_cable_messages_on_created_at"
  end

  create_table "solid_cache_entries", force: :cascade do |t|
    t.binary "key", null: false
    t.binary "value", null: false
    t.datetime "created_at", null: false
    t.bigint "key_hash", null: false
    t.integer "byte_size", null: false
    t.index ["byte_size"], name: "index_solid_cache_entries_on_byte_size"
    t.index ["key_hash", "byte_size"], name: "index_solid_cache_entries_on_key_hash_and_byte_size"
    t.index ["key_hash"], name: "index_solid_cache_entries_on_key_hash", unique: true
  end

  create_table "solid_queue_batch_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.bigint "batch_id", null: false
    t.datetime "created_at", null: false
    t.index ["batch_id"], name: "index_solid_queue_batch_executions_on_batch_id"
    t.index ["job_id"], name: "index_solid_queue_batch_executions_on_job_id", unique: true
  end

  create_table "solid_queue_batches", force: :cascade do |t|
    t.string "active_job_batch_id"
    t.string "description"
    t.text "on_finish"
    t.text "on_success"
    t.text "on_failure"
    t.text "metadata"
    t.integer "total_jobs", default: 0, null: false
    t.integer "completed_jobs", default: 0, null: false
    t.integer "failed_jobs", default: 0, null: false
    t.datetime "enqueued_at"
    t.datetime "finished_at"
    t.datetime "failed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["active_job_batch_id"], name: "index_solid_queue_batches_on_active_job_batch_id", unique: true
    t.index ["finished_at"], name: "index_solid_queue_batches_on_finished_at"
  end

  create_table "solid_queue_blocked_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.string "concurrency_key", null: false
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.index ["concurrency_key", "priority", "job_id"], name: "index_solid_queue_blocked_executions_for_release"
    t.index ["expires_at", "concurrency_key"], name: "index_solid_queue_blocked_executions_for_maintenance"
    t.index ["job_id"], name: "index_solid_queue_blocked_executions_on_job_id", unique: true
  end

  create_table "solid_queue_claimed_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.bigint "process_id"
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_claimed_executions_on_job_id", unique: true
    t.index ["process_id", "job_id"], name: "index_solid_queue_claimed_executions_on_process_id_and_job_id"
  end

  create_table "solid_queue_failed_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.text "error"
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_failed_executions_on_job_id", unique: true
  end

  create_table "solid_queue_jobs", force: :cascade do |t|
    t.string "queue_name", null: false
    t.string "class_name", null: false
    t.text "arguments"
    t.integer "priority", default: 0, null: false
    t.string "active_job_id"
    t.datetime "scheduled_at"
    t.datetime "finished_at"
    t.string "concurrency_key"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "batch_id"
    t.index ["active_job_id"], name: "index_solid_queue_jobs_on_active_job_id"
    t.index ["batch_id"], name: "index_solid_queue_jobs_on_batch_id"
    t.index ["class_name"], name: "index_solid_queue_jobs_on_class_name"
    t.index ["finished_at"], name: "index_solid_queue_jobs_on_finished_at"
    t.index ["queue_name", "finished_at"], name: "index_solid_queue_jobs_for_filtering"
    t.index ["scheduled_at", "finished_at"], name: "index_solid_queue_jobs_for_alerting"
  end

  create_table "solid_queue_pauses", force: :cascade do |t|
    t.string "queue_name", null: false
    t.datetime "created_at", null: false
    t.index ["queue_name"], name: "index_solid_queue_pauses_on_queue_name", unique: true
  end

  create_table "solid_queue_processes", force: :cascade do |t|
    t.string "kind", null: false
    t.datetime "last_heartbeat_at", null: false
    t.bigint "supervisor_id"
    t.integer "pid", null: false
    t.string "hostname"
    t.text "metadata"
    t.datetime "created_at", null: false
    t.string "name", null: false
    t.index ["last_heartbeat_at"], name: "index_solid_queue_processes_on_last_heartbeat_at"
    t.index ["name", "supervisor_id"], name: "index_solid_queue_processes_on_name_and_supervisor_id", unique: true
    t.index ["supervisor_id"], name: "index_solid_queue_processes_on_supervisor_id"
  end

  create_table "solid_queue_ready_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_ready_executions_on_job_id", unique: true
    t.index ["priority", "job_id"], name: "index_solid_queue_poll_all"
    t.index ["queue_name", "priority", "job_id"], name: "index_solid_queue_poll_by_queue"
  end

  create_table "solid_queue_recurring_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "task_key", null: false
    t.datetime "run_at", null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_recurring_executions_on_job_id", unique: true
    t.index ["task_key", "run_at"], name: "index_solid_queue_recurring_executions_on_task_key_and_run_at", unique: true
  end

  create_table "solid_queue_recurring_tasks", force: :cascade do |t|
    t.string "key", null: false
    t.string "schedule", null: false
    t.string "command", limit: 2048
    t.string "class_name"
    t.text "arguments"
    t.string "queue_name"
    t.integer "priority", default: 0
    t.boolean "static", default: true, null: false
    t.text "description"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["key"], name: "index_solid_queue_recurring_tasks_on_key", unique: true
    t.index ["static"], name: "index_solid_queue_recurring_tasks_on_static"
  end

  create_table "solid_queue_scheduled_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.datetime "scheduled_at", null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_scheduled_executions_on_job_id", unique: true
    t.index ["scheduled_at", "priority", "job_id"], name: "index_solid_queue_dispatch_all"
  end

  create_table "solid_queue_semaphores", force: :cascade do |t|
    t.string "key", null: false
    t.integer "value", default: 1, null: false
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["expires_at"], name: "index_solid_queue_semaphores_on_expires_at"
    t.index ["key", "value"], name: "index_solid_queue_semaphores_on_key_and_value"
    t.index ["key"], name: "index_solid_queue_semaphores_on_key", unique: true
  end

  create_table "student_invite_codes", force: :cascade do |t|
    t.bigint "student_id", null: false
    t.string "code", limit: 8, null: false
    t.datetime "created_at", default: -> { "now()" }, null: false
    t.index ["code"], name: "index_student_invite_codes_on_code", unique: true
    t.index ["student_id"], name: "index_student_invite_codes_on_student_id", unique: true
    t.check_constraint "code::text ~ '^[a-hjkmnp-z2-9]{8}$'::text", name: "student_invite_codes_code_format"
  end

  create_table "study_room_answer_keys", force: :cascade do |t|
    t.bigint "study_room_session_id", null: false
    t.jsonb "entries", default: {}, null: false
    t.bigint "published_by_id"
    t.bigint "published_by_invitation_id"
    t.datetime "published_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["published_by_id"], name: "index_study_room_answer_keys_on_published_by_id"
    t.index ["published_by_invitation_id"], name: "index_study_room_answer_keys_on_published_by_invitation_id"
    t.index ["study_room_session_id"], name: "index_study_room_answer_keys_on_study_room_session_id", unique: true
    t.check_constraint "(published_by_id IS NOT NULL) <> (published_by_invitation_id IS NOT NULL)", name: "study_answer_keys_one_author"
  end

  create_table "study_room_copies", force: :cascade do |t|
    t.bigint "study_room_session_id", null: false
    t.bigint "student_id", null: false
    t.jsonb "answers", default: {}, null: false
    t.integer "revision", default: 0, null: false
    t.datetime "saved_at", null: false
    t.datetime "frozen_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["student_id"], name: "index_study_room_copies_on_student_id"
    t.index ["study_room_session_id", "student_id"], name: "study_copies_session_student", unique: true
    t.check_constraint "revision >= 0", name: "study_copies_revision"
  end

  create_table "study_room_grades", force: :cascade do |t|
    t.bigint "study_room_session_id", null: false
    t.bigint "student_id", null: false
    t.decimal "mark", precision: 4, scale: 2
    t.text "comment"
    t.bigint "graded_by_id"
    t.bigint "graded_by_invitation_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "question_points", default: {}, null: false
    t.index ["graded_by_id"], name: "index_study_room_grades_on_graded_by_id"
    t.index ["graded_by_invitation_id"], name: "index_study_room_grades_on_graded_by_invitation_id"
    t.index ["student_id"], name: "index_study_room_grades_on_student_id"
    t.index ["study_room_session_id", "student_id"], name: "study_grades_session_student", unique: true
    t.check_constraint "(graded_by_id IS NOT NULL) <> (graded_by_invitation_id IS NOT NULL)", name: "study_grades_one_author"
    t.check_constraint "mark IS NOT NULL OR comment IS NOT NULL", name: "study_grades_content"
    t.check_constraint "jsonb_typeof(question_points) = 'object'::text", name: "study_grades_points_object"
    t.check_constraint "mark IS NULL OR mark >= 0::numeric AND mark <= 20::numeric", name: "study_grades_mark_range"
  end

  create_table "study_room_mutes", force: :cascade do |t|
    t.bigint "classroom_id", null: false
    t.bigint "student_id", null: false
    t.bigint "teacher_id", null: false
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["classroom_id", "student_id"], name: "index_study_room_mutes_on_classroom_id_and_student_id", unique: true
    t.index ["student_id"], name: "index_study_room_mutes_on_student_id"
    t.index ["teacher_id"], name: "index_study_room_mutes_on_teacher_id"
  end

  create_table "study_room_participations", force: :cascade do |t|
    t.bigint "study_room_session_id", null: false
    t.bigint "student_id", null: false
    t.datetime "removed_at"
    t.bigint "removed_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["removed_by_id"], name: "index_study_room_participations_on_removed_by_id"
    t.index ["student_id"], name: "index_study_room_participations_on_student_id"
    t.index ["study_room_session_id", "student_id"], name: "study_participations_session_student", unique: true
  end

  create_table "study_room_posts", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "classroom_id"
    t.bigint "private_study_room_id"
    t.bigint "author_id"
    t.bigint "author_invitation_id"
    t.bigint "reply_to_id"
    t.bigint "study_room_session_id"
    t.bigint "hidden_by_id"
    t.datetime "hidden_at"
    t.string "kind", limit: 12, null: false
    t.text "body", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_study_room_posts_on_author_id"
    t.index ["author_invitation_id"], name: "index_study_room_posts_on_author_invitation_id"
    t.index ["classroom_id"], name: "index_study_room_posts_on_classroom_id"
    t.index ["hidden_by_id"], name: "index_study_room_posts_on_hidden_by_id"
    t.index ["private_study_room_id"], name: "index_study_room_posts_on_private_study_room_id"
    t.index ["public_id"], name: "index_study_room_posts_on_public_id", unique: true
    t.index ["reply_to_id"], name: "index_study_room_posts_on_reply_to_id"
    t.index ["study_room_session_id"], name: "index_study_room_posts_on_study_room_session_id"
    t.check_constraint "kind::text = ANY (ARRAY['message'::character varying, 'announcement'::character varying]::text[])", name: "study_post_kind"
    t.check_constraint "num_nonnulls(author_id, author_invitation_id) = 1", name: "study_post_author"
    t.check_constraint "num_nonnulls(classroom_id, private_study_room_id) = 1", name: "study_post_room"
    t.check_constraint "num_nonnulls(reply_to_id, study_room_session_id) <= 1", name: "study_post_reply_target"
  end

  create_table "study_room_reports", force: :cascade do |t|
    t.bigint "study_room_post_id", null: false
    t.bigint "reporter_id", null: false
    t.bigint "resolved_by_id"
    t.datetime "resolved_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["reporter_id"], name: "index_study_room_reports_on_reporter_id"
    t.index ["resolved_by_id"], name: "index_study_room_reports_on_resolved_by_id"
    t.index ["study_room_post_id", "reporter_id"], name: "study_reports_post_reporter", unique: true
  end

  create_table "study_room_sessions", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.bigint "classroom_id"
    t.bigint "private_study_room_id"
    t.bigint "organizer_id"
    t.bigint "organizer_invitation_id"
    t.bigint "course_id"
    t.string "sheet_key", limit: 150
    t.string "exercise_public_ids", default: [], null: false, array: true
    t.jsonb "custom_questions", default: [], null: false
    t.string "title", limit: 120, null: false
    t.text "instructions", default: "", null: false
    t.datetime "starts_at", null: false
    t.datetime "ends_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "closed_at"
    t.index ["classroom_id"], name: "index_study_room_sessions_on_classroom_id"
    t.index ["course_id"], name: "index_study_room_sessions_on_course_id"
    t.index ["organizer_id"], name: "index_study_room_sessions_on_organizer_id"
    t.index ["organizer_invitation_id"], name: "index_study_room_sessions_on_organizer_invitation_id"
    t.index ["private_study_room_id"], name: "index_study_room_sessions_on_private_study_room_id"
    t.index ["public_id"], name: "index_study_room_sessions_on_public_id", unique: true
    t.check_constraint "course_id IS NULL AND sheet_key IS NULL AND cardinality(exercise_public_ids) = 0 AND jsonb_array_length(custom_questions) > 0 OR course_id IS NOT NULL AND sheet_key IS NOT NULL AND cardinality(exercise_public_ids) > 0 AND jsonb_array_length(custom_questions) = 0", name: "study_session_source"
    t.check_constraint "num_nonnulls(classroom_id, private_study_room_id) = 1", name: "study_session_room"
    t.check_constraint "num_nonnulls(organizer_id, organizer_invitation_id) = 1", name: "study_session_organizer"
    t.check_constraint "starts_at < ends_at", name: "study_session_times"
  end

  create_table "study_room_subjects", force: :cascade do |t|
    t.bigint "study_room_session_id", null: false
    t.jsonb "questions", default: [], null: false
    t.jsonb "corrections", default: {}, null: false
    t.datetime "frozen_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["study_room_session_id"], name: "index_study_room_subjects_on_study_room_session_id", unique: true
  end

  create_table "subjects", force: :cascade do |t|
    t.bigint "course_id", null: false
    t.integer "position", null: false
    t.string "title", limit: 200, null: false
    t.text "notions", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["course_id", "position"], name: "index_subjects_on_course_id_and_position", unique: true
    t.index ["course_id"], name: "index_subjects_on_course_id"
    t.check_constraint "char_length(btrim(notions)) >= 1 AND char_length(btrim(notions)) <= 600", name: "subjects_notions_length"
    t.check_constraint "char_length(btrim(title::text)) >= 1", name: "subjects_title_present"
  end

  create_table "teacher_classrooms", force: :cascade do |t|
    t.bigint "teacher_id", null: false
    t.bigint "classroom_id", null: false
    t.datetime "created_at", null: false
    t.index ["classroom_id"], name: "index_teacher_classrooms_on_classroom_id"
    t.index ["teacher_id", "classroom_id"], name: "index_teacher_classrooms_on_teacher_id_and_classroom_id", unique: true
  end

  create_table "teacher_profiles", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.datetime "onboarding_completed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "referral_token", limit: 12, default: -> { "substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)" }, null: false
    t.string "joined_via", null: false
    t.index ["referral_token"], name: "index_teacher_profiles_on_referral_token", unique: true
    t.index ["user_id"], name: "index_teacher_profiles_on_user_id", unique: true
    t.check_constraint "joined_via::text = ANY (ARRAY['standard'::character varying, 'colleague'::character varying, 'direction'::character varying, 'team'::character varying, 'code'::character varying]::text[])", name: "teacher_profiles_joined_via_values"
    t.check_constraint "referral_token::text ~ '^[0-9a-f]{12}$'::text", name: "teacher_profiles_referral_token_format"
  end

  create_table "teacher_school_departures", force: :cascade do |t|
    t.bigint "teacher_id", null: false
    t.bigint "school_id", null: false
    t.bigint "detached_by_id", null: false
    t.datetime "detached_at", null: false
    t.bigint "reinstated_by_id"
    t.datetime "reinstated_at"
    t.index ["detached_by_id"], name: "index_teacher_school_departures_on_detached_by_id"
    t.index ["reinstated_by_id"], name: "index_teacher_school_departures_on_reinstated_by_id"
    t.index ["school_id", "detached_at"], name: "index_teacher_school_departures_on_school_id_and_detached_at"
    t.index ["teacher_id", "school_id"], name: "index_teacher_school_departures_one_open", unique: true, where: "(reinstated_at IS NULL)"
    t.check_constraint "(reinstated_at IS NULL) = (reinstated_by_id IS NULL)", name: "teacher_school_departures_reinstated_together"
  end

  create_table "teacher_school_materials", force: :cascade do |t|
    t.bigint "teacher_id", null: false
    t.bigint "school_id", null: false
    t.bigint "material_id", null: false
    t.datetime "created_at", null: false
    t.index ["material_id"], name: "index_teacher_school_materials_on_material_id"
    t.index ["school_id"], name: "index_teacher_school_materials_on_school_id"
    t.index ["teacher_id", "school_id", "material_id"], name: "index_teacher_school_materials_unique", unique: true
  end

  create_table "teacher_schools", force: :cascade do |t|
    t.bigint "teacher_id", null: false
    t.bigint "school_id", null: false
    t.boolean "primary", default: false, null: false
    t.datetime "created_at", null: false
    t.string "invite_token", limit: 12, default: -> { "substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)" }, null: false
    t.index ["invite_token"], name: "index_teacher_schools_on_invite_token", unique: true
    t.index ["school_id"], name: "index_teacher_schools_on_school_id"
    t.index ["teacher_id", "school_id"], name: "index_teacher_schools_on_teacher_id_and_school_id", unique: true
    t.index ["teacher_id"], name: "index_teacher_schools_one_primary", unique: true, where: "\"primary\""
    t.check_constraint "invite_token::text ~ '^[0-9a-f]{12}$'::text", name: "teacher_schools_invite_token_format"
  end

  create_table "totp_credentials", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.text "secret", null: false
    t.datetime "confirmed_at"
    t.bigint "last_used_step"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id"], name: "index_totp_credentials_on_user_id", unique: true
  end

  create_table "users", force: :cascade do |t|
    t.string "public_id", limit: 14, null: false
    t.string "last_name", limit: 50, null: false
    t.string "first_name", limit: 80, null: false
    t.string "contact", limit: 10
    t.string "gender", null: false
    t.string "role", null: false
    t.string "team_role"
    t.string "pin_digest", null: false
    t.datetime "anonymized_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "app_opened_at"
    t.datetime "android_opened_at"
    t.string "origin_source", limit: 24
    t.string "origin_campaign", limit: 64
    t.uuid "origin_visitor_id"
    t.datetime "origin_seen_at"
    t.index "translate(lower((((first_name)::text || ' '::text) || (last_name)::text)), 'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ'::text, 'aaaceeeeiioouuuyaaaceeeeiioouuuy'::text) gin_trgm_ops", name: "index_users_on_searchable_full_name", using: :gin
    t.index "translate(lower((((last_name)::text || ' '::text) || (first_name)::text)), 'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ'::text, 'aaaceeeeiioouuuyaaaceeeeiioouuuy'::text) gin_trgm_ops", name: "index_users_on_searchable_reversed_name", using: :gin
    t.index ["contact"], name: "index_users_on_contact", unique: true, where: "(contact IS NOT NULL)"
    t.index ["created_at", "id"], name: "index_users_on_created_at_and_id"
    t.index ["public_id"], name: "index_users_on_public_id", unique: true
    t.index ["role"], name: "index_users_on_role"
    t.check_constraint "(role::text = 'team'::text) = (team_role IS NOT NULL)", name: "users_team_role_iff_team"
    t.check_constraint "contact::text ~ '^0[157][0-9]{8}$'::text", name: "users_contact_format"
    t.check_constraint "gender::text = ANY (ARRAY['male'::character varying, 'female'::character varying]::text[])", name: "users_gender_values"
    t.check_constraint "role::text = ANY (ARRAY['student'::character varying, 'teacher'::character varying, 'school_admin'::character varying, 'team'::character varying]::text[])", name: "users_role_values"
    t.check_constraint "team_role::text = ANY (ARRAY['admin'::character varying, 'content'::character varying, 'field'::character varying]::text[])", name: "users_team_role_values"
  end

  add_foreign_key "account_deletion_requests", "users", column: "closed_by_id", on_delete: :restrict
  add_foreign_key "account_deletion_requests", "users", column: "recorded_by_id", on_delete: :restrict
  add_foreign_key "account_deletion_requests", "users", on_delete: :restrict
  add_foreign_key "active_storage_attachments", "active_storage_blobs", column: "blob_id"
  add_foreign_key "active_storage_variant_records", "active_storage_blobs", column: "blob_id"
  add_foreign_key "analytics_daily_presences", "users", on_delete: :cascade
  add_foreign_key "analytics_user_interviews", "users", column: "updated_by_id", on_delete: :nullify
  add_foreign_key "analytics_user_interviews", "users", on_delete: :cascade
  add_foreign_key "answers", "questions", on_delete: :restrict
  add_foreign_key "article_images", "articles", on_delete: :restrict
  add_foreign_key "articles", "article_images", column: "cover_image_id", on_delete: :restrict
  add_foreign_key "articles", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "audit_events", "users", column: "actor_id", on_delete: :restrict
  add_foreign_key "backup_codes", "users", on_delete: :cascade
  add_foreign_key "billing_activation_cards", "billing_card_batches", column: "batch_id", on_delete: :restrict
  add_foreign_key "billing_activation_cards", "billing_relay_points", column: "relay_point_id", on_delete: :restrict
  add_foreign_key "billing_activation_cards", "schools", on_delete: :restrict
  add_foreign_key "billing_activation_cards", "users", column: "cancelled_by_id", on_delete: :restrict
  add_foreign_key "billing_activation_cards", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "billing_card_batches", "billing_relay_points", column: "relay_point_id", on_delete: :restrict
  add_foreign_key "billing_card_batches", "users", column: "created_by_id", on_delete: :restrict
  add_foreign_key "billing_relay_point_schools", "billing_relay_points", column: "relay_point_id", on_delete: :restrict
  add_foreign_key "billing_relay_point_schools", "schools", on_delete: :restrict
  add_foreign_key "billing_remittances", "billing_relay_points", column: "relay_point_id", on_delete: :restrict
  add_foreign_key "billing_remittances", "users", column: "recorded_by_id", on_delete: :restrict
  add_foreign_key "classroom_assignments", "classrooms", on_delete: :restrict
  add_foreign_key "classroom_assignments", "users", column: "archived_by_id", on_delete: :restrict
  add_foreign_key "classroom_assignments", "users", column: "assigned_by_id", on_delete: :restrict
  add_foreign_key "classroom_plan_entries", "levels", on_delete: :restrict
  add_foreign_key "classroom_plan_entries", "series", on_delete: :restrict
  add_foreign_key "classroom_session_days", "teacher_classrooms", column: ["teacher_id", "classroom_id"], primary_key: ["teacher_id", "classroom_id"], on_delete: :restrict
  add_foreign_key "classroom_session_days", "users", column: "teacher_id", on_delete: :restrict
  add_foreign_key "classroom_students", "classrooms", on_delete: :restrict
  add_foreign_key "classroom_students", "users", column: "removed_by_id", on_delete: :restrict
  add_foreign_key "classroom_students", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "classrooms", "levels", on_delete: :restrict
  add_foreign_key "classrooms", "schools", on_delete: :restrict
  add_foreign_key "classrooms", "series", on_delete: :restrict
  add_foreign_key "courses", "levels", on_delete: :restrict
  add_foreign_key "courses", "materials", on_delete: :restrict
  add_foreign_key "courses", "series", on_delete: :restrict
  add_foreign_key "courses", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "crm_accounts", "schools", on_delete: :cascade
  add_foreign_key "crm_accounts", "users", column: "owner_id", on_delete: :restrict
  add_foreign_key "crm_contacts", "schools", on_delete: :cascade
  add_foreign_key "crm_contacts", "users", column: "created_by_id", on_delete: :restrict
  add_foreign_key "crm_follow_ups", "crm_interactions", column: "interaction_id", on_delete: :restrict
  add_foreign_key "crm_follow_ups", "schools", on_delete: :cascade
  add_foreign_key "crm_follow_ups", "users", column: "assignee_id", on_delete: :restrict
  add_foreign_key "crm_follow_ups", "users", column: "created_by_id", on_delete: :restrict
  add_foreign_key "crm_follow_ups", "users", column: "done_by_id", on_delete: :restrict
  add_foreign_key "crm_generations", "crm_follow_ups", column: "follow_up_id", on_delete: :restrict
  add_foreign_key "crm_generations", "schools", on_delete: :cascade
  add_foreign_key "crm_generations", "users", column: "requested_by_id", on_delete: :restrict
  add_foreign_key "crm_interactions", "crm_contacts", column: "contact_id", on_delete: :restrict
  add_foreign_key "crm_interactions", "schools", on_delete: :cascade
  add_foreign_key "crm_interactions", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "essential_reads", "essentials", on_delete: :cascade
  add_foreign_key "essential_reads", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "essentials", "courses", on_delete: :restrict
  add_foreign_key "essentials", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "exercise_badges", "exercise_sessions", on_delete: :restrict
  add_foreign_key "exercise_badges", "exercises", on_delete: :restrict
  add_foreign_key "exercise_badges", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "exercise_sessions", "classroom_assignments", on_delete: :restrict
  add_foreign_key "exercise_sessions", "exercises", on_delete: :restrict
  add_foreign_key "exercise_sessions", "knowledge_gaps", on_delete: :restrict
  add_foreign_key "exercise_sessions", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "exercises", "courses", on_delete: :restrict
  add_foreign_key "exercises", "essentials", on_delete: :restrict
  add_foreign_key "exercises", "subjects", on_delete: :restrict
  add_foreign_key "exercises", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "growth_visits", "users", column: "student_id", on_delete: :nullify
  add_foreign_key "import_reports", "users", column: "imported_by_id", on_delete: :restrict
  add_foreign_key "invitations", "schools", on_delete: :restrict
  add_foreign_key "invitations", "users", column: "accepted_user_id", on_delete: :restrict
  add_foreign_key "invitations", "users", column: "invited_by_id", on_delete: :restrict
  add_foreign_key "knowledge_gaps", "essentials", on_delete: :restrict
  add_foreign_key "knowledge_gaps", "exercise_sessions", column: "resolved_by_session_id", on_delete: :restrict
  add_foreign_key "knowledge_gaps", "exercise_sessions", column: "source_session_id", on_delete: :restrict
  add_foreign_key "knowledge_gaps", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "known_device_accounts", "known_devices", on_delete: :cascade
  add_foreign_key "known_device_accounts", "users", on_delete: :cascade
  add_foreign_key "level_series", "levels", on_delete: :restrict
  add_foreign_key "level_series", "series", on_delete: :restrict
  add_foreign_key "login_attempts", "users", on_delete: :cascade
  add_foreign_key "message_classrooms", "classrooms", on_delete: :restrict
  add_foreign_key "message_classrooms", "messages", on_delete: :cascade
  add_foreign_key "message_dismissals", "messages", on_delete: :cascade
  add_foreign_key "message_dismissals", "users", on_delete: :restrict
  add_foreign_key "message_illustrations", "users", column: "created_by_id", on_delete: :restrict
  add_foreign_key "messages", "message_illustrations", column: "illustration_id", on_delete: :restrict
  add_foreign_key "messages", "schools", on_delete: :restrict
  add_foreign_key "messages", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "messages", "users", column: "withdrawn_by_id", on_delete: :restrict
  add_foreign_key "offline_pack_deliveries", "exercises", on_delete: :restrict
  add_foreign_key "offline_pack_deliveries", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "pin_recovery_codes", "users", column: "issued_by_id", on_delete: :restrict
  add_foreign_key "pin_recovery_codes", "users", on_delete: :cascade
  add_foreign_key "private_study_room_invitations", "private_study_rooms", on_delete: :restrict
  add_foreign_key "private_study_room_memberships", "private_study_rooms", on_delete: :restrict
  add_foreign_key "private_study_room_memberships", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "private_study_rooms", "users", column: "owner_id", on_delete: :restrict
  add_foreign_key "push_approval_recipients", "push_approvals", on_delete: :cascade
  add_foreign_key "push_approval_recipients", "users", on_delete: :cascade
  add_foreign_key "push_approvals", "users", column: "approved_by_id", on_delete: :restrict
  add_foreign_key "push_deliveries", "users", on_delete: :restrict
  add_foreign_key "push_motive_setting_changes", "users", column: "changed_by_id", on_delete: :restrict
  add_foreign_key "push_motive_settings", "users", column: "updated_by_id", on_delete: :restrict
  add_foreign_key "push_preferences", "users", on_delete: :restrict
  add_foreign_key "push_subscriptions", "sessions", on_delete: :nullify
  add_foreign_key "push_subscriptions", "users", on_delete: :restrict
  add_foreign_key "question_attempts", "exercise_sessions", on_delete: :restrict
  add_foreign_key "question_attempts", "questions", on_delete: :restrict
  add_foreign_key "question_images", "questions", on_delete: :restrict
  add_foreign_key "questions", "exercises", on_delete: :restrict
  add_foreign_key "referral_shares", "users", on_delete: :restrict
  add_foreign_key "referrals", "schools", on_delete: :restrict
  add_foreign_key "referrals", "users", column: "referee_id", on_delete: :restrict
  add_foreign_key "referrals", "users", column: "referrer_id", on_delete: :restrict
  add_foreign_key "revision_campaign_contacts", "revision_campaigns", on_delete: :restrict
  add_foreign_key "revision_campaign_destinations", "revision_campaigns", on_delete: :restrict
  add_foreign_key "revision_campaign_destinations", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "revision_campaigns", "essentials", on_delete: :nullify
  add_foreign_key "revision_campaigns", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "school_join_requests", "schools", on_delete: :restrict
  add_foreign_key "school_join_requests", "users", column: "decided_by_id", on_delete: :restrict
  add_foreign_key "school_join_requests", "users", column: "teacher_id", on_delete: :restrict
  add_foreign_key "school_staffs", "schools", on_delete: :restrict
  add_foreign_key "school_staffs", "users", column: "archived_by_id", on_delete: :restrict
  add_foreign_key "school_staffs", "users", column: "invited_by_id", on_delete: :restrict
  add_foreign_key "school_staffs", "users", on_delete: :restrict
  add_foreign_key "schools", "drenas", on_delete: :restrict
  add_foreign_key "sessions", "schools", column: "current_school_id", on_delete: :nullify
  add_foreign_key "sessions", "users", on_delete: :cascade
  add_foreign_key "signup_attributions", "classrooms", on_delete: :restrict
  add_foreign_key "signup_attributions", "users", column: "inviter_id", on_delete: :nullify
  add_foreign_key "signup_attributions", "users", column: "student_id", on_delete: :cascade
  add_foreign_key "solid_queue_batch_executions", "solid_queue_batches", column: "batch_id", on_delete: :cascade
  add_foreign_key "solid_queue_batch_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_blocked_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_claimed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_failed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_ready_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_recurring_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_scheduled_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "student_invite_codes", "users", column: "student_id", on_delete: :cascade
  add_foreign_key "study_room_answer_keys", "private_study_room_invitations", column: "published_by_invitation_id", on_delete: :restrict
  add_foreign_key "study_room_answer_keys", "study_room_sessions", on_delete: :restrict
  add_foreign_key "study_room_answer_keys", "users", column: "published_by_id", on_delete: :restrict
  add_foreign_key "study_room_copies", "study_room_sessions", on_delete: :restrict
  add_foreign_key "study_room_copies", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "study_room_grades", "private_study_room_invitations", column: "graded_by_invitation_id", on_delete: :restrict
  add_foreign_key "study_room_grades", "study_room_sessions", on_delete: :restrict
  add_foreign_key "study_room_grades", "users", column: "graded_by_id", on_delete: :restrict
  add_foreign_key "study_room_grades", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "study_room_mutes", "classrooms", on_delete: :restrict
  add_foreign_key "study_room_mutes", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "study_room_mutes", "users", column: "teacher_id", on_delete: :restrict
  add_foreign_key "study_room_participations", "study_room_sessions", on_delete: :restrict
  add_foreign_key "study_room_participations", "users", column: "removed_by_id", on_delete: :restrict
  add_foreign_key "study_room_participations", "users", column: "student_id", on_delete: :restrict
  add_foreign_key "study_room_posts", "classrooms", on_delete: :restrict
  add_foreign_key "study_room_posts", "private_study_room_invitations", column: "author_invitation_id", on_delete: :restrict
  add_foreign_key "study_room_posts", "private_study_rooms", on_delete: :restrict
  add_foreign_key "study_room_posts", "study_room_posts", column: "reply_to_id", on_delete: :restrict
  add_foreign_key "study_room_posts", "study_room_sessions", on_delete: :restrict
  add_foreign_key "study_room_posts", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "study_room_posts", "users", column: "hidden_by_id", on_delete: :restrict
  add_foreign_key "study_room_reports", "study_room_posts", on_delete: :restrict
  add_foreign_key "study_room_reports", "users", column: "reporter_id", on_delete: :restrict
  add_foreign_key "study_room_reports", "users", column: "resolved_by_id", on_delete: :restrict
  add_foreign_key "study_room_sessions", "classrooms", on_delete: :restrict
  add_foreign_key "study_room_sessions", "courses", on_delete: :restrict
  add_foreign_key "study_room_sessions", "private_study_room_invitations", column: "organizer_invitation_id", on_delete: :restrict
  add_foreign_key "study_room_sessions", "private_study_rooms", on_delete: :restrict
  add_foreign_key "study_room_sessions", "users", column: "organizer_id", on_delete: :restrict
  add_foreign_key "study_room_subjects", "study_room_sessions", on_delete: :restrict
  add_foreign_key "subjects", "courses", on_delete: :restrict
  add_foreign_key "teacher_classrooms", "classrooms", on_delete: :restrict
  add_foreign_key "teacher_classrooms", "users", column: "teacher_id", on_delete: :restrict
  add_foreign_key "teacher_profiles", "users", on_delete: :restrict
  add_foreign_key "teacher_school_departures", "schools", on_delete: :restrict
  add_foreign_key "teacher_school_departures", "users", column: "detached_by_id", on_delete: :restrict
  add_foreign_key "teacher_school_departures", "users", column: "reinstated_by_id", on_delete: :restrict
  add_foreign_key "teacher_school_departures", "users", column: "teacher_id", on_delete: :restrict
  add_foreign_key "teacher_school_materials", "materials", on_delete: :restrict
  add_foreign_key "teacher_school_materials", "schools", on_delete: :restrict
  add_foreign_key "teacher_school_materials", "users", column: "teacher_id", on_delete: :restrict
  add_foreign_key "teacher_schools", "schools", on_delete: :restrict
  add_foreign_key "teacher_schools", "users", column: "teacher_id", on_delete: :restrict
  add_foreign_key "totp_credentials", "users", on_delete: :cascade
end
