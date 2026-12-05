import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { ChartCard, type ChartRow } from './ChartCard'

const rows: ChartRow[] = [
  { label: '1950s', value: 2, items: [{ title: 'Kind of Blue', sub: 'Miles Davis', href: '/collection/a1' }, { title: 'Giant Steps', sub: 'John Coltrane', href: '/collection/a2' }] },
  { label: '1960s', value: 1, items: [{ title: 'Abbey Road' }] },
  { label: '1970s', value: 0 },
]
const renderCard = (r: ChartRow[] = rows) => render(<MemoryRouter><ChartCard title="Albums by decade" columns={['Decade', 'Albums']} rows={r}><div>the chart</div></ChartCard></MemoryRouter>)

describe('ChartCard', () => {
  beforeEach(() => localStorage.clear())

  it('shows the chart first, with a toggle to the table', () => {
    renderCard()
    expect(screen.getByText('the chart')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByRole('button', { name: 'chart' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'table' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('switches to a table that lists the vinyls behind each value', async () => {
    renderCard()
    await userEvent.click(screen.getByRole('button', { name: 'table' }))
    expect(screen.queryByText('the chart')).toBeNull()
    const table = screen.getByRole('table', { name: 'Albums by decade' })
    expect(within(table).getByRole('columnheader', { name: 'vinyls' })).toBeInTheDocument()
    const row = within(table).getByRole('row', { name: /1950s/ })
    await userEvent.click(within(row).getByText('2 vinyls'))
    expect(within(row).getByRole('link', { name: 'Kind of Blue' })).toHaveAttribute('href', '/collection/a1')
    expect(within(row).getByText('Giant Steps')).toBeInTheDocument()
  })

  it('uses a singular label for one vinyl, plain text without a link, and a dash when there is none', async () => {
    renderCard()
    await userEvent.click(screen.getByRole('button', { name: 'table' }))
    const sixties = screen.getByRole('row', { name: /1960s/ })
    expect(within(sixties).getByText('1 vinyl')).toBeInTheDocument()
    await userEvent.click(within(sixties).getByText('1 vinyl'))
    expect(within(sixties).queryByRole('link')).toBeNull()
    expect(within(sixties).getByText('Abbey Road')).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /1970s/ })).getByText('—')).toBeInTheDocument()
  })

  it('goes back to the chart and remembers the last choice', async () => {
    const first = renderCard()
    await userEvent.click(screen.getByRole('button', { name: 'table' }))
    first.unmount()
    renderCard()
    expect(screen.getByRole('table')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'chart' }))
    expect(screen.getByText('the chart')).toBeInTheDocument()
  })

  it('hides the toggle and says so when there is no data', () => {
    renderCard([])
    expect(screen.getByText('Not enough data yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
