import { doc, getDoc, getDocs, limit, orderBy, query, type Firestore } from 'firebase/firestore'
import { getFirebase } from '../firebase/config'
import { userCol } from '../firebase/paths'
import { todayLocal } from './format'
import { snapToAlbum } from './albumsRepo'
import { snapToSession, type StoredSession } from './sessionsRepo'

/** YYYY-MM-DD plus n days, computed in UTC so daylight-saving changes can't skip or repeat a day. */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export interface Streak {
  /** Consecutive days with at least one listen, ending today (or yesterday, so the streak isn't lost before you've listened today). */
  current: number
  longest: number
  loggedToday: boolean
  /** True when the run reaches the oldest listen that was read, so the real streak may be longer. */
  capped: boolean
}

export function loggingStreak(dates: string[], today: string, windowStart?: string): Streak {
  const set = new Set(dates)
  const loggedToday = set.has(today)
  const yesterday = addDays(today, -1)
  let current = 0
  let capped = false
  let day = loggedToday ? today : set.has(yesterday) ? yesterday : null
  while (day && set.has(day)) {
    current++
    if (windowStart && day === windowStart) { capped = true; break }
    day = addDays(day, -1)
  }
  const sorted = [...set].sort()
  let longest = 0, run = 0, prev = ''
  for (const d of sorted) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; longest = Math.max(longest, run); prev = d }
  return { current, longest, loggedToday, capped }
}

export interface FavoriteGenre { genre: string; count: number; total: number }

/**
 * The genre that appears most across the given listens (newest first). Each listen counts once per
 * genre of its album. Ties go to the genre of the more recent listen.
 */
export function favoriteGenre(listens: { genres: string[] }[]): FavoriteGenre | null {
  const tally = new Map<string, { name: string; count: number; firstSeen: number }>()
  listens.forEach((l, i) => {
    for (const g of new Set(l.genres.map((x) => x.trim().toLowerCase()).filter(Boolean))) {
      const original = l.genres.find((x) => x.trim().toLowerCase() === g)!.trim()
      const e = tally.get(g) ?? { name: original, count: 0, firstSeen: i }
      e.count++
      tally.set(g, e)
    }
  })
  const top = [...tally.values()].sort((a, b) => b.count - a.count || a.firstSeen - b.firstSeen)[0]
  return top ? { genre: top.name, count: top.count, total: listens.length } : null
}

const WINDOW = 90
export const byNewest = (a: StoredSession, b: StoredSession) => b.date.localeCompare(a.date) || (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)

export interface ListeningInsights { streak: Streak; favorite: FavoriteGenre | null; lastTen: number }

/**
 * Reads the 90 most recent listens (enough for a streak of up to 90 days) and the albums of the latest ten.
 * That is at most about 100 small reads, so opening the dashboard stays cheap.
 */
export async function loadListeningInsights(db: Firestore = getFirebase().db, uid: string, today = todayLocal()): Promise<ListeningInsights> {
  const snap = await getDocs(query(userCol(db, uid, 'listeningSessions'), orderBy('date', 'desc'), limit(WINDOW)))
  const sessions = snap.docs.map(snapToSession).filter((s): s is StoredSession => s !== null).sort(byNewest)
  const oldest = sessions.at(-1)?.date
  const streak = loggingStreak(sessions.map((s) => s.date.slice(0, 10)), today, sessions.length >= WINDOW ? oldest : undefined)
  const lastTen = sessions.slice(0, 10)
  const ids = [...new Set(lastTen.map((s) => s.albumId))]
  const genres = new Map<string, string[]>()
  await Promise.all(ids.map(async (id) => {
    const a = snapToAlbum(await getDoc(doc(userCol(db, uid, 'albums'), id)))
    genres.set(id, a?.genres ?? [])
  }))
  return { streak, favorite: favoriteGenre(lastTen.map((s) => ({ genres: genres.get(s.albumId) ?? [] }))), lastTen: lastTen.length }
}
