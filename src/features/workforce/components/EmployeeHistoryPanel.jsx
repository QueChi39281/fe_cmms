import { useEffect, useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { getEmployeeHistory } from '../../../services/api/workforce.js'
import { notifyRequestError } from '../../../services/feedback/toast.js'
import { formatDate } from '../../../utils/formatters.js'
import '../pages/WorkforcePage.css'

const pageSize = 20
const historyFetchSize = 100

function historyColumns(user) {
  return [
    { key: 'username', label: 'Mã người dùng', sortable: true, sortValue: (row) => row.user?.username ?? user?.username ?? '', render: (row) => row.user?.username ?? user?.username ?? '—' },
    { key: 'fullname', label: 'Họ và tên', sortable: true, sortValue: (row) => row.user?.fullName ?? row.user?.fullname ?? row.fullname ?? user?.fullname ?? '', render: (row) => row.user?.fullName ?? row.user?.fullname ?? row.fullname ?? user?.fullname ?? user?.username ?? '—' },
    { key: 'department', label: 'Phòng ban', sortable: true, sortValue: (row) => row.department?.code ?? row.department?.name ?? '', render: (row) => [row.department?.code, row.department?.name].filter(Boolean).join(' — ') || '—' },
    { key: 'position', label: 'Chức vụ' },
    { key: 'startDate', label: 'Ngày bắt đầu', render: (row) => formatDate(row.startDate) },
    { key: 'endDate', label: 'Ngày kết thúc', render: (row) => row.endDate ? formatDate(row.endDate) : 'Đang công tác' },
  ]
}

function PersonalEmployeeHistoryPanel({ user, description, currentUserOnly }) {
  const [page, setPage] = useState(1)
  const params = new URLSearchParams({
    page: String(page),
    limit: String(pageSize),
  })
  if (!currentUserOnly) params.set('userId', String(user?.id ?? 0))
  const { data, loading, error, reload } = useApi(`/employees/history?${params}`)
  const validResponse = Boolean(data && Array.isArray(data.items) && Number.isFinite(Number(data.total)))
  const responseError = data && !validResponse
    ? new Error('Dữ liệu lịch sử công tác trả về không đúng định dạng.')
    : error
  const rows = validResponse ? data.items : []
  const total = validResponse ? Number(data.total) : 0
  const lastPage = Math.max(1, Math.ceil((Number.isFinite(total) ? total : 0) / pageSize))
  const columns = historyColumns(user)

  return (
    <section className="employee-history-panel">
      <div className="panel__header employee-history-panel__header">
        <div><h2>Lịch sử công tác</h2><p>{description}</p></div>
      </div>
      <ApiTable columns={columns} error={responseError} loading={loading} onRetry={reload} rows={rows} />
      {validResponse && !error && (
        <div className="workforce-pagination">
          <span>{total} kết quả</span>
          <div>
            <button className="button button--secondary" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Trước</button>
            <span>Trang {Number(data.page) || page} / {lastPage}</span>
            <button className="button button--secondary" disabled={loading || page >= lastPage} onClick={() => setPage((value) => value + 1)} type="button">Sau</button>
          </div>
        </div>
      )}
    </section>
  )
}

function AllEmployeeHistoryPanel({ description }) {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    let active = true
    async function loadHistory() {
      try {
        const allRecords = []
        let currentPage = 1
        let total = 0
        do {
          const result = await getEmployeeHistory({ me: false, page: currentPage, limit: historyFetchSize })
          if (!Array.isArray(result?.items) || !Number.isFinite(Number(result.total))) {
            throw new Error('Dữ liệu lịch sử công tác trả về không đúng định dạng.')
          }
          allRecords.push(...result.items)
          total = Number(result.total)
          if (allRecords.length >= total || !result.items.length) break
          currentPage += 1
        } while (allRecords.length < total)
        if (active) {
          setRecords(allRecords)
          setError(null)
        }
      } catch (requestError) {
        if (active) {
          setError(requestError)
          notifyRequestError(requestError)
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadHistory()
    return () => { active = false }
  }, [reloadKey])

  const matchingRecords = useMemo(() => {
    const query = appliedSearch.toLocaleLowerCase('vi')
    if (!query) return records
    return records.filter((row) => {
      const username = row.user?.username ?? row.username ?? ''
      const fullname = row.user?.fullName ?? row.user?.fullname ?? row.fullname ?? ''
      return `${username} ${fullname}`.toLocaleLowerCase('vi').includes(query)
    })
  }, [appliedSearch, records])
  const lastPage = Math.max(1, Math.ceil(matchingRecords.length / pageSize))
  const rows = matchingRecords.slice((page - 1) * pageSize, page * pageSize)

  function applySearch(event) {
    event.preventDefault()
    setPage(1)
    setAppliedSearch(search.trim())
  }

  function clearSearch() {
    setSearch('')
    setAppliedSearch('')
    setPage(1)
  }

  function reload() {
    setLoading(true)
    setError(null)
    setReloadKey((key) => key + 1)
  }

  return (
    <section className="employee-history-panel">
      <div className="panel__header employee-history-panel__header">
        <div><h2>Lịch sử công tác</h2><p>{description}</p></div>
      </div>
      <form className="workforce-lookup workforce-history-filter" onSubmit={applySearch}>
        <label><FieldTitle optional>Mã người dùng hoặc họ tên</FieldTitle>
          <div className="workforce-employee-filter__input">
            <input onChange={(event) => setSearch(event.target.value)} placeholder="Nhập mã hoặc họ tên" value={search} />
            {search && <button aria-label="Xóa lọc lịch sử công tác" className="workforce-employee-filter__clear" onClick={clearSearch} title="Xóa lọc" type="button"><X aria-hidden="true" size={14} /></button>}
          </div>
        </label>
        <button aria-label="Tìm trong lịch sử công tác" className="button button--secondary workforce-employee-filter__submit" disabled={loading} title="Tìm trong lịch sử công tác" type="submit"><Search aria-hidden="true" size={16} /></button>
      </form>
      <ApiTable columns={historyColumns(null)} error={error} loading={loading} onRetry={reload} rows={rows} />
      {!loading && !error && (
        <div className="workforce-pagination">
          <span>{matchingRecords.length} kết quả</span>
          <div>
            <button className="button button--secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Trước</button>
            <span>Trang {page} / {lastPage}</span>
            <button className="button button--secondary" disabled={page >= lastPage} onClick={() => setPage((value) => value + 1)} type="button">Sau</button>
          </div>
        </div>
      )}
    </section>
  )
}

export default function EmployeeHistoryPanel({ user, currentUserOnly = false, description = 'Lịch sử công tác của tài khoản.' }) {
  return user
    ? <PersonalEmployeeHistoryPanel currentUserOnly={currentUserOnly} description={description} user={user} />
    : <AllEmployeeHistoryPanel description={description} />
}
