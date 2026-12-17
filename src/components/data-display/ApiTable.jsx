import { isValidElement, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, RefreshCw } from 'lucide-react'

function getRenderedText(value) {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.map(getRenderedText).join(' ')
  if (isValidElement(value)) return getRenderedText(value.props.children)
  return ''
}

function getSortValue(row, column) {
  if (column.sortValue) return column.sortValue(row)
  const value = row[column.key]
  if (value !== undefined) {
    if (value && typeof value === 'object') {
      return value.code ?? value.name ?? value.fullname ?? value.username ?? value.title ?? ''
    }
    return value
  }
  return column.render ? getRenderedText(column.render(row, 0)) : ''
}

export default function ApiTable({ columns, rows, loading, error, onRetry, actions }) {
  const [sort, setSort] = useState({ key: null, direction: 'asc' })
  const sortedRows = useMemo(() => {
    if (!sort.key) return rows
    const column = columns.find((item) => item.key === sort.key)
    if (!column) return rows
    return [...rows].sort((a, b) => {
      const left = getSortValue(a, column)
      const right = getSortValue(b, column)
      const leftMissing = left == null || (typeof left === 'number' && Number.isNaN(left))
      const rightMissing = right == null || (typeof right === 'number' && Number.isNaN(right))
      if (leftMissing && rightMissing) return 0
      if (leftMissing) return 1
      if (rightMissing) return -1
      const comparison = typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(left).localeCompare(String(right), 'vi', { numeric: true, sensitivity: 'base' })
      return sort.direction === 'asc' ? comparison : -comparison
    })
  }, [columns, rows, sort])

  function toggleSort(key) {
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }))
  }

  return (
    <section aria-busy={loading} className="panel api-table-panel">
      <div className="api-table-scroll">
        <table className="api-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th className={[
                  column.sticky && 'api-table__sticky-column',
                  column.compact && 'api-table__compact-column',
                ].filter(Boolean).join(' ') || undefined} key={column.key} style={column.sticky ? { left: column.stickyOffset ?? 0 } : undefined}>
                  {column.sortable !== false && column.key !== 'actions' ? (
                    <button className="table-sort" onClick={() => toggleSort(column.key)} type="button">
                      {column.label}
                      {sort.key !== column.key ? <ArrowUpDown size={12} /> : sort.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                    </button>
                  ) : column.label}
                </th>
              ))}
              {actions && <th>Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {loading || error || sortedRows.length === 0 ? (
              <tr>
                <td className="api-table-state-cell" colSpan={columns.length + (actions ? 1 : 0)}>
                  <div className="api-table-state" role="status">
                    {loading ? 'Đang tải dữ liệu...' : error ? (
                      <>
                        <span>Không thể tải dữ liệu.</span>
                        <button className="button button--secondary" type="button" onClick={onRetry}><RefreshCw size={14} /> Thử lại</button>
                      </>
                    ) : 'Chưa có dữ liệu phù hợp.'}
                  </div>
                </td>
              </tr>
            ) : sortedRows.map((row, rowIndex) => (
              <tr key={row.id}>
                {columns.map((column) => (
                  <td className={[
                    column.sticky && 'api-table__sticky-column',
                    column.compact && 'api-table__compact-column',
                  ].filter(Boolean).join(' ') || undefined} key={column.key} style={column.sticky ? { left: column.stickyOffset ?? 0 } : undefined}>
                    {column.render ? column.render(row, rowIndex) : row[column.key] ?? '—'}
                  </td>
                ))}
                {actions && <td>{actions(row)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
