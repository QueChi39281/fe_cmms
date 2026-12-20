import { useMemo, useState } from 'react'
import { BarChart3, PieChart, Table2 } from 'lucide-react'
import './ReportBreakdown.css'

export default function ReportBreakdown({ title, summary, rows = [], loading = false, error = null }) {
  const [view, setView] = useState('columns')
  const maxValue = Math.max(1, ...rows.map((row) => Number(row.value) || 0))
  const total = rows.reduce((sum, row) => sum + Math.max(0, Number(row.value) || 0), 0)
  const pieStyle = useMemo(() => {
    if (!total) return { background: '#edf1f5' }
    let currentAngle = 0
    const segments = rows
      .map((row, index) => {
        const value = Math.max(0, Number(row.value) || 0)
        const start = currentAngle
        currentAngle += (value / total) * 360
        return value ? `var(--report-chart-color-${index % 8}) ${start}deg ${currentAngle}deg` : null
      })
      .filter(Boolean)
    return { background: `conic-gradient(${segments.join(', ')})` }
  }, [rows, total])
  const hasRows = rows.length > 0

  return (
    <article className="panel report-breakdown">
      <header className="report-breakdown__header">
        <div>
          <h2>{title}</h2>
          {summary && <p>{summary}</p>}
        </div>
        {!loading && !error && hasRows && (
          <div aria-label={`Cách hiển thị ${title}`} className="report-breakdown__view-controls" role="group">
            {view !== 'table' && (
              <>
                <button
                  aria-label="Biểu đồ cột"
                  aria-pressed={view === 'columns'}
                  className={view === 'columns' ? 'is-active' : ''}
                  onClick={() => setView('columns')}
                  title="Biểu đồ cột"
                  type="button"
                ><BarChart3 size={15} /></button>
                <button
                  aria-label="Biểu đồ tròn"
                  aria-pressed={view === 'pie'}
                  className={view === 'pie' ? 'is-active' : ''}
                  onClick={() => setView('pie')}
                  title="Biểu đồ tròn"
                  type="button"
                ><PieChart size={15} /></button>
              </>
            )}
            <button
              aria-label={view === 'table' ? 'Hiển thị biểu đồ' : 'Hiển thị dạng bảng'}
              className={view === 'table' ? 'is-active' : ''}
              onClick={() => setView((current) => current === 'table' ? 'columns' : 'table')}
              title={view === 'table' ? 'Hiển thị biểu đồ' : 'Hiển thị dạng bảng'}
              type="button"
            >{view === 'table' ? <BarChart3 size={15} /> : <Table2 size={15} />}</button>
          </div>
        )}
      </header>
      {error ? (
        <p className="report-breakdown__state report-breakdown__state--error" role="alert">{error}</p>
      ) : loading ? (
        <p className="report-breakdown__state">Đang tải số liệu...</p>
      ) : hasRows ? view === 'table' ? (
        <div className="report-breakdown__table-wrap">
          <table className="report-breakdown__table">
            <thead><tr><th scope="col">Nhóm</th><th scope="col">Số lượng</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td>{row.value ?? 0}{row.detail && <small>{row.detail}</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view === 'pie' ? (
        <div className="report-breakdown__pie-view">
          <div
            aria-label={`Biểu đồ tròn ${title}, tổng ${total}`}
            className="report-breakdown__pie"
            role="img"
            style={pieStyle}
          ><span>{total}</span></div>
          <ul className="report-breakdown__legend">
            {rows.map((row, index) => (
              <li key={row.label}>
                <i style={{ background: `var(--report-chart-color-${index % 8})` }} />
                <span title={row.label}>{row.label}</span>
                <strong>{row.value ?? 0}</strong>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div aria-label={`Biểu đồ cột ${title}`} className="report-breakdown__column-view" role="img">
          {rows.map((row, index) => {
            const value = Math.max(0, Number(row.value) || 0)
            return (
              <div className="report-breakdown__column-item" key={row.label}>
                <strong>{row.value ?? 0}</strong>
                <span className="report-breakdown__column-track">
                  <span
                    style={{
                      height: `${value ? Math.max(4, (value / maxValue) * 100) : 0}%`,
                      background: `var(--report-chart-color-${index % 8})`,
                    }}
                  />
                </span>
                <span className="report-breakdown__column-label" title={row.label}>{row.label}</span>
              </div>
            )
          })}
        </div>
      )
      : (
        <p className="report-breakdown__state">Không có số liệu trong khoảng thời gian này.</p>
      )}
    </article>
  )
}
