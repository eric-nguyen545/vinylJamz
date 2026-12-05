import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** A vinyl (or other item) behind a chart value. `href` makes it a link to the album. */
export interface ChartItem { title: string; sub?: string; href?: string }
export interface ChartRow { label: string; value: string | number; items?: ChartItem[] }

interface Props {
  title: string
  note?: string
  /** Headings for the first two table columns. A third column, "Vinyls", is added automatically. */
  columns: [string, string]
  rows: ChartRow[]
  children: ReactNode
  /** What the items are called in the table ("vinyls" by default). */
  itemsLabel?: string
}

type View = 'chart' | 'table'
const KEY = 'vinyl-archive:chart-view'
const readView = (): View => { try { return localStorage.getItem(KEY) === 'table' ? 'table' : 'chart' } catch { return 'chart' } }

/**
 * A chart that can be switched to a table. In the table, each value lists the vinyls that make it up,
 * so you can see what is behind a bar or slice. The last view you chose is remembered for next time.
 */
export function ChartCard({ title, note, columns, rows, children, itemsLabel = 'vinyls' }: Props) {
  const [view, setView] = useState<View>(readView)
  const choose = (v: View) => { setView(v); try { localStorage.setItem(KEY, v) } catch { /* not remembered */ } }
  const noun = itemsLabel.endsWith('s') ? itemsLabel.slice(0, -1) : itemsLabel

  return (
    <section aria-label={title} className="rounded-2xl bg-sleeve p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-xl font-medium">{title}</h2>
        {rows.length > 0 && (
          <div role="group" aria-label={`${title} view`} className="flex overflow-hidden rounded-lg border border-groove text-sm">
            {(['chart', 'table'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => choose(v)}
                className={`px-3 py-1.5 font-medium capitalize ${view === v ? 'bg-label text-label-ink' : 'bg-sleeve-hi hover:bg-groove'}`}>{v}</button>
            ))}
          </div>
        )}
      </div>
      {note && <p className="mt-1 text-sm text-dust">{note}</p>}
      {rows.length === 0
        ? <p className="mt-6 text-dust">Not enough data yet.</p>
        : view === 'chart'
          ? <div className="mt-4" role="img" aria-label={`${title}. Switch to the table view for the exact values.`}>{children}</div>
          : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">{title}</caption>
                <thead className="text-dust"><tr>
                  <th scope="col" className="py-1.5 pr-4 font-normal">{columns[0]}</th>
                  <th scope="col" className="py-1.5 pr-4 font-normal">{columns[1]}</th>
                  <th scope="col" className="py-1.5 font-normal capitalize">{itemsLabel}</th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-t border-groove align-top">
                      <th scope="row" className="py-2 pr-4 font-medium">{r.label}</th>
                      <td className="py-2 pr-4">{r.value}</td>
                      <td className="py-2">
                        {r.items && r.items.length > 0
                          ? (
                            <details>
                              <summary className="cursor-pointer text-label">{r.items.length} {r.items.length === 1 ? noun : itemsLabel}</summary>
                              <ul className="mt-1 flex flex-col gap-0.5">
                                {r.items.map((it, i) => (
                                  <li key={`${it.title}-${i}`}>
                                    {it.href ? <Link to={it.href} className="underline-offset-4 hover:underline">{it.title}</Link> : <span>{it.title}</span>}
                                    {it.sub && <span className="text-dust"> {it.sub}</span>}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )
                          : <span className="text-dust">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
    </section>
  )
}
