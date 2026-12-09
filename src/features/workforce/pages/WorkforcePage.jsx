import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import SearchableSelect from '../../../components/forms/SearchableSelect.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { getUsers } from '../../../services/api/users.js'
import { assignExpertise, createDepartment, createEmployee, createExpertise, endEmployeeTenure, getDepartments, getExpertises, unassignExpertise } from '../../../services/api/workforce.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import './WorkforcePage.css'

const pageSize = 20
const tabs = [
  { id: 'employees', label: 'Nhân viên' },
  { id: 'departments', label: 'Phòng ban' },
  { id: 'expertises', label: 'Chuyên môn' },
  { id: 'history', label: 'Lịch sử công tác' },
]

function roleId(role) {
  return String(role?.id ?? '').toLowerCase()
}

function itemsFrom(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.items)) return data.items
  return null
}

async function fetchAllPages(fetchPage, label) {
  const items = []
  let page = 1
  let total = 0
  do {
    const result = await fetchPage(page, pageSize * 5)
    const currentItems = itemsFrom(result)
    if (!currentItems) throw new Error(`Danh sách ${label} không đúng định dạng.`)
    items.push(...currentItems)
    total = Number(result?.total)
    if (!Number.isFinite(total) || items.length >= total || !currentItems.length) break
    page += 1
  } while (items.length < total)
  return items
}

function paginatedPath(path, page, me) {
  const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
  if (me) params.set('me', me)
  return `${path}?${params}`
}

function PageHeading() {
  return (
    <div className="page-heading workforce-heading">
      <div>
        <h1>Nhân sự &amp; tổ chức</h1>
        <p className="page-description">Quản lý hồ sơ nhân viên, phòng ban và chuyên môn.</p>
      </div>
    </div>
  )
}

function RequestState({ loading, error, reload }) {
  if (loading) return <p className="workforce-request-state" role="status">Đang tải dữ liệu...</p>
  if (!error) return null
  return (
    <div className="workforce-error" role="alert">
      <span>{error.message || 'Không thể tải dữ liệu.'}</span>
      <button className="button button--secondary" onClick={reload} type="button">Thử lại</button>
    </div>
  )
}

function InvalidResponse({ data }) {
  if (!data || itemsFrom(data)) return null
  return <p className="workforce-error" role="alert">Dữ liệu danh sách không đúng định dạng.</p>
}

function DataTable({ columns, rows, rowKey }) {
  const [sort, setSort] = useState({ key: null, direction: 'asc' })
  const sortedRows = useMemo(() => {
    if (!sort.key) return rows
    const column = columns.find((item) => item.key === sort.key)
    if (!column) return rows
    return [...rows].sort((leftRow, rightRow) => {
      const left = column.sortValue ? column.sortValue(leftRow) : leftRow[column.key]
      const right = column.sortValue ? column.sortValue(rightRow) : rightRow[column.key]
      const leftMissing = left == null || left === ''
      const rightMissing = right == null || right === ''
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
    <div className="workforce-table-wrap">
      <table className="workforce-table">
        <thead><tr>{columns.map((column) => (
          <th key={column.key}>
            {column.sortable === false ? column.label : (
              <button className="workforce-table__sort" onClick={() => toggleSort(column.key)} type="button">
                {column.label}
                {sort.key !== column.key ? <ArrowUpDown size={12} /> : sort.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
              </button>
            )}
          </th>
        ))}</tr></thead>
        <tbody>
          {sortedRows.length ? sortedRows.map((row, index) => (
            <tr key={rowKey(row, index)}>
              {columns.map((column) => <td key={column.key}>{column.render ? column.render(row, index) : row[column.key] ?? '—'}</td>)}
            </tr>
          )) : <tr><td className="workforce-empty" colSpan={columns.length}>Chưa có dữ liệu.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

function Pagination({ data, page, setPage, loading }) {
  if (!data || !Number.isFinite(Number(data.total))) return null
  const total = Number(data.total)
  const limit = Number(data.limit) || pageSize
  const lastPage = Math.max(1, Math.ceil(total / limit))
  return (
    <div className="workforce-pagination">
      <span>{total} kết quả</span>
      <div>
        <button className="button button--secondary" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Trước</button>
        <span>Trang {Number(data.page) || page} / {lastPage}</span>
        <button className="button button--secondary" disabled={loading || page >= lastPage} onClick={() => setPage((value) => value + 1)} type="button">Sau</button>
      </div>
    </div>
  )
}

function Panel({ title, description, actions, children }) {
  return (
    <section className="panel workforce-panel">
      <div className="workforce-panel__header">
        <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
        {actions}
      </div>
      {children}
    </section>
  )
}

function EmployeesPanel({ canManage }) {
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState({ me: '', department: '' })
  const [appliedFilters, setAppliedFilters] = useState(filters)
  const [showCreate, setShowCreate] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [userOptions, setUserOptions] = useState([])
  const [departmentOptions, setDepartmentOptions] = useState([])
  const [referenceLoading, setReferenceLoading] = useState(true)
  const [referenceError, setReferenceError] = useState(null)
  const params = useMemo(() => {
    const query = new URLSearchParams({ page: String(page), limit: String(pageSize) })
    if (appliedFilters.me) query.set('me', appliedFilters.me)
    if (appliedFilters.department) query.set('department', appliedFilters.department)
    return query.toString()
  }, [appliedFilters, page])
  const { data, loading, error, reload } = useApi(`/employees?${params}`)
  const rows = itemsFrom(data) ?? []

  useEffect(() => {
    let active = true
    Promise.all([
      fetchAllPages((currentPage, limit) => getDepartments({ page: currentPage, limit }), 'phòng ban'),
      canManage
        ? fetchAllPages((currentPage, limit) => getUsers(`?page=${currentPage}&limit=${limit}`), 'người dùng')
        : Promise.resolve([]),
    ])
      .then(([departments, users]) => {
        if (!active) return
        setDepartmentOptions(departments)
        setUserOptions(users)
        setReferenceError(null)
      })
      .catch((requestError) => {
        if (active) setReferenceError(requestError)
      })
      .finally(() => active && setReferenceLoading(false))
    return () => { active = false }
  }, [canManage])

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setSubmitting(true)
    try {
      const body = {
        userId: Number(values.get('userId')),
        departmentId: Number(values.get('departmentId')),
        position: String(values.get('position')).trim(),
        startDate: values.get('startDate'),
      }
      const endDate = values.get('endDate')
      if (endDate) body.endDate = endDate
      await createEmployee(body)
      form.reset()
      setShowCreate(false)
      notifyToast('success', 'Đã tạo hồ sơ nhân viên.')
      if (page === 1) reload()
      else setPage(1)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  function applyFilters(event) {
    event.preventDefault()
    setPage(1)
    const search = filters.department.trim().toLocaleLowerCase('vi')
    const department = departmentOptions.find((item) => (
      item.code?.toLocaleLowerCase('vi') === search
      || item.name?.toLocaleLowerCase('vi') === search
    ))
    setAppliedFilters({
      ...filters,
      department: department?.name ?? filters.department,
    })
  }

  const columns = [
    { key: 'username', label: 'Mã nhân viên', sortValue: (row) => row.user?.username ?? '', render: (row) => row.user?.username ?? '—' },
    { key: 'name', label: 'Họ và tên', sortValue: (row) => row.user?.fullname ?? row.user?.username ?? '', render: (row) => row.user?.fullname ?? row.user?.username ?? '—' },
    { key: 'department', label: 'Phòng ban', sortValue: (row) => row.employee?.department?.code ?? row.employee?.department?.name ?? '', render: (row) => [row.employee?.department?.code, row.employee?.department?.name].filter(Boolean).join(' — ') || '—' },
    { key: 'position', label: 'Chức vụ', render: (row) => row.employee?.position ?? '—' },
    ...(canManage ? [{
      key: 'endDate',
      label: 'Kết thúc công tác',
      sortable: false,
      render: (row) => <EndTenureAction employee={row.employee} reload={reload} />,
    }] : []),
  ]

  return (
    <div className="workforce-stack">
      <Panel
        title="Danh sách nhân viên"
        description="Danh sách nhân viên; có thể lọc theo phạm vi và phòng ban."
        actions={canManage && <button className="button button--primary" onClick={() => setShowCreate((value) => !value)} type="button">{showCreate ? 'Đóng biểu mẫu' : 'Tạo hồ sơ'}</button>}
      >
        {showCreate && canManage && (
          <form className="api-form workforce-form" onSubmit={handleCreate}>
            <h2>Tạo hồ sơ nhân viên</h2>
            {referenceError && <p className="api-form__wide workforce-error" role="alert">{referenceError.message}</p>}
            <label><FieldTitle required>Nhân viên</FieldTitle>
              <SearchableSelect name="userId" options={userOptions.map((option) => ({ value: String(option.id), label: [option.username, option.fullname].filter(Boolean).join(' — '), searchText: `${option.username ?? ''} ${option.fullname ?? ''}` }))} placeholder={referenceLoading ? 'Đang tải danh sách...' : 'Chọn nhân viên'} required />
            </label>
            <label><FieldTitle required>Phòng ban</FieldTitle>
              <SearchableSelect name="departmentId" options={departmentOptions.map((option) => ({ value: String(option.id), label: [option.code, option.name].filter(Boolean).join(' — '), searchText: `${option.code ?? ''} ${option.name ?? ''}` }))} placeholder={referenceLoading ? 'Đang tải danh sách...' : 'Chọn phòng ban'} required />
            </label>
            <label><FieldTitle required>Chức vụ</FieldTitle><input maxLength="100" name="position" required /></label>
            <label><FieldTitle required>Ngày bắt đầu</FieldTitle><input name="startDate" required type="date" /></label>
            <label><FieldTitle optional>Ngày kết thúc</FieldTitle><input name="endDate" type="date" /></label>
            <div className="api-form__actions">
              <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo hồ sơ'}</button>
              <button className="button button--secondary" onClick={() => setShowCreate(false)} type="button">Hủy</button>
            </div>
          </form>
        )}
        <form className="workforce-filters" onSubmit={applyFilters}>
          <label><FieldTitle optional>Mã hoặc tên phòng ban</FieldTitle>
            <input list="workforce-departments" onChange={(event) => setFilters((value) => ({ ...value, department: event.target.value }))} value={filters.department} />
            <datalist id="workforce-departments">
              {departmentOptions.flatMap((department) => [
                <option key={`${department.id}-code`} value={department.code} />,
                <option key={`${department.id}-name`} value={department.name} />,
              ])}
            </datalist>
          </label>
          <label><FieldTitle optional>Phạm vi</FieldTitle>
            <select onChange={(event) => setFilters((value) => ({ ...value, me: event.target.value }))} value={filters.me}>
              <option value="">Tất cả</option><option value="true">Của tôi</option><option value="false">Toàn bộ</option>
            </select>
          </label>
          <button className="button button--secondary" type="submit">Áp dụng lọc</button>
        </form>
        <RequestState error={error} loading={loading} reload={reload} />
        <InvalidResponse data={data} />
        {data && !error && !loading && itemsFrom(data) && (
          <>
            <DataTable columns={columns} rowKey={(row, index) => row.employee?.id ?? row.user?.id ?? index} rows={rows} />
            <Pagination data={data} loading={loading} page={page} setPage={setPage} />
          </>
        )}
      </Panel>
      <EmployeeLookupPanel />
    </div>
  )
}

function findEmployeeSuggestion(matches, query, activeIndex = -1) {
  if (!matches.length) return { error: 'Mã nhân viên hoặc tên nhân viên không tồn tại.' }
  const normalizedQuery = query.trim().toLocaleLowerCase('vi')
  const exactMatch = matches.find((user) => (
    [user.username, user.fullname]
      .some((value) => String(value ?? '').trim().toLocaleLowerCase('vi') === normalizedQuery)
  ))
  const user = matches[activeIndex] ?? exactMatch ?? (matches.length === 1 ? matches[0] : null)
  return user ? { user } : { error: 'Hãy chọn nhân viên trong danh sách gợi ý.' }
}

function EmployeeLookupPanel() {
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState([])
  const [selectedUserId, setSelectedUserId] = useState('')
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const lookupAfterSearch = useRef(false)

  function selectUser(user) {
    setSelectedUserId(String(user.id))
    setError(null)
  }

  useEffect(() => {
    const query = search.trim()
    if (!query) return undefined

    let active = true
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError(null)
      try {
        const result = await getUsers(`?search=${encodeURIComponent(query)}&page=1&limit=100`)
        if (!active) return
        const matches = itemsFrom(result)
        if (!matches) throw new Error('Danh sách gợi ý không đúng định dạng.')
        setUsers(matches)
        setActiveSuggestion(-1)
        setLoading(false)
        if (!matches.length) setError(new Error('Mã nhân viên hoặc tên nhân viên không tồn tại.'))
        if (lookupAfterSearch.current) {
          lookupAfterSearch.current = false
          const resolution = findEmployeeSuggestion(matches, query)
          if (resolution.user) setSelectedUserId(String(resolution.user.id))
          else setError(new Error(resolution.error))
        }
      } catch (requestError) {
        if (!active) return
        setUsers([])
        setActiveSuggestion(-1)
        setLoading(false)
        setError(requestError)
        lookupAfterSearch.current = false
      }
    }, 250)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [search])

  function searchUsers(event) {
    event.preventDefault()
    if (!search.trim()) return
    if (loading) {
      lookupAfterSearch.current = true
      return
    }
    const resolution = findEmployeeSuggestion(users, search, activeSuggestion)
    if (resolution.user) selectUser(resolution.user)
    else setError(new Error(resolution.error))
  }

  function handleSearchKeyDown(event) {
    if (event.key === 'ArrowDown' && users.length) {
      event.preventDefault()
      setActiveSuggestion((current) => Math.min(current + 1, users.length - 1))
    } else if (event.key === 'ArrowUp' && users.length) {
      event.preventDefault()
      setActiveSuggestion((current) => Math.max(current - 1, 0))
    }
  }

  return (
    <Panel title="Tra cứu hồ sơ nhân viên" description="Tìm theo mã nhân viên hoặc họ tên.">
      <form className="workforce-lookup workforce-lookup--employee" onSubmit={searchUsers}>
        <div className="workforce-lookup__autocomplete">
          <label htmlFor="employee-lookup-search"><FieldTitle required>Mã nhân viên hoặc họ tên</FieldTitle></label>
          <input
            aria-autocomplete="list"
            aria-controls="employee-lookup-suggestions"
            aria-expanded={users.length > 0 && !selectedUserId}
            autoComplete="off"
            id="employee-lookup-search"
            onChange={(event) => {
              setSearch(event.target.value)
              setLoading(Boolean(event.target.value.trim()))
              setUsers([])
              setSelectedUserId('')
              setActiveSuggestion(-1)
              setError(null)
              lookupAfterSearch.current = false
            }}
            onKeyDown={handleSearchKeyDown}
            required
            role="combobox"
            value={search}
          />
          {users.length > 0 && !selectedUserId && (
            <ul className="workforce-lookup__suggestions" id="employee-lookup-suggestions" role="listbox">
              {users.map((item, index) => (
                <li key={item.id} role="presentation">
                  <button
                    aria-selected={activeSuggestion === index}
                    className={activeSuggestion === index ? 'workforce-lookup__suggestion--active' : ''}
                    onClick={() => selectUser(item)}
                    onMouseEnter={() => setActiveSuggestion(index)}
                    role="option"
                    type="button"
                  >
                    <strong>{item.username || 'Chưa có mã'}</strong>
                    <span>{item.fullname || 'Chưa có họ tên'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button className="button button--secondary" disabled={loading} type="submit">{loading ? 'Đang tìm...' : 'Tra cứu'}</button>
      </form>
      {error && <p className="workforce-error" role="alert">{error.message}</p>}
      {selectedUserId && <CurrentEmployeeLookup userId={selectedUserId} />}
    </Panel>
  )
}

function EndTenureAction({ employee, reload }) {
  const [endDate, setEndDate] = useState('')
  const [submitting, setSubmitting] = useState(false)
  if (!employee?.id) return '—'

  async function submit() {
    if (!endDate) {
      notifyToast('error', 'Vui lòng chọn ngày kết thúc công tác.')
      return
    }
    if (!window.confirm('Xác nhận kết thúc quá trình công tác của nhân viên này?')) return
    setSubmitting(true)
    try {
      await endEmployeeTenure(employee.id, { endDate })
      notifyToast('success', 'Đã ghi nhận kết thúc công tác.')
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="workforce-end-tenure">
      <label><FieldTitle required>Ngày kết thúc công tác</FieldTitle><input aria-label="Ngày kết thúc công tác" onChange={(event) => setEndDate(event.target.value)} required type="date" value={endDate} /></label>
      <button className="button button--secondary" disabled={submitting} onClick={submit} type="button">{submitting ? 'Đang lưu...' : 'Kết thúc'}</button>
    </div>
  )
}

function CurrentEmployeeLookup({ userId }) {
  const path = `/employees/current/${encodeURIComponent(userId)}`
  const { data, loading, error, reload } = useApi(path)
  return (
    <div className="workforce-lookup-result">
      {loading && <p className="workforce-request-state">Đang tải hồ sơ nhân viên...</p>}
      {error && (error.message === 'Không tìm thấy dữ liệu được yêu cầu.'
        ? <p className="workforce-error" role="alert">Mã nhân viên hoặc tên nhân viên không tồn tại.</p>
        : <div className="workforce-error" role="alert">
          <span>{error.message}</span>
          <button className="button button--secondary" onClick={reload} type="button">Thử lại</button>
        </div>)}
      {data && !error && !data.employee && <p className="workforce-error" role="alert">Mã nhân viên hoặc tên nhân viên không tồn tại.</p>}
      {data && !error && data.employee && (
        <dl className="workforce-details">
          <div><dt>Họ tên</dt><dd>{data.user?.fullname ?? data.user?.username ?? '—'}</dd></div>
          <div><dt>Mã nhân viên</dt><dd>{data.user?.username ?? '—'}</dd></div>
          <div><dt>Email</dt><dd>{data.user?.email ?? '—'}</dd></div>
          <div><dt>Phòng ban</dt><dd>{[data.employee?.department?.code, data.employee?.department?.name].filter(Boolean).join(' — ') || '—'}</dd></div>
          <div><dt>Chức vụ</dt><dd>{data.employee?.position ?? '—'}</dd></div>
        </dl>
      )}
    </div>
  )
}

function DepartmentsPanel({ canManage }) {
  const [page, setPage] = useState(1)
  const [me, setMe] = useState('')
  const [appliedMe, setAppliedMe] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const path = paginatedPath('/departments', page, appliedMe)
  const { data, loading, error, reload } = useApi(path)
  const rows = itemsFrom(data) ?? []

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setSubmitting(true)
    try {
      await createDepartment({
        name: String(values.get('name')).trim(),
        code: String(values.get('code')).trim(),
      })
      form.reset()
      setShowCreate(false)
      notifyToast('success', 'Đã tạo phòng ban.')
      if (page === 1) reload()
      else setPage(1)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  function applyFilter(event) {
    event.preventDefault()
    setPage(1)
    setAppliedMe(me)
  }

  return (
    <Panel
      title="Phòng ban"
      description="Danh sách phòng ban; quản trị viên có thể tạo mới."
      actions={canManage && <button className="button button--primary" onClick={() => setShowCreate((value) => !value)} type="button">{showCreate ? 'Đóng biểu mẫu' : 'Tạo phòng ban'}</button>}
    >
      {showCreate && canManage && (
        <form className="api-form workforce-form" onSubmit={handleCreate}>
          <h2>Tạo phòng ban</h2>
          <label><FieldTitle required>Tên phòng ban</FieldTitle><input maxLength="100" name="name" required /></label>
          <label><FieldTitle required>Mã phòng ban</FieldTitle><input maxLength="30" name="code" required /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo phòng ban'}</button>
            <button className="button button--secondary" onClick={() => setShowCreate(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      <form className="workforce-filters" onSubmit={applyFilter}>
        <label><FieldTitle optional>Phạm vi</FieldTitle>
          <select onChange={(event) => setMe(event.target.value)} value={me}>
            <option value="">Tất cả</option><option value="true">Của tôi</option>
          </select>
        </label>
        <button className="button button--secondary" type="submit">Áp dụng lọc</button>
      </form>
      <RequestState error={error} loading={loading} reload={reload} />
      <InvalidResponse data={data} />
      {data && !error && !loading && itemsFrom(data) && (
        <>
          <DataTable columns={[
            { key: 'code', label: 'Mã phòng ban' },
            { key: 'name', label: 'Tên phòng ban' },
          ]} rowKey={(row, index) => row.id ?? index} rows={rows} />
          <Pagination data={data} loading={loading} page={page} setPage={setPage} />
        </>
      )}
    </Panel>
  )
}

function ExpertiseLookup({ search }) {
  const query = new URLSearchParams({ search, page: '1', limit: String(pageSize * 5) })
  const { data, loading, error, reload } = useApi(`/expertises?${query}`)
  const rows = itemsFrom(data) ?? []
  return (
    <div className="workforce-lookup-result">
      <RequestState error={error} loading={loading} reload={reload} />
      <InvalidResponse data={data} />
      {data && !error && !loading && <DataTable columns={[
        { key: 'code', label: 'Mã chuyên môn' },
        { key: 'name', label: 'Tên chuyên môn' },
        { key: 'description', label: 'Mô tả' },
      ]} rowKey={(row, index) => row.id ?? index} rows={rows} />}
    </div>
  )
}

function AssignedExpertises({ userId, canAssign, onUnassign }) {
  const { data, loading, error, reload } = useApi(`/expertises/assigned/${encodeURIComponent(userId)}`)
  const rows = itemsFrom(data) ?? []
  return (
    <div className="workforce-lookup-result">
      <RequestState error={error} loading={loading} reload={reload} />
      <InvalidResponse data={data} />
      {data && !error && !loading && itemsFrom(data) && (
        <DataTable columns={[
          { key: 'code', label: 'Mã chuyên môn' },
          { key: 'name', label: 'Tên chuyên môn' },
          { key: 'description', label: 'Mô tả' },
          ...(canAssign ? [{
            key: 'actions',
            label: 'Thao tác',
            sortable: false,
            render: (row) => <button className="button button--secondary" onClick={() => onUnassign(userId, row.id, reload)} type="button">Gỡ gán</button>,
          }] : []),
        ]} rowKey={(row, index) => row.id ?? index} rows={rows} />
      )}
    </div>
  )
}

function ExpertisesPanel({ canCreate, canAssign }) {
  const [page, setPage] = useState(1)
  const [me, setMe] = useState('')
  const [appliedMe, setAppliedMe] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [showAssign, setShowAssign] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [expertiseSearch, setExpertiseSearch] = useState('')
  const [expertiseId, setExpertiseId] = useState('')
  const [userSearch, setUserSearch] = useState('')
  const [assignedUserId, setAssignedUserId] = useState('')
  const [userOptions, setUserOptions] = useState([])
  const [expertiseOptions, setExpertiseOptions] = useState([])
  const [matchedUsers, setMatchedUsers] = useState([])
  const [userSearchLoading, setUserSearchLoading] = useState(false)
  const [userSearchError, setUserSearchError] = useState(null)
  const [optionsLoading, setOptionsLoading] = useState(false)
  const [optionsError, setOptionsError] = useState(null)
  const path = paginatedPath('/expertises', page, appliedMe)
  const { data, loading, error, reload } = useApi(path)
  const rows = itemsFrom(data) ?? []

  useEffect(() => {
    if (!showAssign) return undefined
    let active = true
    Promise.all([
      fetchAllPages((currentPage, limit) => getUsers(`?page=${currentPage}&limit=${limit}`), 'người dùng'),
      fetchAllPages((currentPage, limit) => getExpertises({ page: currentPage, limit }), 'chuyên môn'),
    ])
      .then(([users, expertises]) => {
        if (!active) return
        setUserOptions(users)
        setExpertiseOptions(expertises)
        setOptionsError(null)
      })
      .catch((requestError) => {
        if (active) setOptionsError(requestError)
      })
      .finally(() => active && setOptionsLoading(false))
    return () => { active = false }
  }, [showAssign])

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const body = {
      name: String(values.get('name')).trim(),
      code: String(values.get('code')).trim(),
    }
    const description = String(values.get('description')).trim()
    if (description) body.description = description
    setSubmitting(true)
    try {
      await createExpertise(body)
      form.reset()
      setShowCreate(false)
      notifyToast('success', 'Đã tạo chuyên môn.')
      if (page === 1) reload()
      else setPage(1)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAssign(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setSubmitting(true)
    try {
      await assignExpertise({
        userId: Number(values.get('userId')),
        expertiseId: Number(values.get('expertiseId')),
      })
      const assignedId = String(values.get('userId'))
      setAssignedUserId(assignedId)
      const selectedUser = userOptions.find((item) => String(item.id) === assignedId)
      setUserSearch(selectedUser?.username ?? '')
      setMatchedUsers([])
      setShowAssign(false)
      form.reset()
      notifyToast('success', 'Đã gán chuyên môn cho người dùng.')
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleUnassign(userId, expertiseId, reloadAssigned) {
    try {
      await unassignExpertise({ userId: Number(userId), expertiseId: Number(expertiseId) })
      notifyToast('success', 'Đã gỡ chuyên môn khỏi người dùng.')
      reloadAssigned()
    } catch (requestError) {
      notifyRequestError(requestError)
    }
  }

  function lookupExpertise(event) {
    event.preventDefault()
    setExpertiseId(expertiseSearch.trim())
  }

  async function lookupAssigned(event) {
    event.preventDefault()
    if (!userSearch.trim()) return
    setUserSearchLoading(true)
    setUserSearchError(null)
    setMatchedUsers([])
    setAssignedUserId('')
    try {
      const result = await getUsers(`?search=${encodeURIComponent(userSearch.trim())}&page=1&limit=100`)
      const matches = itemsFrom(result) ?? []
      setMatchedUsers(matches)
      if (!matches.length) setUserSearchError(new Error('Không tìm thấy người dùng phù hợp.'))
    } catch (requestError) {
      setUserSearchError(requestError)
    } finally {
      setUserSearchLoading(false)
    }
  }

  function applyFilter(event) {
    event.preventDefault()
    setPage(1)
    setAppliedMe(me)
  }

  return (
    <div className="workforce-stack">
      <Panel
        title="Danh mục chuyên môn"
        description="Danh sách chuyên môn và thông tin chi tiết."
        actions={
          <div className="row-actions">
            {canAssign && <button className="button button--secondary" onClick={() => {
              if (!showAssign) {
                setOptionsLoading(true)
                setOptionsError(null)
              }
              setShowAssign((value) => !value)
            }} type="button">{showAssign ? 'Đóng gán chuyên môn' : 'Gán chuyên môn'}</button>}
            {canCreate && <button className="button button--primary" onClick={() => setShowCreate((value) => !value)} type="button">{showCreate ? 'Đóng biểu mẫu' : 'Tạo chuyên môn'}</button>}
          </div>
        }
      >
        {showCreate && canCreate && (
          <form className="api-form workforce-form" onSubmit={handleCreate}>
            <h2>Tạo chuyên môn</h2>
            <label><FieldTitle required>Tên chuyên môn</FieldTitle><input maxLength="100" name="name" required /></label>
            <label><FieldTitle required>Mã chuyên môn</FieldTitle><input maxLength="30" name="code" required /></label>
            <label className="api-form__wide"><FieldTitle optional>Mô tả</FieldTitle><textarea maxLength="500" name="description" /></label>
            <div className="api-form__actions">
              <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo chuyên môn'}</button>
              <button className="button button--secondary" onClick={() => setShowCreate(false)} type="button">Hủy</button>
            </div>
          </form>
        )}
        {showAssign && canAssign && (
          <form className="api-form workforce-form" onSubmit={handleAssign}>
            <h2>Gán chuyên môn (TECHNICIAN)</h2>
            {optionsError && <p className="api-form__wide workforce-error" role="alert">{optionsError.message}</p>}
            <label><FieldTitle required>Người dùng</FieldTitle>
              <SearchableSelect name="userId" options={userOptions.map((item) => ({ value: String(item.id), label: [item.username, item.fullname].filter(Boolean).join(' — '), searchText: `${item.username ?? ''} ${item.fullname ?? ''}` }))} placeholder={optionsLoading ? 'Đang tải danh sách...' : 'Chọn người dùng'} required />
            </label>
            <label><FieldTitle required>Chuyên môn</FieldTitle>
              <SearchableSelect name="expertiseId" options={expertiseOptions.map((item) => ({ value: String(item.id), label: [item.code, item.name].filter(Boolean).join(' — '), searchText: `${item.code ?? ''} ${item.name ?? ''}` }))} placeholder={optionsLoading ? 'Đang tải danh sách...' : 'Chọn chuyên môn'} required />
            </label>
            <div className="api-form__actions">
              <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang gán...' : 'Gán chuyên môn'}</button>
              <button className="button button--secondary" onClick={() => setShowAssign(false)} type="button">Hủy</button>
            </div>
          </form>
        )}
        <form className="workforce-filters" onSubmit={applyFilter}>
          <label><FieldTitle optional>Phạm vi</FieldTitle>
            <select onChange={(event) => setMe(event.target.value)} value={me}>
              <option value="">Tất cả</option><option value="true">Của tôi</option>
            </select>
          </label>
          <button className="button button--secondary" type="submit">Áp dụng lọc</button>
        </form>
        <RequestState error={error} loading={loading} reload={reload} />
        <InvalidResponse data={data} />
        {data && !error && !loading && itemsFrom(data) && (
          <>
            <DataTable columns={[
              { key: 'code', label: 'Mã chuyên môn' },
              { key: 'name', label: 'Tên chuyên môn' },
              { key: 'description', label: 'Mô tả' },
            ]} rowKey={(row, index) => row.id ?? index} rows={rows} />
            <Pagination data={data} loading={loading} page={page} setPage={setPage} />
          </>
        )}
      </Panel>
      <Panel title="Tìm chuyên môn" description="Tìm theo mã hoặc tên chuyên môn.">
        <form className="workforce-lookup" onSubmit={lookupExpertise}>
          <label><FieldTitle required>Mã hoặc tên chuyên môn</FieldTitle><input list="workforce-expertise-options" onChange={(event) => setExpertiseSearch(event.target.value)} required value={expertiseSearch} />
            <datalist id="workforce-expertise-options">{rows.flatMap((item) => [<option key={`${item.id}-code`} value={item.code} />, <option key={`${item.id}-name`} value={item.name} />])}</datalist>
          </label>
          <button className="button button--secondary" type="submit">Tra cứu</button>
        </form>
        {expertiseId && <ExpertiseLookup search={expertiseId} />}
      </Panel>
      <Panel title="Chuyên môn đã gán" description="Tìm người dùng theo mã hoặc họ tên để xem chuyên môn đã gán.">
        <form className="workforce-lookup" onSubmit={lookupAssigned}>
          <label><FieldTitle required>Mã người dùng hoặc họ tên</FieldTitle><input onChange={(event) => {
            setUserSearch(event.target.value)
            setMatchedUsers([])
            setAssignedUserId('')
          }} required value={userSearch} /></label>
          <button className="button button--secondary" disabled={userSearchLoading} type="submit">{userSearchLoading ? 'Đang tìm...' : 'Tra cứu'}</button>
          {matchedUsers.length > 0 && (
            <label><FieldTitle required>Chọn người dùng</FieldTitle>
              <SearchableSelect onChange={setAssignedUserId} options={matchedUsers.map((item) => ({ value: String(item.id), label: [item.username, item.fullname].filter(Boolean).join(' — '), searchText: `${item.username ?? ''} ${item.fullname ?? ''}` }))} placeholder="Chọn người dùng" value={assignedUserId} />
            </label>
          )}
        </form>
        {userSearchError && <p className="workforce-error" role="alert">{userSearchError.message}</p>}
        {assignedUserId && (
          <AssignedExpertises canAssign={canAssign} onUnassign={handleUnassign} userId={assignedUserId} />
        )}
      </Panel>
    </div>
  )
}

function HistoryResults({ user, page, setPage }) {
  const userId = user?.id
  const params = new URLSearchParams({ userId: String(userId) })
  if (page > 1) params.set('page', String(page))
  const { data, loading, error, reload } = useApi(`/employees/history?${params}`)
  const rows = itemsFrom(data) ?? []

  return (
    <>
      <RequestState error={error} loading={loading} reload={reload} />
      <InvalidResponse data={data} />
      {data && !error && !loading && itemsFrom(data) && (
        <>
          <DataTable columns={[
            { key: 'username', label: 'Mã người dùng', sortValue: () => user?.username ?? '', render: () => user?.username ?? '—' },
            { key: 'fullname', label: 'Họ và tên', sortValue: () => user?.fullname ?? '', render: () => user?.fullname ?? '—' },
            { key: 'department', label: 'Phòng ban', sortValue: (row) => row.department?.code ?? row.department?.name ?? '', render: (row) => [row.department?.code, row.department?.name].filter(Boolean).join(' — ') || '—' },
            { key: 'position', label: 'Chức vụ' },
            { key: 'startDate', label: 'Ngày bắt đầu' },
            { key: 'endDate', label: 'Ngày kết thúc' },
          ]} rowKey={(row, index) => row.id ?? index} rows={rows} />
          <Pagination data={data} loading={loading} page={page} setPage={setPage} />
        </>
      )}
    </>
  )
}

function HistoryPanel() {
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  return (
    <Panel title="Lịch sử công tác" description="Lịch sử công tác của tài khoản hiện tại.">
      {user?.id != null
        ? <HistoryResults page={page} setPage={setPage} user={user} />
        : <p className="workforce-request-state">Không thể xác định tài khoản hiện tại.</p>}
    </Panel>
  )
}

export default function WorkforcePage({ role }) {
  const currentRole = roleId(role)
  const canManageEmployees = currentRole === 'admin'
  const canCreateExpertise = currentRole === 'admin' || currentRole === 'technician'
  const canAssignExpertise = currentRole === 'technician'
  const canViewHistory = currentRole === 'admin' || currentRole === 'manager'
  const availableTabs = canViewHistory ? tabs : tabs.filter((tab) => tab.id !== 'history')
  const [activeTab, setActiveTab] = useState('employees')

  return (
    <section className="resource-page workforce-page">
      <PageHeading />
      <nav aria-label="Quản lý nhân sự" className="workforce-tabs">
        {availableTabs.map((tab) => (
          <button
            aria-current={activeTab === tab.id ? 'page' : undefined}
            className={activeTab === tab.id ? 'workforce-tabs__active' : ''}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </nav>
      {activeTab === 'employees' && <EmployeesPanel canManage={canManageEmployees} />}
      {activeTab === 'departments' && <DepartmentsPanel canManage={canManageEmployees} />}
      {activeTab === 'expertises' && <ExpertisesPanel canAssign={canAssignExpertise} canCreate={canCreateExpertise} />}
      {activeTab === 'history' && canViewHistory && <HistoryPanel />}
    </section>
  )
}
