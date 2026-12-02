import { desc, eq } from 'drizzle-orm';
import { ensureSchema, getDb, isSqlConfigured } from './index.ts';
import { matchScores, users } from './schema.ts';

interface FallbackUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  gender: string;
  country: string;
  createdAt: Date;
  updatedAt: Date;
}

interface FallbackScoreRecord {
  id: number;
  playerName: string;
  country: string;
  score: number;
  kills: number;
  cardsCollected: number;
  isWinner: number;
  createdAt: Date;
}

let nextFallbackId = 1;
const fallbackUsers = new Map<string, FallbackUserRecord>();
let fallbackScores: FallbackScoreRecord[] = [];

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
  gender?: string,
  country?: string
) {
  const safeName = (displayName || 'Operative').slice(0, 48);
  const safeGender = gender === 'female' ? 'female' : 'male';
  const safeCountry = ['usa', 'russia', 'china', 'algeria', 'uk'].includes(country || '')
    ? (country as string)
    : 'usa';

  const upsertFallback = (): FallbackUserRecord => {
    const existing = fallbackUsers.get(uid);
    const now = new Date();
    const record: FallbackUserRecord = existing
      ? {
          ...existing,
          email,
          displayName: displayName ? safeName : existing.displayName,
          gender: gender ? safeGender : existing.gender,
          country: country ? safeCountry : existing.country,
          updatedAt: now,
        }
      : {
          id: nextFallbackId++,
          uid,
          email,
          displayName: safeName,
          gender: safeGender,
          country: safeCountry,
          createdAt: now,
          updatedAt: now,
        };
    fallbackUsers.set(uid, record);
    return record;
  };

  const db = getDb();
  if (!isSqlConfigured() || !db) {
    return upsertFallback();
  }

  try {
    await ensureSchema();
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: safeName,
        gender: safeGender,
        country: safeCountry,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
          ...(displayName ? { displayName: safeName } : {}),
          ...(gender ? { gender: safeGender } : {}),
          ...(country ? { country: safeCountry } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.warn('Supabase PostgreSQL unavailable in getOrCreateUser, using fallback store:', error);
    return upsertFallback();
  }
}

export async function getUserByUid(uid: string) {
  const db = getDb();
  if (!isSqlConfigured() || !db) {
    return fallbackUsers.get(uid) || null;
  }
  try {
    await ensureSchema();
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.warn('Supabase PostgreSQL unavailable in getUserByUid, using fallback store:', error);
    return fallbackUsers.get(uid) || null;
  }
}

export async function recordMatchScore(params: {
  uid?: string | null;
  email?: string | null;
  playerName: string;
  country: string;
  score: number;
  kills: number;
  cardsCollected: number;
  isWinner: boolean;
}) {
  const cleanName = params.playerName.slice(0, 48) || 'Operative';
  const cleanCountry = params.country.slice(0, 16) || 'usa';
  const cleanScore = Math.max(0, Math.floor(params.score));
  const cleanKills = Math.max(0, Math.floor(params.kills));
  const cleanCards = Math.max(0, Math.min(20, Math.floor(params.cardsCollected)));
  const cleanWinner = params.isWinner ? 1 : 0;

  const pushFallbackScore = (): FallbackScoreRecord => {
    const rec: FallbackScoreRecord = {
      id: nextFallbackId++,
      playerName: cleanName,
      country: cleanCountry,
      score: cleanScore,
      kills: cleanKills,
      cardsCollected: cleanCards,
      isWinner: cleanWinner,
      createdAt: new Date(),
    };
    fallbackScores.push(rec);
    fallbackScores.sort((a, b) => b.isWinner - a.isWinner || b.score - a.score || b.cardsCollected - a.cardsCollected);
    if (fallbackScores.length > 50) fallbackScores.length = 50;
    return rec;
  };

  const db = getDb();
  if (!isSqlConfigured() || !db) {
    return pushFallbackScore();
  }

  try {
    await ensureSchema();
    let userId: number | null = null;
    if (params.uid) {
      const user = await getOrCreateUser(
        params.uid,
        params.email || '',
        params.playerName,
        undefined,
        params.country
      );
      userId = user.id;
    }

    const result = await db
      .insert(matchScores)
      .values({
        userId,
        playerName: cleanName,
        country: cleanCountry,
        score: cleanScore,
        kills: cleanKills,
        cardsCollected: cleanCards,
        isWinner: cleanWinner,
      })
      .returning();

    return result[0];
  } catch (error) {
    console.warn('Supabase PostgreSQL unavailable in recordMatchScore, using fallback store:', error);
    return pushFallbackScore();
  }
}

export async function getTopHighScores(limitCount = 15) {
  const db = getDb();
  if (!isSqlConfigured() || !db) {
    return fallbackScores.slice(0, limitCount);
  }
  try {
    await ensureSchema();
    return await db
      .select({
        id: matchScores.id,
        playerName: matchScores.playerName,
        country: matchScores.country,
        score: matchScores.score,
        kills: matchScores.kills,
        cardsCollected: matchScores.cardsCollected,
        isWinner: matchScores.isWinner,
        createdAt: matchScores.createdAt,
      })
      .from(matchScores)
      .orderBy(desc(matchScores.isWinner), desc(matchScores.score), desc(matchScores.cardsCollected))
      .limit(limitCount);
  } catch (error) {
    console.warn('Supabase PostgreSQL unavailable in getTopHighScores, using fallback store:', error);
    return fallbackScores.slice(0, limitCount);
  }
}

export async function clearHighScores() {
  fallbackScores = [];
  const db = getDb();
  if (!isSqlConfigured() || !db) {
    return { cleared: true };
  }
  try {
    await ensureSchema();
    await db.delete(matchScores);
    return { cleared: true };
  } catch (error) {
    console.warn('Supabase PostgreSQL unavailable in clearHighScores, cleared fallback store:', error);
    return { cleared: true };
  }
}
