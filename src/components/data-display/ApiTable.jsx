import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, RefreshCw } from 'lucide-react'

export default function ApiTable({ columns, rows, loading, error, onRetry, actions }) {
  const [sort, setSort] = useState({ key: null, direction: 'asc' })
  const sortedRows = useMemo(() => {
    if (!sort.key) return rows
    const column = columns.find((item) => item.key === sort.key)
    if (!column) return rows
    return [...rows].sort((a, b) => {
      const left = column.sortValue ? column.sortValue(a) : a[sort.key]
      const right = column.sortValue ? column.sortValue(b) : b[sort.key]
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
    <section className="panel api-table-panel">
      {loading ? (
        <p className="api-table-state">Đang tải dữ liệu...</p>
      ) : error ? (
        <div className="api-table-state">
          <span>{error.message || 'Không thể tải dữ liệu từ máy chủ.'}</span>
          <button className="button button--secondary" type="button" onClick={onRetry}><RefreshCw size={14} /> Thử lại</button>
        </div>
      ) : rows.length === 0 ? (
        <p className="api-table-state">Chưa có dữ liệu phù hợp.</p>
      ) : (
        <div className="api-table-scroll">
          <table className="api-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.key}>
                    {column.sortable ? (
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
              {sortedRows.map((row) => (
                <tr key={row.id}>
                  {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : row[column.key] ?? '—'}</td>)}
                  {actions && <td>{actions(row)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
