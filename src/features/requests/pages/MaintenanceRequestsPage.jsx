import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { getEmployeeById } from '../../../services/api/employees.js'
import {
  confirmMaintenanceRequest,
  createMaintenanceRequest,
  deleteMaintenanceRequest,
  resolveMaintenanceRequest,
  updateMaintenanceRequest,
} from '../../../services/api/requests.js'
import { getEquipmentById } from '../../../services/api/equipment.js'

const EMPTY_TICKETS = []
const priorityLabels = { low: 'Thấp', medium: 'Trung bình', high: 'Cao' }

function formatRequestDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function getEmployeeIdFromToken() {
  try {
    const token = localStorage.getItem('accessToken')
    const encodedPayload = token?.split('.')[1]
    if (!encodedPayload) return null
    const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')))
    const employeeId = Number(payload.employeeId)
    return Number.isInteger(employeeId) && employeeId > 0 ? employeeId : null
  } catch {
    return null
  }
}

function getLocalizedPriority(value) {
  return priorityLabels[value] ?? value ?? '—'
}

export default function MaintenanceRequestsPage({ role }) {
  const [filters, setFilters] = useState({ priority: '', from: '', to: '' })
  const [appliedFilters, setAppliedFilters] = useState({ priority: '', from: '', to: '' })
  const [page, setPage] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const [editingTicket, setEditingTicket] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [pendingTicketId, setPendingTicketId] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [employeeById, setEmployeeById] = useState({})
  const [deviceById, setDeviceById] = useState({})
  const [referenceError, setReferenceError] = useState(null)
  const employeeId = useMemo(() => getEmployeeIdFromToken(), [])
  const canCreate = role.id === 'equipment-user'
  const canConfirm = role.id === 'admin' || role.id === 'manager'
  const query = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' })
    Object.entries(appliedFilters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    return `/tickets?${params}`
  }, [appliedFilters, page])
  const { data, loading, error, reload } = useApi(query)
  const rows = data?.items ?? EMPTY_TICKETS
  const creatorIds = useMemo(
    () => [...new Set(rows.map((ticket) => Number(ticket.creatorId)).filter((id) => Number.isInteger(id) && id > 0))],
    [rows],
  )
  const deviceIds = useMemo(
    () => [...new Set(rows.map((ticket) => Number(ticket.deviceId)).filter((id) => Number.isInteger(id) && id > 0))],
    [rows],
  )

  useEffect(() => {
    if (!creatorIds.length && !deviceIds.length) return undefined
    let active = true
    Promise.all([
      Promise.allSettled(creatorIds.map((id) => getEmployeeById(id))),
      Promise.allSettled(deviceIds.map((id) => getEquipmentById(id))),
    ]).then(([employeeResults, deviceResults]) => {
      if (!active) return
      const employees = {}
      const devices = {}
      let failed = false

      employeeResults.forEach((result, index) => {
        const employee = result.status === 'fulfilled' ? result.value : null
        if (employee?.user?.id) employees[creatorIds[index]] = employee
        else failed = true
      })
      deviceResults.forEach((result, index) => {
        const device = result.status === 'fulfilled' ? result.value : null
        if (device?.id && device?.code) devices[deviceIds[index]] = device
        else failed = true
      })

      setEmployeeById(employees)
      setDeviceById(devices)
      setReferenceError(failed ? 'Một số thông tin người gửi hoặc thiết bị chưa tải được.' : null)
    })

    return () => { active = false }
  }, [creatorIds, deviceIds])

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setSubmitting(true)
    setFeedback(null)
    try {
      await createMaintenanceRequest({
        deviceId: Number(formData.get('deviceId')),
        priority: formData.get('priority'),
        description: String(formData.get('description')).trim(),
        imgUrl: String(formData.get('imgUrl')).trim(),
      })
      form.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã gửi yêu cầu sửa chữa.' })
      setPage(1)
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleUpdate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    setFeedback(null)
    try {
      await updateMaintenanceRequest(editingTicket.id, {
        priority: formData.get('priority'),
        description: String(formData.get('description')).trim(),
        imgUrl: String(formData.get('imgUrl')).trim(),
      })
      setEditingTicket(null)
      setFeedback({ type: 'success', text: 'Đã cập nhật yêu cầu sửa chữa.' })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleTicketAction(ticket, action) {
    if (pendingTicketId !== null) return
    if (action === 'delete' && !window.confirm('Bạn có chắc chắn muốn xóa yêu cầu sửa chữa này không?')) return
    setPendingTicketId(Number(ticket.id))
    setFeedback(null)
    try {
      if (action === 'confirm') await confirmMaintenanceRequest(ticket.id)
      else if (action === 'resolve') await resolveMaintenanceRequest(ticket.id)
      else await deleteMaintenanceRequest(ticket.id)
      const actionLabels = {
        confirm: 'Đã xác nhận yêu cầu sửa chữa.',
        resolve: 'Đã đánh dấu yêu cầu đã giải quyết.',
        delete: 'Đã xóa yêu cầu sửa chữa.',
      }
      setFeedback({ type: 'success', text: actionLabels[action] })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setPendingTicketId(null)
    }
  }

  function applyFilters(event) {
    event.preventDefault()
    setPage(1)
    setReferenceError(null)
    setAppliedFilters({ ...filters })
  }

  function clearFilters() {
    const empty = { priority: '', from: '', to: '' }
    setFilters(empty)
    setAppliedFilters(empty)
    setPage(1)
    setReferenceError(null)
  }

  const columns = [
    {
      key: 'creatorId',
      label: 'Người gửi',
      sortable: true,
      sortValue: (ticket) => employeeById[ticket.creatorId]?.user?.username ?? '',
      render: (ticket) => {
        const user = employeeById[ticket.creatorId]?.user
        return user
          ? <Link className="device-code-link" to={`/${role.id}/users/${user.id}`}>{user.username}</Link>
          : <span>{referenceError ? 'Không tải được người gửi' : 'Đang tải...'}</span>
      },
    },
    {
      key: 'deviceId',
      label: 'Mã thiết bị',
      sortable: true,
      sortValue: (ticket) => deviceById[ticket.deviceId]?.code ?? '',
      render: (ticket) => {
        const device = deviceById[ticket.deviceId]
        return (
          <Link className="device-code-link" to={`/${role.id}/equipment/${ticket.deviceId}`}>
            {device?.code ?? (referenceError ? 'Xem thiết bị' : 'Đang tải...')}
          </Link>
        )
      },
    },
    {
      key: 'priority',
      label: 'Mức ưu tiên',
      sortable: true,
      sortValue: (ticket) => ticket.priority,
      render: (ticket) => getLocalizedPriority(ticket.priority),
    },
    { key: 'description', label: 'Mô tả', render: (ticket) => ticket.description || '—' },
    {
      key: 'imgUrl',
      label: 'Hình ảnh',
      render: (ticket) => ticket.imgUrl
        ? <a href={ticket.imgUrl} rel="noreferrer" target="_blank">Xem ảnh</a>
        : '—',
    },
    {
      key: 'createdAt',
      label: 'Ngày tạo',
      sortable: true,
      sortValue: (ticket) => new Date(ticket.createdAt).getTime(),
      render: (ticket) => formatRequestDate(ticket.createdAt),
    },
    {
      key: 'isConfirmed',
      label: 'Xác nhận',
      sortable: true,
      sortValue: (ticket) => Number(ticket.isConfirmed),
      render: (ticket) => (
        <span className={`status-label ${ticket.isConfirmed ? 'status-label--green' : 'status-label--amber'}`}>
          {ticket.isConfirmed ? 'Đã xác nhận' : 'Chờ xác nhận'}
        </span>
      ),
    },
    {
      key: 'isResolved',
      label: 'Giải quyết',
      sortable: true,
      sortValue: (ticket) => Number(ticket.isResolved),
      render: (ticket) => (
        <span className={`status-label ${ticket.isResolved ? 'status-label--green' : ''}`}>
          {ticket.isResolved ? 'Đã giải quyết' : 'Chưa giải quyết'}
        </span>
      ),
    },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{role.label}</p>
          <h1>{canCreate ? 'Yêu cầu của tôi' : 'Yêu cầu sửa chữa'}</h1>
          <p className="page-description">Theo dõi tình trạng thiết bị và gửi yêu cầu bảo trì để được hỗ trợ kịp thời.</p>
        </div>
        {canCreate && (
          <button className="button button--primary" onClick={() => { setEditingTicket(null); setShowForm((visible) => !visible) }} type="button">
            <Plus size={16} /> Tạo yêu cầu
          </button>
        )}
      </div>

      {showForm && canCreate && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Gửi yêu cầu sửa chữa</h2>
          <label>ID thiết bị<input min="1" name="deviceId" required type="number" /></label>
          <label>Mức độ ưu tiên
            <select defaultValue="medium" name="priority">
              <option value="low">Thấp</option>
              <option value="medium">Trung bình</option>
              <option value="high">Cao</option>
            </select>
          </label>
          <label className="api-form__wide">Mô tả tình trạng<textarea name="description" placeholder="Mô tả lỗi hoặc nhu cầu bảo trì" /></label>
          <label className="api-form__wide">Liên kết hình ảnh<input name="imgUrl" type="url" /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang gửi...' : 'Gửi yêu cầu'}</button>
            <button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button>
          </div>
        </form>
      )}

      {editingTicket && (
        <form className="api-form" onSubmit={handleUpdate}>
          <h2>Cập nhật yêu cầu sửa chữa</h2>
          <label>Mức độ ưu tiên
            <select defaultValue={editingTicket.priority} name="priority">
              <option value="low">Thấp</option>
              <option value="medium">Trung bình</option>
              <option value="high">Cao</option>
            </select>
          </label>
          <label>Mã thiết bị<input disabled readOnly value={deviceById[editingTicket.deviceId]?.code ?? 'Đang tải thông tin thiết bị...'} /></label>
          <label className="api-form__wide">Mô tả tình trạng<textarea defaultValue={editingTicket.description ?? ''} name="description" /></label>
          <label className="api-form__wide">Liên kết hình ảnh<input defaultValue={editingTicket.imgUrl ?? ''} name="imgUrl" type="url" /></label>
          <p className="page-description api-form__wide">Người gửi và thiết bị không được cập nhật bởi API này. Chỉ yêu cầu chưa xác nhận mới sửa được.</p>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
            <button className="button button--secondary" disabled={submitting} onClick={() => setEditingTicket(null)} type="button">Hủy</button>
          </div>
        </form>
      )}

      <form className="filter-grid requests-filter-grid" onSubmit={applyFilters}>
        <label>Mức độ ưu tiên
          <select onChange={(event) => setFilters((current) => ({ ...current, priority: event.target.value }))} value={filters.priority}>
            <option value="">Tất cả mức độ</option>
            <option value="low">Thấp</option>
            <option value="medium">Trung bình</option>
            <option value="high">Cao</option>
          </select>
        </label>
        <label>Tạo từ ngày<input onChange={(event) => setFilters((current) => ({ ...current, from: event.target.value }))} type="date" value={filters.from} /></label>
        <label>Đến ngày<input onChange={(event) => setFilters((current) => ({ ...current, to: event.target.value }))} type="date" value={filters.to} /></label>
        <div className="filter-grid__actions">
          <button className="button button--primary" type="submit">Lọc yêu cầu</button>
          <button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button>
        </div>
      </form>

      {feedback && <div className={`api-feedback api-feedback--${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.text}</div>}
      {referenceError && (
        <div className="api-feedback api-feedback--error" role="alert">
          {referenceError} <button className="button button--secondary" onClick={reload} type="button">Tải lại</button>
        </div>
      )}
      <ApiTable
        actions={canConfirm || canCreate ? (ticket) => {
          const canEdit = canCreate && Number(ticket.creatorId) === employeeId && !ticket.isConfirmed
          const canDelete = canEdit
          return (
            <div className="row-actions">
              {canEdit && <button className="button button--secondary" disabled={pendingTicketId !== null} onClick={() => { setShowForm(false); setEditingTicket(ticket) }} type="button">Sửa</button>}
              {canDelete && <button className="button button--secondary" disabled={pendingTicketId !== null} onClick={() => handleTicketAction(ticket, 'delete')} type="button">Xóa</button>}
              {canConfirm && !ticket.isConfirmed && (
                <button className="button button--secondary" disabled={pendingTicketId !== null} onClick={() => handleTicketAction(ticket, 'confirm')} type="button">
                  {pendingTicketId === Number(ticket.id) ? 'Đang xử lý...' : 'Xác nhận'}
                </button>
              )}
              {canConfirm && ticket.isConfirmed && !ticket.isResolved && (
                <button className="button button--secondary" disabled={pendingTicketId !== null} onClick={() => handleTicketAction(ticket, 'resolve')} type="button">
                  {pendingTicketId === Number(ticket.id) ? 'Đang xử lý...' : 'Đánh dấu đã giải quyết'}
                </button>
              )}
            </div>
          )
        } : null}
        columns={columns}
        error={error}
        loading={loading}
        onRetry={reload}
        rows={rows}
      />
      {data && !error && (
        <div className="pagination-bar">
          <span>Hiển thị {rows.length ? (page - 1) * data.limit + 1 : 0}–{(page - 1) * data.limit + rows.length} / {data.total} yêu cầu</span>
          <div className="pagination-bar__actions">
            <button className="button button--secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)} type="button">Trước</button>
            <span>Trang {data.page} / {Math.max(1, Math.ceil(data.total / data.limit))}</span>
            <button className="button button--secondary" disabled={page >= Math.ceil(data.total / data.limit) || loading} onClick={() => setPage((current) => current + 1)} type="button">Sau</button>
          </div>
        </div>
      )}
    </section>
  )
}
