import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  displayName: text('display_name').default('').notNull(),
  role: text('role').default('visitor').notNull(),
  status: text('status').default('active').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const members = pgTable('members', {
  uid: text('uid').primaryKey(),
  email: text('email').default(''),
  displayName: text('display_name').default('').notNull(),
  username: text('username').default(''),
  role: text('role').default('visitor').notNull(),
  roleSlugs: jsonb('role_slugs').$type<string[]>().default([]).notNull(),
  status: text('status').default('pending').notNull(),
  department: text('department').default(''),
  discipline: text('discipline').default(''),
  bio: text('bio').default(''),
  photoUrl: text('photo_url').default(''),
  coverPhotoUrl: text('cover_photo_url').default(''),
  isArtist: boolean('is_artist').default(false).notNull(),
  achievements: jsonb('achievements').$type<string[]>().default([]).notNull(),
  followersCount: integer('followers_count').default(0).notNull(),
  memberCode: text('member_code').default(''),
  privacyProfile: text('privacy_profile').default('public').notNull(),
  lastLoginAt: text('last_login_at').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const posts = pgTable('posts', {
  id: text('id').primaryKey(),
  authorUid: text('author_uid').default('').notNull(),
  authorName: text('author_name').default('').notNull(),
  authorPhotoUrl: text('author_photo_url').default(''),
  content: text('content').default('').notNull(),
  category: text('category').default('general').notNull(),
  visibility: text('visibility').default('public').notNull(),
  imageUrl: text('image_url').default(''),
  mediaUrls: jsonb('media_urls').$type<string[]>().default([]).notNull(),
  likesCount: integer('likes_count').default(0).notNull(),
  commentsCount: integer('comments_count').default(0).notNull(),
  tags: jsonb('tags').$type<string[]>().default([]).notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const events = pgTable('events', {
  id: text('id').primaryKey(),
  title: text('title').default('').notNull(),
  type: text('type').default('event').notNull(),
  date: text('date').default(''),
  time: text('time').default(''),
  location: text('location').default(''),
  description: text('description').default(''),
  coverUrl: text('cover_url').default(''),
  visibility: text('visibility').default('public').notNull(),
  status: text('status').default('upcoming').notNull(),
  budgetFbu: integer('budget_fbu').default(0).notNull(),
  attendeesCount: integer('attendees_count').default(0).notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const announcements = pgTable('announcements', {
  id: text('id').primaryKey(),
  title: text('title').default('').notNull(),
  body: text('body').default('').notNull(),
  kind: text('kind').default('news').notNull(),
  audience: text('audience').default('public').notNull(),
  authorUid: text('author_uid').default(''),
  authorName: text('author_name').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  title: text('title').default('').notNull(),
  mode: text('mode').default('project').notNull(),
  status: text('status').default('active').notNull(),
  department: text('department').default(''),
  description: text('description').default(''),
  coverUrl: text('cover_url').default(''),
  budgetFbu: integer('budget_fbu').default(0).notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const galleryItems = pgTable('gallery_items', {
  id: text('id').primaryKey(),
  title: text('title').default('').notNull(),
  album: text('album').default(''),
  category: text('category').default(''),
  mediaUrl: text('media_url').default('').notNull(),
  caption: text('caption').default(''),
  authorUid: text('author_uid').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aboutMembers = pgTable('about_members', {
  id: text('id').primaryKey(),
  name: text('name').default('').notNull(),
  role: text('role').default(''),
  department: text('department').default(''),
  bio: text('bio').default(''),
  contact: text('contact').default(''),
  photoUrl: text('photo_url').default(''),
  displayOrder: integer('display_order').default(0).notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const membershipRequests = pgTable('membership_requests', {
  id: text('id').primaryKey(),
  applicantUid: text('applicant_uid').default('').notNull(),
  applicantName: text('applicant_name').default('').notNull(),
  department: text('department').default(''),
  discipline: text('discipline').default(''),
  motivation: text('motivation').default(''),
  status: text('status').default('pending').notNull(),
  reviewedBy: text('reviewed_by').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().default({}).notNull(),
  updatedBy: text('updated_by').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const donations = pgTable('donations', {
  id: text('id').primaryKey(),
  donorUid: text('donor_uid').default(''),
  donorName: text('donor_name').default(''),
  method: text('method').default('lumicash').notNull(),
  amountFbu: integer('amount_fbu').default(0).notNull(),
  amountSats: integer('amount_sats').default(0).notNull(),
  status: text('status').default('pending').notNull(),
  reference: text('reference').default(''),
  project: text('project').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const finances = pgTable('finances', {
  id: text('id').primaryKey(),
  type: text('type').default('income').notNull(),
  amountFbu: integer('amount_fbu').default(0).notNull(),
  category: text('category').default(''),
  description: text('description').default(''),
  counterparty: text('counterparty').default(''),
  date: text('date').default(''),
  recordedBy: text('recorded_by').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  actorUid: text('actor_uid').default(''),
  actorName: text('actor_name').default(''),
  action: text('action').default('').notNull(),
  targetType: text('target_type').default(''),
  targetLabel: text('target_label').default(''),
  previousRole: text('previous_role').default(''),
  newRole: text('new_role').default(''),
  reason: text('reason').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  posts: many(posts),
}));

export const postsRelations = relations(posts, ({ one }) => ({
  author: one(users, {
    fields: [posts.authorUid],
    references: [users.uid],
  }),
}));
