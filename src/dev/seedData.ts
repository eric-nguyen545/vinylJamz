/**
 * Sample data for local development (never used in production). Dates are relative to "today" so the
 * listening streak, charts and recent-activity widgets always look alive. All prices are in USD.
 */
export interface SeedCopy { format: 'LP' | '12"' | '7"'; vinylColor?: string; pressingYear?: number; country?: string; label?: string; price?: number; currency?: 'USD'; daysAgo?: number; place?: string; record?: string; sleeve?: string; seller?: string; notes?: string }
export interface SeedAlbum {
  key: string; title: string; artist: string; year: number; genres: string[]; styles: string[]; tracks?: string[]
  copies: SeedCopy[]
  review?: { rating: number; text: string; vibes: string[]; favorite?: boolean; top?: number[]; firstListenedDaysAgo?: number }
}
export interface SeedPlace { key: string; name: string; address?: string; latitude?: number; longitude?: number }
export interface SeedWant { title: string; artist: string; year: number; genres: string[]; styles: string[]; priority: 'low' | 'medium' | 'high'; target?: number; pressing?: string; notes?: string }
export interface SeedGear { name: string; category: 'turntable' | 'cartridge' | 'phono-preamp' | 'speakers' | 'cables' | 'cleaning'; brand?: string; model?: string; price?: number; daysAgo?: number; seller?: string; condition?: 'new' | 'used' }
export interface SeedListen { album: string; daysAgo: number; whole: boolean; mood?: string; where?: string; notes?: string }
export interface SeedObservation { album: string; type: 'sold' | 'listing' | 'estimate'; price: number; daysAgo: number }
export interface SeedData { places: SeedPlace[]; albums: SeedAlbum[]; wantlist: SeedWant[]; gear: SeedGear[]; listens: SeedListen[]; observations: SeedObservation[] }

const p = (key: string, name: string, address: string | undefined, latitude?: number, longitude?: number): SeedPlace => ({ key, name, address, latitude, longitude })

/** Calendar date (local) n days before `today`, as YYYY-MM-DD. */
export function daysAgoISO(today: Date, n: number): string {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function buildSeed(): SeedData {
  const albums: SeedAlbum[] = [
    { key: 'kob', title: 'Kind of Blue', artist: 'Miles Davis', year: 1959, genres: ['Jazz'], styles: ['Modal'], tracks: ['So What', 'Freddie Freeloader', 'Blue in Green', 'All Blues', 'Flamenco Sketches'],
      copies: [
        { format: 'LP', pressingYear: 1997, country: 'US', label: 'Columbia', price: 28, daysAgo: 300, place: 'downtown', record: 'NM', sleeve: 'VG+', seller: 'PRIVATE-SELLER-1', notes: 'PRIVATE-NOTE: first pressing I ever owned' },
        { format: 'LP', vinylColor: 'Blue Translucent', pressingYear: 2019, country: 'US', label: 'Columbia/Legacy', price: 32, daysAgo: 120, place: 'riverside', record: 'M', sleeve: 'NM' },
      ],
      review: { rating: 9.8, text: 'The one I put on when I can’t decide. Quiet, patient, and somehow never the same twice.', vibes: ['late night'], favorite: true, top: [0, 2, 3], firstListenedDaysAgo: 700 } },
    { key: 'bluetrain', title: 'Blue Train', artist: 'John Coltrane', year: 1958, genres: ['Jazz'], styles: ['Hard Bop'], tracks: ['Blue Train', 'Moment’s Notice', 'Locomotion', 'I’m Old Fashioned', 'Lazy Bird'],
      copies: [{ format: 'LP', pressingYear: 2015, country: 'US', label: 'Blue Note', price: 30, daysAgo: 250, place: 'downtown', record: 'NM', sleeve: 'NM' }],
      review: { rating: 9.1, text: 'Pure momentum from the first horn line.', vibes: ['focus'], top: [0, 1] } },
    { key: 'abbey', title: 'Abbey Road', artist: 'The Beatles', year: 1969, genres: ['Rock'], styles: ['Pop Rock'], tracks: ['Come Together', 'Something', 'Maxwell’s Silver Hammer', 'Oh! Darling', 'Octopus’s Garden', 'I Want You'],
      copies: [{ format: 'LP', pressingYear: 2019, country: 'UK', label: 'Apple', price: 38, daysAgo: 200, place: 'riverside', record: 'NM', sleeve: 'NM' }],
      review: { rating: 9.4, text: 'Side two is a masterclass in how to end a band.', vibes: ['driving'], top: [1, 3, 5] } },
    { key: 'dark', title: 'The Dark Side of the Moon', artist: 'Pink Floyd', year: 1973, genres: ['Rock'], styles: ['Prog Rock'], tracks: ['Speak to Me', 'Breathe', 'On the Run', 'Time', 'The Great Gig in the Sky'],
      copies: [{ format: 'LP', pressingYear: 2016, country: 'US', label: 'Pink Floyd Records', price: 29, daysAgo: 180, place: 'downtown', record: 'NM', sleeve: 'VG+' }],
      review: { rating: 8.7, text: 'Best on a proper system with the lights off.', vibes: ['late night'], top: [1, 3] } },
    { key: 'rumours', title: 'Rumours', artist: 'Fleetwood Mac', year: 1977, genres: ['Rock', 'Pop'], styles: ['Soft Rock'],
      copies: [{ format: 'LP', pressingYear: 1977, country: 'US', label: 'Warner Bros.', price: 22, record: 'VG', sleeve: 'VG' }],
      review: { rating: 8.2, text: 'Every track is a hit and it still sounds like a band in the room.', vibes: ['summer'] } },
    { key: 'purple', title: 'Purple Rain', artist: 'Prince and The Revolution', year: 1984, genres: ['Funk / Soul', 'Rock'], styles: ['Pop Rock'],
      copies: [{ format: 'LP', pressingYear: 2017, country: 'US', label: 'Warner Bros.', price: 27, daysAgo: 90, place: 'riverside', record: 'NM', sleeve: 'NM' }],
      review: { rating: 9.0, text: 'Big, strange, and completely sure of itself.', vibes: ['party'] } },
    { key: 'illmatic', title: 'Illmatic', artist: 'Nas', year: 1994, genres: ['Hip Hop'], styles: ['Boom Bap'],
      copies: [{ format: 'LP', pressingYear: 2014, country: 'US', label: 'Columbia', price: 35, daysAgo: 60, place: 'downtown', record: 'NM', sleeve: 'NM' }],
      review: { rating: 9.6, text: 'Ten tracks, no filler. A whole city in forty minutes.', vibes: ['focus'], favorite: true } },
    { key: 'okc', title: 'OK Computer', artist: 'Radiohead', year: 1997, genres: ['Rock', 'Electronic'], styles: ['Alternative Rock'],
      copies: [{ format: '12"', vinylColor: 'Black', pressingYear: 2016, country: 'EU', label: 'XL Recordings', price: 33, daysAgo: 45, place: 'riverside' }],
      review: { rating: 8.9, text: 'Anxious and beautiful. Better every year.', vibes: ['rainy day'] } },
    { key: 'thriller', title: 'Thriller', artist: 'Michael Jackson', year: 1982, genres: ['Pop', 'Funk / Soul'], styles: ['Disco'],
      copies: [{ format: 'LP', pressingYear: 1982, country: 'US', label: 'Epic', record: 'VG+', sleeve: 'VG', notes: 'Gift from a friend, so no price' }] },
    { key: 'blonde', title: 'Blonde on Blonde', artist: 'Bob Dylan', year: 1966, genres: ['Rock', 'Folk'], styles: ['Folk Rock'],
      copies: [{ format: 'LP', pressingYear: 2010, country: 'US', label: 'Columbia', price: 26, daysAgo: 30, place: 'flea', record: 'VG+', sleeve: 'VG+' }] },
    { key: 'keyoflife', title: 'Songs in the Key of Life', artist: 'Stevie Wonder', year: 1976, genres: ['Funk / Soul'], styles: ['Soul'],
      copies: [{ format: 'LP', pressingYear: 1976, country: 'US', label: 'Tamla', price: 45, daysAgo: 15, place: 'flea', record: 'VG', sleeve: 'VG+' }] },
    { key: 'nevermind', title: 'Nevermind', artist: 'Nirvana', year: 1991, genres: ['Rock'], styles: ['Grunge'],
      copies: [{ format: 'LP', pressingYear: 2011, country: 'US', label: 'DGC', price: 31, daysAgo: 8, place: 'downtown', record: 'NM', sleeve: 'NM' }] },
  ]

  const order = ['kob', 'bluetrain', 'abbey', 'kob', 'dark', 'bluetrain', 'rumours', 'kob', 'purple', 'bluetrain', 'illmatic', 'abbey', 'kob', 'thriller']
  const moods = ['Rainy Sunday morning with coffee', 'After work, shoes off, volume up', 'Cooking dinner', 'Couldn’t sleep, listened start to finish', 'Friends over, played side one', 'Quiet Tuesday, headphones', 'Drove through the whole second side in my head']
  const listens: SeedListen[] = order.map((album, i) => ({ album, daysAgo: i, whole: i % 5 !== 3, mood: moods[i % moods.length], where: i % 2 ? 'Living room' : 'Office', notes: i === 0 ? 'Side B sounded great today.' : undefined }))
  // Older listens, with gaps, so the streak is 14 days and the journal has history.
  for (const [i, d] of [20, 23, 29, 35, 41, 50, 58].entries()) listens.push({ album: ['okc', 'blonde', 'keyoflife', 'kob', 'nevermind', 'dark', 'illmatic'][i]!, daysAgo: d, whole: true, mood: moods[(i + 2) % moods.length] })

  return {
    places: [
      p('downtown', 'Downtown Vinyl', '123 Main St', 44.9778, -93.265),
      p('riverside', 'Riverside Records', '45 River Rd', 44.9689, -93.249),
      p('flea', 'Weekend flea market', undefined),
    ],
    albums,
    wantlist: [
      { title: 'A Love Supreme', artist: 'John Coltrane', year: 1965, genres: ['Jazz'], styles: ['Spiritual Jazz'], priority: 'high', target: 30, pressing: 'Impulse! reissue, gatefold', notes: 'PRIVATE-WANT-NOTE: watch for the Analogue Productions one' },
      { title: 'Mingus Ah Um', artist: 'Charles Mingus', year: 1959, genres: ['Jazz'], styles: ['Hard Bop'], priority: 'medium', target: 28 },
      { title: 'Head Hunters', artist: 'Herbie Hancock', year: 1973, genres: ['Jazz', 'Funk / Soul'], styles: ['Jazz-Funk'], priority: 'low' },
    ],
    gear: [
      { name: 'Rega Planar 3', category: 'turntable', brand: 'Rega', model: 'Planar 3', price: 599, daysAgo: 380, seller: 'PRIVATE-GEAR-SHOP', condition: 'new' },
      { name: 'Ortofon 2M Red', category: 'cartridge', brand: 'Ortofon', model: '2M Red', price: 99, daysAgo: 370, condition: 'new' },
      { name: 'Schiit Mani', category: 'phono-preamp', brand: 'Schiit', model: 'Mani', price: 129, daysAgo: 300, condition: 'used' },
      { name: 'KEF LS50 Meta', category: 'speakers', brand: 'KEF', model: 'LS50 Meta', price: 1299, daysAgo: 200, condition: 'new' },
      { name: 'Speaker cable, 12 ft', category: 'cables', price: 40, daysAgo: 190 },
      { name: 'Record cleaning kit', category: 'cleaning', price: 35, daysAgo: 100 },
      { name: 'Anti-static brush', category: 'cleaning' },
    ],
    listens,
    observations: [
      { album: 'kob', type: 'sold', price: 45, daysAgo: 40 }, { album: 'kob', type: 'listing', price: 60, daysAgo: 15 }, { album: 'kob', type: 'estimate', price: 40, daysAgo: 70 },
      { album: 'illmatic', type: 'sold', price: 38, daysAgo: 25 },
    ],
  }
}
