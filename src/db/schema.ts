import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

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

export const usersRelations = relations(users, ({ many }) => ({
  matchScores: many(matchScores),
}));

export const matchScoresRelations = relations(matchScores, ({ one }) => ({
  user: one(users, {
    fields: [matchScores.userId],
    references: [users.id],
  }),
}));
