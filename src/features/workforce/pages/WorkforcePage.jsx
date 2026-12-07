import { useMemo, useState } from 'react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { assignExpertise, createDepartment, createEmployee, createExpertise, endEmployeeTenure, unassignExpertise } from '../../../services/api/workforce.js'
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

function paginatedPath(path, page, me) {
  const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
  if (me) params.set('me', me)
  return `${path}?${params}`
}

function PageHeading({ role }) {
  return (
    <div className="page-heading workforce-heading">
      <div>
        <p className="eyebrow">{role?.label ?? 'Quản trị CMMS'}</p>
        <h1>Nhân sự &amp; tổ chức</h1>
        <p className="page-description">Quản lý hồ sơ nhân viên, phòng ban và chuyên môn theo API workforce.</p>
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
  return <p className="workforce-error" role="alert">Phản hồi API không có danh sách items như schema đã mô tả.</p>
}

function DataTable({ columns, rows, rowKey }) {
  return (
    <div className="workforce-table-wrap">
      <table className="workforce-table">
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((row, index) => (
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
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState({ me: '', department: '' })
  const [appliedFilters, setAppliedFilters] = useState(filters)
  const [showCreate, setShowCreate] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [lookupValue, setLookupValue] = useState(String(user?.id ?? ''))
  const [lookupId, setLookupId] = useState('')
  const params = useMemo(() => {
    const query = new URLSearchParams({ page: String(page), limit: String(pageSize) })
    if (appliedFilters.me) query.set('me', appliedFilters.me)
    if (appliedFilters.department) query.set('department', appliedFilters.department)
    return query.toString()
  }, [appliedFilters, page])
  const { data, loading, error, reload } = useApi(`/employees?${params}`)
  const rows = itemsFrom(data) ?? []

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
    setAppliedFilters({ ...filters })
  }

  function lookupEmployee(event) {
    event.preventDefault()
    setLookupId(lookupValue.trim())
  }

  const columns = [
    { key: 'name', label: 'Nhân viên', render: (row) => row.user?.fullname ?? row.user?.username ?? '—' },
    { key: 'username', label: 'Tài khoản', render: (row) => row.user?.username ?? '—' },
    { key: 'department', label: 'Phòng ban', render: (row) => row.employee?.department?.name ?? '—' },
    { key: 'position', label: 'Chức vụ', render: (row) => row.employee?.position ?? '—' },
    { key: 'userId', label: 'User ID', render: (row) => row.user?.id ?? row.employee?.userId ?? '—' },
    ...(canManage ? [{
      key: 'endDate',
      label: 'Kết thúc công tác',
      render: (row) => <EndTenureAction employee={row.employee} reload={reload} />,
    }] : []),
  ]

  return (
    <div className="workforce-stack">
      <Panel
        title="Danh sách nhân viên"
        description="GET /employees — có phân trang và bộ lọc theo me, department."
        actions={canManage && <button className="button button--primary" onClick={() => setShowCreate((value) => !value)} type="button">{showCreate ? 'Đóng biểu mẫu' : 'Tạo hồ sơ'}</button>}
      >
        {showCreate && canManage && (
          <form className="api-form workforce-form" onSubmit={handleCreate}>
            <h2>Tạo hồ sơ nhân viên</h2>
            <label><FieldTitle required>User ID</FieldTitle><input min="1" name="userId" required type="number" /></label>
            <label><FieldTitle required>Department ID</FieldTitle><input min="1" name="departmentId" required type="number" /></label>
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
          <label><FieldTitle optional>Phòng ban</FieldTitle><input onChange={(event) => setFilters((value) => ({ ...value, department: event.target.value }))} value={filters.department} /></label>
          <label><FieldTitle optional>Phạm vi</FieldTitle>
            <select onChange={(event) => setFilters((value) => ({ ...value, me: event.target.value }))} value={filters.me}>
              <option value="">Mặc định API</option><option value="true">Của tôi (me=true)</option><option value="false">Toàn bộ (me=false)</option>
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
      <Panel title="Tra cứu hồ sơ theo user ID" description="GET /employees/current/:userId — yêu cầu đăng nhập.">
        <form className="workforce-lookup" onSubmit={lookupEmployee}>
          <label><FieldTitle required>User ID</FieldTitle><input min="1" onChange={(event) => setLookupValue(event.target.value)} required type="number" value={lookupValue} /></label>
          <button className="button button--secondary" type="submit">Tra cứu</button>
        </form>
        {lookupId && <CurrentEmployeeLookup userId={lookupId} />}
      </Panel>
    </div>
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
      <RequestState error={error} loading={loading} reload={reload} />
      {data && !error && (
        <dl className="workforce-details">
          <div><dt>Họ tên</dt><dd>{data.user?.fullname ?? data.user?.username ?? '—'}</dd></div>
          <div><dt>User ID</dt><dd>{data.user?.id ?? data.employee?.userId ?? userId}</dd></div>
          <div><dt>Email</dt><dd>{data.user?.email ?? '—'}</dd></div>
          <div><dt>Phòng ban</dt><dd>{data.employee?.department?.name ?? '—'}</dd></div>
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
      description="GET /departments và POST /departments (ADMIN)."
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
            <option value="">Mặc định API</option><option value="true">Của tôi (me=true)</option>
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
            { key: 'id', label: 'ID' },
          ]} rowKey={(row, index) => row.id ?? index} rows={rows} />
          <Pagination data={data} loading={loading} page={page} setPage={setPage} />
        </>
      )}
    </Panel>
  )
}

function ExpertiseLookup({ expertiseId }) {
  const { data, loading, error, reload } = useApi(`/expertises/${encodeURIComponent(expertiseId)}`)
  return (
    <div className="workforce-lookup-result">
      <RequestState error={error} loading={loading} reload={reload} />
      {data && !error && <ExpertiseDetails expertise={data} />}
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
            render: (row) => <button className="button button--secondary" onClick={() => onUnassign(userId, row.id, reload)} type="button">Gỡ gán</button>,
          }] : []),
        ]} rowKey={(row, index) => row.id ?? index} rows={rows} />
      )}
    </div>
  )
}

function ExpertiseDetails({ expertise }) {
  return (
    <dl className="workforce-details">
      <div><dt>ID</dt><dd>{expertise.id ?? '—'}</dd></div>
      <div><dt>Mã chuyên môn</dt><dd>{expertise.code ?? '—'}</dd></div>
      <div><dt>Tên chuyên môn</dt><dd>{expertise.name ?? '—'}</dd></div>
      <div><dt>Mô tả</dt><dd>{expertise.description ?? '—'}</dd></div>
    </dl>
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
  const path = paginatedPath('/expertises', page, appliedMe)
  const { data, loading, error, reload } = useApi(path)
  const rows = itemsFrom(data) ?? []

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
      setUserSearch(assignedId)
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

  function lookupAssigned(event) {
    event.preventDefault()
    setAssignedUserId(userSearch.trim())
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
        description="GET /expertises và GET /expertises/:id."
        actions={
          <div className="row-actions">
            {canAssign && <button className="button button--secondary" onClick={() => setShowAssign((value) => !value)} type="button">{showAssign ? 'Đóng gán chuyên môn' : 'Gán chuyên môn'}</button>}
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
            <label><FieldTitle required>User ID</FieldTitle><input min="1" name="userId" required type="number" /></label>
            <label><FieldTitle required>Expertise ID</FieldTitle><input min="1" name="expertiseId" required type="number" /></label>
            <div className="api-form__actions">
              <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang gán...' : 'Gán chuyên môn'}</button>
              <button className="button button--secondary" onClick={() => setShowAssign(false)} type="button">Hủy</button>
            </div>
          </form>
        )}
        <form className="workforce-filters" onSubmit={applyFilter}>
          <label><FieldTitle optional>Phạm vi</FieldTitle>
            <select onChange={(event) => setMe(event.target.value)} value={me}>
              <option value="">Mặc định API</option><option value="true">Của tôi (me=true)</option>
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
              { key: 'id', label: 'ID' },
            ]} rowKey={(row, index) => row.id ?? index} rows={rows} />
            <Pagination data={data} loading={loading} page={page} setPage={setPage} />
          </>
        )}
      </Panel>
      <Panel title="Tra cứu theo ID" description="GET /expertises/:id.">
        <form className="workforce-lookup" onSubmit={lookupExpertise}>
          <label><FieldTitle required>Expertise ID</FieldTitle><input min="1" onChange={(event) => setExpertiseSearch(event.target.value)} required type="number" value={expertiseSearch} /></label>
          <button className="button button--secondary" type="submit">Tra cứu</button>
        </form>
        {expertiseId && <ExpertiseLookup expertiseId={expertiseId} />}
      </Panel>
      <Panel title="Chuyên môn đã gán" description="GET /expertises/assigned/:userId — API schema lưu ý controller có thể không đọc userId từ path.">
        <form className="workforce-lookup" onSubmit={lookupAssigned}>
          <label><FieldTitle required>User ID</FieldTitle><input min="1" onChange={(event) => setUserSearch(event.target.value)} required type="number" value={userSearch} /></label>
          <button className="button button--secondary" type="submit">Tra cứu</button>
        </form>
        {assignedUserId && (
          <AssignedExpertises canAssign={canAssign} onUnassign={handleUnassign} userId={assignedUserId} />
        )}
      </Panel>
    </div>
  )
}

function HistoryPanel() {
  const [page, setPage] = useState(1)
  const [me, setMe] = useState('')
  const [appliedMe, setAppliedMe] = useState('')
  const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
  if (appliedMe) params.set('me', appliedMe)
  const { data, loading, error, reload } = useApi(`/employees/history?${params}`)
  const rows = itemsFrom(data) ?? []

  function applyFilter(event) {
    event.preventDefault()
    setPage(1)
    setAppliedMe(me)
  }

  return (
    <Panel title="Lịch sử công tác" description="GET /employees/history — chỉ ADMIN và MANAGER theo permission schema.">
      <form className="workforce-filters" onSubmit={applyFilter}>
        <label><FieldTitle optional>Phạm vi</FieldTitle>
          <select onChange={(event) => setMe(event.target.value)} value={me}>
            <option value="">Mặc định API</option><option value="true">Của tôi (me=true)</option>
          </select>
        </label>
        <button className="button button--secondary" type="submit">Áp dụng lọc</button>
      </form>
      <RequestState error={error} loading={loading} reload={reload} />
      <InvalidResponse data={data} />
      {data && !error && !loading && itemsFrom(data) && (
        <>
          <DataTable columns={[
            { key: 'userId', label: 'User ID' },
            { key: 'department', label: 'Phòng ban', render: (row) => row.department?.name ?? '—' },
            { key: 'position', label: 'Chức vụ' },
            { key: 'startDate', label: 'Ngày bắt đầu' },
            { key: 'endDate', label: 'Ngày kết thúc' },
          ]} rowKey={(row, index) => row.id ?? index} rows={rows} />
          <Pagination data={data} loading={loading} page={page} setPage={setPage} />
        </>
      )}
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
      <PageHeading role={role} />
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
