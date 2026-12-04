import { relations } from 'drizzle-orm';
import { bigint, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Operative'),
  gender: text('gender').notNull().default('male'),
  country: text('country').notNull().default('usa'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const matchScores = pgTable('match_scores', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  playerName: text('player_name').notNull(),
  country: text('country').notNull().default('usa'),
  score: integer('score').notNull().default(0),
  kills: integer('kills').notNull().default(0),
  cardsCollected: integer('cards_collected').notNull().default(0),
  isWinner: integer('is_winner').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gameSessions = pgTable('game_sessions', {
  id: text('id').primaryKey(),
  active: integer('active').notNull().default(1),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  endedAt: bigint('ended_at', { mode: 'number' }).notNull().default(0),
});

export const sessionParticipants = pgTable('session_participants', {
  id: serial('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  identityHash: text('identity_hash').notNull(),
  ipHash: text('ip_hash').notNull(),
  uaHash: text('ua_hash').notNull(),
  deviceHash: text('device_hash').notNull(),
  hwHash: text('hw_hash').notNull(),
  playerName: text('player_name').notNull(),
  country: text('country').notNull(),
  deadUntil: bigint('dead_until', { mode: 'number' }).notNull().default(0),
  respawnMessage: text('respawn_message').notNull().default(''),
  banned: integer('banned').notNull().default(0),
  banReason: text('ban_reason').notNull().default(''),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const arenaMines = pgTable('arena_mines', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  x: text('x').notNull(),
  y: text('y').notNull(),
  z: text('z').notNull(),
  placedAt: bigint('placed_at', { mode: 'number' }).notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  matchScores: many(matchScores),
}));

export const matchScoresRelations = relations(matchScores, ({ one }) => ({
  user: one(users, {
    fields: [matchScores.userId],
    references: [users.id],
  }),
}));
