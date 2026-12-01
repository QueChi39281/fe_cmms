import { RefreshCw } from 'lucide-react'

export default function ApiTable({ columns, rows, loading, error, onRetry, actions }) {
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
              <tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}{actions && <th>Thao tác</th>}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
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
