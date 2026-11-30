import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';

export const groups = sqliteTable('groups', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
});

export const members = sqliteTable('group_members', {
  groupId: text('group_id').notNull().references(() => groups.id),
  userId: text('user_id').notNull(),
  role: text('role', { enum: ['owner', 'member'] }).notNull(),
}, (table) => [primaryKey({ columns: [table.groupId, table.userId] })]);

export const names = sqliteTable('names', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  gender: text('gender').notNull(),
  phoneticHash: text('phonetic_hash'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  createdBy: text('created_by'),
  groupId: text('group_id').references(() => groups.id),
});

export const votes = sqliteTable('group_votes', {
  groupId: text('group_id').notNull(),
  userId: text('user_id').notNull(),
  nameId: text('name_id').notNull().references(() => names.id),
  vote: text('vote', { enum: ['like', 'dislike', 'maybe'] }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
}, (table) => [primaryKey({ columns: [table.groupId, table.userId, table.nameId] })]);

export const authUsers = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
});
