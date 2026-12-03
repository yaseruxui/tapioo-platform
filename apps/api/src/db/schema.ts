import { relations } from "drizzle-orm";
import type { AiReport, AlertEvent, AlertFrequency, SaleRef, SurveyContent } from "@tapioo/shared";
import { boolean, index, integer, jsonb, pgEnum, pgTable, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Phase 1 tables: organisation, users, grants, brand theme, sessions, activity log (spec §6). */

export const userRole = pgEnum("user_role", ["owner", "employee"]);
export const userStatus = pgEnum("user_status", ["invited", "active", "disabled"]);
export const resourceType = pgEnum("resource_type", ["survey", "stand", "alert", "complaintSurvey"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const customers = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgNameAr: text("org_name_ar").notNull(),
  orgNameEn: text("org_name_en"),
  sector: text("sector"),
  country: text("country").notNull().default("EG"),
  city: text("city"),
  vatNumber: text("vat_number"),
  address: text("address"),
  privacyUrl: text("privacy_url"),
  termsUrl: text("terms_url"),
  /** Dates and times are shown in the organisation's zone, not the browser's (spec §12). */
  timezone: text("timezone").notNull().default("Africa/Cairo"),
  plan: text("plan").notNull().default("basic"),
  featureFlags: jsonb("feature_flags").$type<Record<string, boolean>>().notNull().default({}),
  limits: jsonb("limits").$type<Record<string, number>>().notNull().default({}),
  policyVersionAccepted: text("policy_version_accepted"),
  policyAcceptedAt: timestamp("policy_accepted_at", { withTimezone: true }),
  /** Set by a platform admin. A suspended account can't sign in and its public links stop working. */
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspendReason: text("suspend_reason"),
  ...timestamps,
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    role: userRole("role").notNull().default("employee"),
    status: userStatus("status").notNull().default("invited"),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    passwordHash: text("password_hash"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    locale: text("locale").notNull().default("ar"),
    notificationLevel: text("notification_level").notNull().default("all"),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
    ...timestamps,
  },
  // Emails are stored lowercased, so this unique index is case-insensitive in practice.
  (t) => [uniqueIndex("users_email_idx").on(t.email), index("users_customer_idx").on(t.customerId)],
);

export const grants = pgTable(
  "grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    resourceType: resourceType("resource_type").notNull(),
    /** null = ALL resources of this type, including future ones. */
    resourceId: uuid("resource_id"),
    permissions: text("permissions").array().notNull().default([]),
    ...timestamps,
  },
  (t) => [index("grants_user_idx").on(t.userId)],
);

export const brandThemes = pgTable("brand_themes", {
  customerId: uuid("customer_id").primaryKey().references(() => customers.id, { onDelete: "cascade" }),
  logoUrl: text("logo_url"),
  faviconUrl: text("favicon_url"),
  fontAr: text("font_ar").notNull().default("IBM Plex Sans Arabic"),
  fontEn: text("font_en").notNull().default("IBM Plex Sans Arabic"),
  colors: jsonb("colors").$type<Record<string, string>>().notNull().default({}),
  ...timestamps,
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 of the cookie token; the raw token is never stored. */
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const activityLog = pgTable(
  "activity_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    target: text("target"),
    details: jsonb("details"),
    ip: text("ip"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_customer_at_idx").on(t.customerId, t.at)],
);

export const surveyType = pgEnum("survey_type", ["BASIC", "GMB_STANDARD", "GMB_INTEGRATION", "EMAIL"]);
export const surveyStatus = pgEnum("survey_status", ["DRAFT", "LAUNCHING", "COMPLETE"]);

/** Phase 2: a survey stores its editable content as one validated JSON document (shared surveyContentSchema). */
export const surveys = pgTable(
  "surveys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Public number shown to people, e.g. SVR-482913. */
    pubId: text("pub_id").notNull(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    type: surveyType("type").notNull(),
    status: surveyStatus("status").notNull().default("DRAFT"),
    name: text("name").notNull(),
    content: jsonb("content").$type<SurveyContent>().notNull(),
    pinned: boolean("pinned").notNull().default(false),
    endDate: timestamp("end_date", { withTimezone: true }),
    maxResults: integer("max_results"),
    launchedAt: timestamp("launched_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("surveys_pub_idx").on(t.pubId), index("surveys_customer_idx").on(t.customerId)],
);

/** Short public link for a survey (one default link per survey for now; per level later). */
export const shareLinks = pgTable(
  "share_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    surveyId: uuid("survey_id").notNull().references(() => surveys.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    source: text("source").notNull().default("LINK"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("share_links_code_idx").on(t.code), index("share_links_survey_idx").on(t.surveyId)],
);

export const results = pgTable(
  "results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pubId: text("pub_id").notNull(),
    surveyId: uuid("survey_id").notNull().references(() => surveys.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    source: text("source").notNull().default("LINK"),
    platform: text("platform").notNull().default("TAPIOO"),
    /** Weighted score 0–5, computed on the server. null when nothing scorable was answered. */
    score: real("score"),
    answers: jsonb("answers").$type<Record<string, unknown>>().notNull(),
    viewed: boolean("viewed").notNull().default(false),
    /** Invoice, cashier, branch and amount this response is about (POS). */
    sale: jsonb("sale").$type<SaleRef>(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("results_pub_idx").on(t.pubId), index("results_survey_at_idx").on(t.surveyId, t.submittedAt), index("results_customer_at_idx").on(t.customerId, t.submittedAt)],
);

export const customersRelations = relations(customers, ({ many, one }) => ({
  users: many(users),
  brandTheme: one(brandThemes),
}));
export const usersRelations = relations(users, ({ one, many }) => ({
  customer: one(customers, { fields: [users.customerId], references: [customers.id] }),
  grants: many(grants),
}));

/** Phase 5: complaints (Kanban) and in-app notifications (spec §4.9, §4.14). */
export const complaintStatus = pgEnum("complaint_status", ["open", "pending", "resolved", "closed"]);

export const complaintThreads = pgTable(
  "complaint_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pubId: text("pub_id").notNull(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    surveyId: uuid("survey_id").notNull().references(() => surveys.id, { onDelete: "cascade" }),
    resultId: uuid("result_id").notNull().references(() => results.id, { onDelete: "cascade" }),
    status: complaintStatus("status").notNull().default("open"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    /** null when opened automatically from a low score. */
    openedBy: uuid("opened_by").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("complaints_pub_idx").on(t.pubId),
    uniqueIndex("complaints_result_idx").on(t.resultId),
    index("complaints_customer_status_idx").on(t.customerId, t.status),
  ],
);

export const complaintComments = pgTable(
  "complaint_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id").notNull().references(() => complaintThreads.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    mentions: uuid("mentions").array().notNull().default([]),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("complaint_comments_thread_idx").on(t.threadId, t.createdAt)],
);

export const complaintEvents = pgTable(
  "complaint_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id").notNull().references(() => complaintThreads.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    /** opened | status | assigned | comment */
    type: text("type").notNull(),
    fromValue: text("from_value"),
    toValue: text("to_value"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("complaint_events_thread_idx").on(t.threadId, t.createdAt)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    /** complaint.opened | complaint.assigned | complaint.mention | complaint.status */
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, string | number | null>>().notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

/** Phase 5: smart alerts and their send log (spec §4.11). */
export const smartAlerts = pgTable(
  "smart_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pubId: text("pub_id").notNull(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    /** survey | complaint (derived from the event, kept for filtering). */
    target: text("target").notNull(),
    event: text("event").$type<AlertEvent>().notNull(),
    params: jsonb("params").$type<{ stars?: number; days?: number }>().notNull().default({}),
    frequency: text("frequency").$type<AlertFrequency>().notNull(),
    weekday: integer("weekday"),
    /** Survey ids; empty = all, including future ones. */
    scope: uuid("scope").array().notNull().default([]),
    recipients: uuid("recipients").array().notNull().default([]),
    active: boolean("active").notNull().default(true),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("smart_alerts_pub_idx").on(t.pubId), index("smart_alerts_customer_idx").on(t.customerId, t.event)],
);

export const alertLogs = pgTable(
  "alert_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    alertId: uuid("alert_id").notNull().references(() => smartAlerts.id, { onDelete: "cascade" }),
    /** delivered = in-app notifications sent; the email part waits for an email provider. */
    status: text("status").notNull(),
    recipients: uuid("recipients").array().notNull().default([]),
    summary: jsonb("summary").$type<Record<string, string | number | null>>().notNull(),
    emailSent: boolean("email_sent").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("alert_logs_alert_idx").on(t.alertId, t.createdAt)],
);

/** Phase 6: NFC/QR stands and their reads (spec §4.10). */
export const stands = pgTable(
  "stands",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pubId: text("pub_id").notNull(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    /** Short public code printed on the stand: /t/<code>. Never changes, so the stand never needs reprinting. */
    code: text("code").notNull(),
    name: text("name").notNull(),
    /** nfc_card | table_stand | sticker | wall_sign */
    type: text("type").notNull(),
    /** survey | url */
    destinationType: text("destination_type").notNull().default("survey"),
    surveyId: uuid("survey_id").references(() => surveys.id, { onDelete: "set null" }),
    destinationUrl: text("destination_url"),
    location: text("location"),
    holderId: uuid("holder_id").references(() => users.id, { onDelete: "set null" }),
    active: boolean("active").notNull().default(true),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [uniqueIndex("stands_code_idx").on(t.code), uniqueIndex("stands_pub_idx").on(t.pubId), index("stands_customer_idx").on(t.customerId)],
);

export const standClicks = pgTable(
  "stand_clicks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    standId: uuid("stand_id").notNull().references(() => stands.id, { onDelete: "cascade" }),
    /** nfc | qr | link */
    channel: text("channel").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("stand_clicks_stand_at_idx").on(t.standId, t.at)],
);

/** Phase 6: store orders, paid through Paymob (spec §9). Amounts in piastres. */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pubId: text("pub_id").notNull(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    items: jsonb("items").$type<{ productId: string; color: string; size: string | null; qty: number; unit: number; total: number }[]>().notNull(),
    customDesign: boolean("custom_design").notNull().default(false),
    googleUrl: text("google_url").notNull(),
    shipping: jsonb("shipping").$type<{ name: string; phone: string; city: string; address: string }>().notNull(),
    subtotal: integer("subtotal").notNull(),
    discount: integer("discount").notNull(),
    designFee: integer("design_fee").notNull(),
    shippingFee: integer("shipping_fee").notNull(),
    total: integer("total").notNull(),
    currency: text("currency").notNull().default("EGP"),
    /** awaiting_payment | paid | failed | shipped | cancelled */
    status: text("status").notNull().default("awaiting_payment"),
    paymobIntentionId: text("paymob_intention_id"),
    paymobTransactionId: text("paymob_transaction_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("orders_pub_idx").on(t.pubId), index("orders_customer_idx").on(t.customerId, t.createdAt)],
);

/** Phase 7: a survey's reviews widget for the business's own website. Public by its token only. */
export const embedWidgets = pgTable(
  "embed_widgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    surveyId: uuid("survey_id").notNull().references(() => surveys.id, { onDelete: "cascade" }),
    /** Unguessable public token in the embed URL; regenerating it breaks old embeds. */
    token: text("token").notNull(),
    textQuestionId: text("text_question_id").notNull(),
    nameQuestionId: text("name_question_id"),
    minStars: integer("min_stars").notNull().default(4),
    minLength: integer("min_length").notNull().default(20),
    maxItems: integer("max_items").notNull().default(10),
    showDate: boolean("show_date").notNull().default(true),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("embed_widgets_survey_idx").on(t.surveyId), uniqueIndex("embed_widgets_token_idx").on(t.token)],
);

/** Phase 7: AI reports kept so the owner can compare them over time. */
export const aiReports = pgTable(
  "ai_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    surveyId: uuid("survey_id").notNull().references(() => surveys.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    language: text("language").notNull(),
    rangeFrom: timestamp("range_from", { withTimezone: true }),
    rangeTo: timestamp("range_to", { withTimezone: true }),
    responses: integer("responses").notNull(),
    comments: integer("comments").notNull(),
    averageScore: real("average_score"),
    report: jsonb("report").$type<AiReport>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_reports_survey_idx").on(t.surveyId, t.createdAt)],
);

/** Phase 4: one Google Business Profile connection per organization. The refresh token is encrypted. */
export const googleConnections = pgTable(
  "google_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    connectedBy: uuid("connected_by").references(() => users.id, { onDelete: "set null" }),
    refreshToken: text("refresh_token").notNull(),
    /** Extra guidance for AI replies: tone, sign-off, things to mention or avoid. */
    replyInstructions: text("reply_instructions").notNull().default(""),
    autoReply: boolean("auto_reply").notNull().default(false),
    /** Auto-reply only to reviews with at least this many stars; lower ones wait for a person. */
    autoReplyMinStars: integer("auto_reply_min_stars").notNull().default(4),
    lastError: text("last_error"),
    ...timestamps,
  },
  (t) => [uniqueIndex("google_connections_customer_idx").on(t.customerId)],
);

export const googleLocations = pgTable(
  "google_locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    /** "accounts/1/locations/2" */
    name: text("name").notNull(),
    title: text("title").notNull(),
    address: text("address"),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("google_locations_customer_name_idx").on(t.customerId, t.name)],
);

export const googleReviews = pgTable(
  "google_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    locationId: uuid("location_id").notNull().references(() => googleLocations.id, { onDelete: "cascade" }),
    /** "accounts/1/locations/2/reviews/abc" */
    name: text("name").notNull(),
    reviewer: text("reviewer"),
    stars: integer("stars").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    reply: text("reply"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    /** Who published the reply from Tapioo; null when written on Google or by auto-reply. */
    repliedBy: uuid("replied_by").references(() => users.id, { onDelete: "set null" }),
    autoReplied: boolean("auto_replied").notNull().default(false),
    draft: text("draft"),
  },
  (t) => [uniqueIndex("google_reviews_customer_name_idx").on(t.customerId, t.name), index("google_reviews_customer_at_idx").on(t.customerId, t.createdAt)],
);

/** POS integration: keys a point-of-sale system uses to ask for a survey link per invoice. */
export const posKeys = pgTable(
  "pos_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    surveyId: uuid("survey_id").notNull().references(() => surveys.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** First characters, shown so the owner can tell keys apart. */
    prefix: text("prefix").notNull(),
    /** sha256 of the key; the key itself is shown once and never stored. */
    hash: text("hash").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("pos_keys_hash_idx").on(t.hash), index("pos_keys_customer_idx").on(t.customerId)],
);

export const posInvoices = pgTable(
  "pos_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    surveyId: uuid("survey_id").notNull().references(() => surveys.id, { onDelete: "cascade" }),
    keyId: uuid("key_id").references(() => posKeys.id, { onDelete: "set null" }),
    token: text("token").notNull(),
    sale: jsonb("sale").$type<SaleRef>().notNull(),
    order: text("order_no").notNull(),
    resultId: uuid("result_id").references(() => results.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("pos_invoices_token_idx").on(t.token), uniqueIndex("pos_invoices_order_idx").on(t.customerId, t.surveyId, t.order)],
);

/** One-time password reset links sent by email. Only a hash of the token is stored. */
export const passwordResets = pgTable(
  "password_resets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("password_resets_token_idx").on(t.tokenHash), index("password_resets_user_idx").on(t.userId)],
);

/** Every change a platform admin makes, kept apart from each organisation's own activity log. */
export const adminAudit = pgTable(
  "admin_audit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminUserId: uuid("admin_user_id").references(() => users.id, { onDelete: "set null" }),
    adminEmail: text("admin_email").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    ip: text("ip"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("admin_audit_at_idx").on(t.at)],
);

/** Store prices and availability the Tapioo team sets from the admin panel. Missing row = the default in code. */
export const storeProducts = pgTable("store_products", {
  productId: text("product_id").primaryKey(),
  /** Piastres. */
  price: integer("price").notNull(),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One row of platform-wide settings (id = "main"), edited from the admin panel. */
export const platformSettings = pgTable("platform_settings", {
  id: text("id").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
