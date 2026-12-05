import type { ListeningInsights } from '../lib/insights'

/** Text for the two listening tiles, shared by the dashboard and the statistics page. */
export function streakText(i: ListeningInsights | null) {
  if (!i) return { value: '—', sub: undefined as string | undefined }
  const { current, longest, loggedToday, capped } = i.streak
  const value = current === 0 ? '0 days' : `${current}${capped ? '+' : ''} ${current === 1 ? 'day' : 'days'}`
  const sub = current === 0 ? (longest ? `Best: ${longest} ${longest === 1 ? 'day' : 'days'}` : 'Log a listen to start one')
    : loggedToday ? `Best: ${longest} ${longest === 1 ? 'day' : 'days'}` : 'Listen today to keep it going'
  return { value, sub }
}

export function favoriteText(i: ListeningInsights | null) {
  if (!i) return { value: '—', sub: undefined as string | undefined }
  if (!i.favorite) return { value: 'None yet', sub: i.lastTen === 0 ? 'Log some listens' : 'Your recent albums have no genre saved' }
  return { value: i.favorite.genre, sub: `${i.favorite.count} of your last ${i.favorite.total} ${i.favorite.total === 1 ? 'listen' : 'listens'}` }
}
