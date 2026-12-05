/**
 * A tiny in-memory stand-in for the parts of Firestore the publishing code uses (documents, simple
 * equality queries, batches, transactions). Lets tests run the real publishing logic without an emulator.
 * Use it with: vi.mock('firebase/firestore', async (orig) => ({ ...(await orig()), ...(await import('../test/fakeFirestore')).fakeFirestore }))
 */
type Data = Record<string, unknown>
export const SERVER_TS = '<<server timestamp>>'

export const store = new Map<string, Data>()
export const commits: { kind: 'set' | 'delete'; path: string; data?: Data }[][] = []
export const reset = () => { store.clear(); commits.length = 0 }
export const put = (path: string, data: Data) => { store.set(path, data) }
export const read = (path: string) => store.get(path)

interface Ref { __ref: 'doc' | 'col'; path: string; id: string }
const mkRef = (kind: 'doc' | 'col', segs: string[]): Ref => ({ __ref: kind, path: segs.join('/'), id: segs[segs.length - 1] ?? '' })
const segs = (args: unknown[]) => args.slice(1).filter((a): a is string => typeof a === 'string')

const snap = (path: string) => ({ id: path.split('/').pop()!, ref: mkRef('doc', path.split('/')), exists: () => store.has(path), data: () => store.get(path) })

interface Constraint { t: 'where' | 'orderBy' | 'limit'; field?: string; op?: string; value?: unknown; n?: number; dir?: string }
interface Query { __ref: 'query'; col: Ref; constraints: Constraint[] }

const docsIn = (col: Ref) => [...store.keys()].filter((p) => p.startsWith(`${col.path}/`) && p.slice(col.path.length + 1).split('/').length === 1)

let nextId = 1
const isCol = (x: unknown): x is Ref => !!x && typeof x === 'object' && (x as Ref).__ref === 'col'

export const fakeFirestore = {
  // doc(collectionRef) makes a new document with an automatic ID, like Firestore does.
  doc: (...a: unknown[]) => (isCol(a[0]) ? mkRef('doc', [...a[0].path.split('/'), `auto${nextId++}`]) : mkRef('doc', segs(a))),
  collection: (...a: unknown[]) => mkRef('col', segs(a)),
  where: (field: string, op: string, value: unknown): Constraint => ({ t: 'where', field, op, value }),
  orderBy: (field: string, dir = 'asc'): Constraint => ({ t: 'orderBy', field, dir }),
  limit: (n: number): Constraint => ({ t: 'limit', n }),
  query: (col: Ref, ...constraints: Constraint[]): Query => ({ __ref: 'query', col, constraints }),
  serverTimestamp: () => SERVER_TS,
  getDoc: async (ref: Ref) => snap(ref.path),
  getDocs: async (q: Query | Ref) => {
    const col = '__ref' in q && q.__ref === 'query' ? q.col : (q as Ref)
    const constraints = '__ref' in q && q.__ref === 'query' ? q.constraints : []
    let paths = docsIn(col)
    for (const c of constraints) {
      if (c.t === 'where') paths = paths.filter((p) => { const v = store.get(p)?.[c.field!]; return c.op === '==' ? v === c.value : c.op === 'in' ? (c.value as unknown[]).includes(v) : true })
    }
    const order = constraints.find((c) => c.t === 'orderBy')
    if (order) paths.sort((a, b) => String(store.get(a)?.[order.field!] ?? '').localeCompare(String(store.get(b)?.[order.field!] ?? '')) * (order.dir === 'desc' ? -1 : 1))
    const lim = constraints.find((c) => c.t === 'limit')?.n
    if (lim !== undefined) paths = paths.slice(0, lim)
    const docs = paths.map(snap)
    return { docs, size: docs.length, empty: docs.length === 0 }
  },
  setDoc: async (ref: Ref, data: Data) => { store.set(ref.path, data) },
  addDoc: async (col: Ref, data: Data) => { const ref = mkRef('doc', [...col.path.split('/'), `auto${nextId++}`]); store.set(ref.path, data); return ref },
  updateDoc: async (ref: Ref, data: Data) => { if (!store.has(ref.path)) throw new Error(`No document to update: ${ref.path}`); store.set(ref.path, { ...store.get(ref.path), ...data }) },
  runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => fn({
    get: async (ref: Ref) => snap(ref.path),
    set: (ref: Ref, data: Data) => { store.set(ref.path, data) },
    update: (ref: Ref, data: Data) => { store.set(ref.path, { ...store.get(ref.path), ...data }) },
    delete: (ref: Ref) => { store.delete(ref.path) },
  }),
  deleteDoc: async (ref: Ref) => { store.delete(ref.path) },
  writeBatch: () => {
    const ops: { kind: 'set' | 'delete'; path: string; data?: Data }[] = []
    return {
      set(ref: Ref, data: Data) { ops.push({ kind: 'set', path: ref.path, data }) },
      delete(ref: Ref) { ops.push({ kind: 'delete', path: ref.path }) },
      update(ref: Ref, data: Data) { ops.push({ kind: 'set', path: ref.path, data: { ...store.get(ref.path), ...data } }) },
      async commit() { for (const o of ops) { if (o.kind === 'set') store.set(o.path, o.data!); else store.delete(o.path) } commits.push(ops) },
    }
  },
}
