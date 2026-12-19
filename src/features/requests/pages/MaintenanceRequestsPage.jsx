import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, Check, CheckCircle2, Eye, Plus, Trash2, X } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import ClearableFilter from '../../../components/forms/ClearableFilter.jsx'
import FilterPanel, { FilterPanelToggle } from '../../../components/forms/FilterPanel.jsx'
import useFilterPanel from '../../../components/forms/useFilterPanel.js'
import ImageThumbnail from '../../../components/common/ImageThumbnail.jsx'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import { getEmployeeById } from '../../../services/api/employees.js'
import {
  confirmMaintenanceRequest,
  createMaintenanceRequest,
  deleteMaintenanceRequest,
  getMaintenanceRequestById,
  getMaintenanceRequests,
  resolveMaintenanceRequest,
  updateMaintenanceRequest,
} from '../../../services/api/requests.js'
import { getDeviceEmployeeAssignments, getEquipmentById } from '../../../services/api/equipment.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { formatDate } from '../../../utils/formatters.js'

const EMPTY_TICKETS = []
const REQUEST_PAGE_SIZE = 20
const priorityLabels = { low: 'Thấp', medium: 'Trung bình', high: 'Cao' }
const priorityOrder = { low: 1, medium: 2, high: 3 }

function formatFilterDate(digits) {
  return digits.length === 8 ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}` : digits
}

function filterDateToIso(value) {
  const digits = value.replace(/\D/g, '')
  return `${digits.slice(4)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`
}

function filterDateFromIso(value) {
  const [year, month, day] = value.split('-')
  return year && month && day ? `${day}${month}${year}` : ''
}

function filterDateKey(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function getFilterDateBounds() {
  const today = new Date()
  return {
    max: filterDateKey(today.getFullYear(), today.getMonth() + 1, today.getDate()),
  }
}

function getFilterDateError(value) {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  if (!digits) return ''
  if (digits.length !== 8) return 'Nhập đủ 8 chữ số ngày theo định dạng DDMMYYYY.'

  const day = Number(digits.slice(0, 2))
  const month = Number(digits.slice(2, 4))
  const year = Number(digits.slice(4))
  const date = new Date(0)
  date.setHours(0, 0, 0, 0)
  date.setFullYear(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return 'Ngày không hợp lệ.'
  }

  if (filterDateToIso(digits) > getFilterDateBounds().max) return 'Ngày không được ở tương lai.'
  return ''
}

function getFilterDateRangeErrors(filters) {
  const fromError = getFilterDateError(filters.from)
  const toError = getFilterDateError(filters.to)
  if (fromError || toError) return { from: fromError, to: toError }
  if (filters.from && filters.to && filterDateToIso(filters.from) > filterDateToIso(filters.to)) {
    return { from: 'Từ ngày phải nhỏ hơn hoặc bằng Đến ngày.', to: '' }
  }
  return { from: '', to: '' }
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

async function fetchTicketPartition(query, isConfirmed, isResolved, targetCount) {
  const items = []
  let total = 0
  let page = 1
  const limit = Math.min(100, targetCount)

  do {
    const params = new URLSearchParams({
      ...query,
      isConfirmed: String(isConfirmed),
      isResolved: String(isResolved),
      page: String(page),
      limit: String(limit),
    })
    const result = await getMaintenanceRequests(`?${params}`)
    if (!Array.isArray(result?.items) || !Number.isFinite(Number(result.total))) {
      throw new Error('Dữ liệu yêu cầu sửa chữa trả về không đúng định dạng.')
    }
    items.push(...result.items)
    total = Number(result.total)
    if (items.length >= Math.min(total, targetCount)) break
    if (!result.items.length) throw new Error('Không thể tải đủ danh sách yêu cầu sửa chữa.')
    page += 1
  } while (items.length < Math.min(total, targetCount))

  return { items, total }
}

function compareTickets(left, right) {
  return Number(left.isConfirmed) - Number(right.isConfirmed)
    || Number(left.isResolved) - Number(right.isResolved)
    || (priorityOrder[right.priority] ?? 0) - (priorityOrder[left.priority] ?? 0)
    || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
}

async function getAllAssignedDevices() {
  const assignments = []
  let page = 1
  let total = 0
  do {
    const result = await getDeviceEmployeeAssignments(`?page=${page}&limit=100`)
    if (!Array.isArray(result?.items) || !Number.isFinite(Number(result.total))) {
      throw new Error('Dữ liệu thiết bị được phân công trả về không đúng định dạng.')
    }
    assignments.push(...result.items)
    total = Number(result.total)
    if (assignments.length >= total) break
    if (!result.items.length) throw new Error('Không thể tải đủ danh sách thiết bị được phân công.')
    page += 1
  } while (assignments.length < total)

  const uniqueDevices = new Map()
  assignments
    .filter((assignment) => !assignment.isReturned && assignment.device?.id && assignment.device?.code)
    .forEach((assignment) => uniqueDevices.set(Number(assignment.device.id), assignment.device))
  return [...uniqueDevices.values()]
    .sort((left, right) => left.code.localeCompare(right.code, 'vi', { numeric: true }))
}

export default function MaintenanceRequestsPage({ role }) {
  const filterPanel = useFilterPanel()
  const location = useLocation()
  const navigate = useNavigate()
  const requestedTicketId = Number(location.state?.openTicketId)
  const initialOpenTicketId = Number.isSafeInteger(requestedTicketId) && requestedTicketId > 0
    ? requestedTicketId
    : null
  const [filters, setFilters] = useState({ priority: '', from: '', to: '' })
  const [dateEditing, setDateEditing] = useState({ from: false, to: false })
  const dateInputRefs = useRef({ from: null, to: null })
  const datePickerRefs = useRef({ from: null, to: null })
  const [appliedFilters, setAppliedFilters] = useState({ priority: '', from: '', to: '' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [showForm, setShowForm] = useState(false)
  const [assignedDevices, setAssignedDevices] = useState([])
  const [assignedDevicesLoading, setAssignedDevicesLoading] = useState(false)
  const [assignedDevicesError, setAssignedDevicesError] = useState(null)
  const [assignedDevicesReloadKey, setAssignedDevicesReloadKey] = useState(0)
  const [editingTicket, setEditingTicket] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [pendingTicketId, setPendingTicketId] = useState(null)
  const [detailsId, setDetailsId] = useState(initialOpenTicketId)
  const [detailsData, setDetailsData] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(initialOpenTicketId !== null)
  const [detailsError, setDetailsError] = useState(null)
  const [detailsReloadKey, setDetailsReloadKey] = useState(0)
  const [employeeById, setEmployeeById] = useState({})
  const [deviceById, setDeviceById] = useState({})
  const [referenceError, setReferenceError] = useState(null)
  const employeeId = useMemo(() => getEmployeeIdFromToken(), [])
  const canCreate = role.id === 'equipment-user'
  const canConfirm = role.id === 'admin' || role.id === 'manager'
  const filterDateBounds = getFilterDateBounds()
  const query = useMemo(() => ({
    ...(canConfirm ? { me: 'false' } : {}),
    ...Object.fromEntries(Object.entries(appliedFilters).filter(([, value]) => value)),
  }), [appliedFilters, canConfirm])
  const rows = data?.items ?? EMPTY_TICKETS
  function reload() {
    setLoading(true)
    setError(null)
    setReloadKey((key) => key + 1)
  }

  useEffect(() => {
    if (initialOpenTicketId === null) return
    navigate(location.pathname, { replace: true, state: null })
  }, [initialOpenTicketId, location.pathname, navigate])

  useEffect(() => {
    let active = true
    const confirmationStates = canConfirm ? [false, true] : [false]
    const resolutionStates = canConfirm ? [false, true] : [false]
    const targetCount = page * REQUEST_PAGE_SIZE
    Promise.all(confirmationStates.flatMap((isConfirmed) => (
      resolutionStates.map((isResolved) => fetchTicketPartition(query, isConfirmed, isResolved, targetCount))
    )))
      .then((partitions) => {
        if (!active) return
        const tickets = partitions.flatMap((partition) => partition.items).sort(compareTickets)
        const total = partitions.reduce((count, partition) => count + partition.total, 0)
        const start = (page - 1) * REQUEST_PAGE_SIZE
        setData({
          items: tickets.slice(start, start + REQUEST_PAGE_SIZE),
          total,
          page,
          limit: REQUEST_PAGE_SIZE,
        })
      })
      .catch((requestError) => {
        if (active) setError(requestError)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [canConfirm, page, query, reloadKey])
  const creatorIds = useMemo(
    () => [...new Set(rows.map((ticket) => Number(ticket.creatorId)).filter((id) => Number.isInteger(id) && id > 0))],
    [rows],
  )
  const deviceIds = useMemo(
    () => [...new Set(rows.map((ticket) => Number(ticket.deviceId)).filter((id) => Number.isInteger(id) && id > 0))],
    [rows],
  )

  useEffect(() => {
    if (detailsId === null) return undefined
    let active = true
    getMaintenanceRequestById(detailsId)
      .then((result) => active && setDetailsData(result))
      .catch((requestError) => active && setDetailsError(requestError))
      .finally(() => active && setDetailsLoading(false))
    return () => { active = false }
  }, [detailsId, detailsReloadKey])

  useEffect(() => {
    if (!showForm || !canCreate) return undefined
    let active = true
    getAllAssignedDevices()
      .then((devices) => {
        if (!active) return
        setAssignedDevices(devices)
        setAssignedDevicesError(null)
      })
      .catch((requestError) => {
        if (active) setAssignedDevicesError(requestError)
      })
      .finally(() => active && setAssignedDevicesLoading(false))
    return () => { active = false }
  }, [assignedDevicesReloadKey, canCreate, showForm])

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
      if (failed) notifyToast('error', 'Một số thông tin người gửi hoặc thiết bị chưa tải được.')
    })

    return () => { active = false }
  }, [creatorIds, deviceIds])

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const deviceCode = String(formData.get('deviceCode') ?? '').trim()
    const selectedDevice = assignedDevices.find(
      (device) => device.code.toLocaleLowerCase('vi') === deviceCode.toLocaleLowerCase('vi'),
    )
    if (!selectedDevice) {
      notifyToast('error', 'Hãy chọn mã thiết bị trong danh sách thiết bị đang được phân công.')
      return
    }
    setSubmitting(true)
    try {
      await createMaintenanceRequest({
        deviceId: Number(selectedDevice.id),
        priority: formData.get('priority'),
        description: String(formData.get('description')).trim(),
        imgUrl: String(formData.get('imgUrl')).trim(),
      })
      form.reset()
      setShowForm(false)
      setAssignedDevices([])
      notifyToast('success', 'Đã gửi yêu cầu sửa chữa.')
      window.dispatchEvent(new Event('cmms:requests-updated'))
      setPage(1)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  function toggleCreateForm() {
    setEditingTicket(null)
    if (showForm) {
      setShowForm(false)
      return
    }
    setAssignedDevicesLoading(true)
    setAssignedDevicesError(null)
    setShowForm(true)
  }

  function retryAssignedDevices() {
    setAssignedDevicesLoading(true)
    setAssignedDevicesError(null)
    setAssignedDevicesReloadKey((current) => current + 1)
  }

  async function handleUpdate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    try {
      await updateMaintenanceRequest(editingTicket.id, {
        priority: formData.get('priority'),
        description: String(formData.get('description')).trim(),
        imgUrl: String(formData.get('imgUrl')).trim(),
      })
      setEditingTicket(null)
      notifyToast('success', 'Đã cập nhật yêu cầu sửa chữa.')
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleTicketAction(ticket, action) {
    if (pendingTicketId !== null) return
    if (action === 'delete' && !window.confirm('Bạn có chắc chắn muốn xóa yêu cầu sửa chữa này không?')) return
    setPendingTicketId(Number(ticket.id))
    try {
      if (action === 'confirm') {
        const latestTicket = await getMaintenanceRequestById(ticket.id)
        if (!latestTicket?.updatedAt) throw new Error('Không lấy được thời điểm cập nhật mới nhất của yêu cầu sửa chữa.')
        await confirmMaintenanceRequest(ticket.id, latestTicket.updatedAt)
      }
      else if (action === 'resolve') await resolveMaintenanceRequest(ticket.id)
      else await deleteMaintenanceRequest(ticket.id)
      const actionLabels = {
        confirm: 'Đã xác nhận yêu cầu sửa chữa.',
        resolve: 'Đã đánh dấu yêu cầu đã giải quyết.',
        delete: 'Đã xóa yêu cầu sửa chữa.',
      }
      notifyToast('success', actionLabels[action])
      window.dispatchEvent(new Event('cmms:requests-updated'))
      if (action === 'confirm') {
        navigate(`/${role.id}/work-orders`, { state: { prefillTicketId: Number(ticket.id) } })
        return
      }
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setPendingTicketId(null)
    }
  }

  function openTicketDetails(ticketId) {
    setDetailsId(ticketId)
    setDetailsData(null)
    setDetailsError(null)
    setDetailsLoading(true)
  }

  function closeTicketDetails() {
    setDetailsId(null)
    setDetailsData(null)
    setDetailsError(null)
  }

  function applyFilters(event) {
    event.preventDefault()
    const dateErrors = getFilterDateRangeErrors(filters)
    dateInputRefs.current.from?.setCustomValidity(dateErrors.from)
    dateInputRefs.current.to?.setCustomValidity(dateErrors.to)
    if (dateErrors.from) {
      dateInputRefs.current.from?.reportValidity()
      return
    }
    if (dateErrors.to) {
      dateInputRefs.current.to?.reportValidity()
      return
    }

    setPage(1)
    setLoading(true)
    setError(null)
    setReferenceError(null)
    setAppliedFilters({
      ...filters,
      from: filters.from ? filterDateToIso(filters.from) : '',
      to: filters.to ? filterDateToIso(filters.to) : '',
    })
  }

  function clearFilters() {
    const empty = { priority: '', from: '', to: '' }
    dateInputRefs.current.from?.setCustomValidity('')
    dateInputRefs.current.to?.setCustomValidity('')
    setFilters(empty)
    setDateEditing({ from: false, to: false })
    setAppliedFilters(empty)
    setPage(1)
    setLoading(true)
    setError(null)
    setReferenceError(null)
  }

  function updateFilterDate(field, value) {
    const digits = value.replace(/\D/g, '').slice(0, 8)
    const nextFilters = { ...filters, [field]: digits }
    const dateErrors = getFilterDateRangeErrors(nextFilters)
    dateInputRefs.current.from?.setCustomValidity(dateErrors.from)
    dateInputRefs.current.to?.setCustomValidity(dateErrors.to)
    setFilters(nextFilters)
  }

  function handleFilterDateInputChange(field, event) {
    updateFilterDate(field, event.target.value)
  }

  function handleFilterDatePickerChange(field, event) {
    updateFilterDate(field, filterDateFromIso(event.target.value))
    setDateEditing((current) => ({ ...current, [field]: false }))
  }

  function openFilterDatePicker(field) {
    const picker = datePickerRefs.current[field]
    if (typeof picker?.showPicker === 'function') picker.showPicker()
    else picker?.click()
  }

  function renderFilterDateField(field, label) {
    const digits = filters[field]
    const pickerValue = digits.length === 8 && !getFilterDateError(digits) ? filterDateToIso(digits) : ''
    return (
      <label key={field}>{label}
        <ClearableFilter
          kind="date"
          label={label.toLowerCase()}
          onClear={() => {
            dateInputRefs.current[field]?.setCustomValidity('')
            setFilters((current) => ({ ...current, [field]: '' }))
            setDateEditing((current) => ({ ...current, [field]: false }))
          }}
          value={digits}
        >
          <span className="date-input-control">
            <input
              autoComplete="off"
              inputMode="numeric"
              maxLength={dateEditing[field] ? 8 : 10}
              name={field}
              onBlur={() => setDateEditing((current) => ({ ...current, [field]: false }))}
              onChange={(event) => handleFilterDateInputChange(field, event)}
              onFocus={() => setDateEditing((current) => ({ ...current, [field]: true }))}
              placeholder="DDMMYYYY"
              ref={(element) => {
                if (element) dateInputRefs.current[field] = element
                else dateInputRefs.current[field] = null
              }}
              type="text"
              value={dateEditing[field] ? digits : formatFilterDate(digits)}
            />
            <button
              aria-label={`Chọn ${label.toLowerCase()} từ lịch`}
              className="date-input-control__button"
              onClick={() => openFilterDatePicker(field)}
              title="Chọn ngày từ lịch"
              type="button"
            ><CalendarDays aria-hidden="true" size={16} /></button>
            <input
              aria-hidden="true"
              max={filterDateBounds.max}
              onChange={(event) => handleFilterDatePickerChange(field, event)}
              ref={(element) => {
                if (element) datePickerRefs.current[field] = element
                else datePickerRefs.current[field] = null
              }}
              tabIndex={-1}
              type="date"
              value={pickerValue}
            />
          </span>
        </ClearableFilter>
      </label>
    )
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
      sortable: false,
      render: (ticket) => ticket.imgUrl
        ? <ImageThumbnail alt={`Ảnh yêu cầu ${ticket.description ?? ''}`} src={ticket.imgUrl} />
        : '—',
    },
    {
      key: 'createdAt',
      label: 'Ngày tạo',
      sortable: true,
      sortValue: (ticket) => new Date(ticket.createdAt).getTime(),
      render: (ticket) => formatDate(ticket.createdAt),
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
          <h1>{canCreate ? 'Yêu cầu của tôi' : 'Yêu cầu sửa chữa'}</h1>
          <p className="page-description">Theo dõi tình trạng thiết bị và gửi yêu cầu bảo trì để được hỗ trợ kịp thời.</p>
        </div>
        <div className="row-actions">
          <FilterPanelToggle panel={filterPanel} />
          {canCreate && (
            <button className="button button--primary" onClick={toggleCreateForm} type="button">
              <Plus size={16} /> Tạo yêu cầu
            </button>
          )}
        </div>
      </div>

      {showForm && canCreate && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Gửi yêu cầu sửa chữa</h2>
          <label><FieldTitle required>Mã thiết bị đang được phân công</FieldTitle>
            <input
              autoComplete="off"
              disabled={assignedDevicesLoading || Boolean(assignedDevicesError) || assignedDevices.length === 0}
              list="assigned-device-code-suggestions"
              name="deviceCode"
              placeholder="Nhập hoặc chọn mã thiết bị"
              required
              type="text"
            />
            <datalist id="assigned-device-code-suggestions">
              {assignedDevices.map((device) => (
                <option key={device.id} label={device.model || ''} value={device.code} />
              ))}
            </datalist>
          </label>
          {assignedDevicesLoading && <p className="page-description api-form__wide">Đang tải thiết bị được phân công...</p>}
          {assignedDevicesError && (
            <div className="api-feedback api-feedback--error request-assigned-device-error" role="status">
              Không thể tải thiết bị được phân công.
              <button className="button button--secondary" onClick={retryAssignedDevices} type="button">Thử lại</button>
            </div>
          )}
          {!assignedDevicesLoading && !assignedDevicesError && assignedDevices.length === 0 && (
            <p className="page-description api-form__wide">Bạn chưa có thiết bị đang được phân công nên chưa thể gửi yêu cầu.</p>
          )}
          <label><FieldTitle required>Mức độ ưu tiên</FieldTitle>
            <select defaultValue="medium" name="priority" required>
              <option value="low">Thấp</option>
              <option value="medium">Trung bình</option>
              <option value="high">Cao</option>
            </select>
          </label>
          <label className="api-form__wide"><FieldTitle optional>Mô tả tình trạng</FieldTitle><textarea name="description" placeholder="Mô tả lỗi hoặc nhu cầu bảo trì" /></label>
          <label className="api-form__wide"><FieldTitle optional>Liên kết hình ảnh</FieldTitle><input name="imgUrl" type="url" /></label>
          <div className="api-form__actions">
            <button
              className="button button--primary"
              disabled={submitting || assignedDevicesLoading || Boolean(assignedDevicesError) || assignedDevices.length === 0}
              type="submit"
            >{submitting ? 'Đang gửi...' : 'Gửi yêu cầu'}</button>
            <button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button>
          </div>
        </form>
      )}

      {editingTicket && (
        <form className="api-form" onSubmit={handleUpdate}>
          <h2>Cập nhật yêu cầu sửa chữa</h2>
          <label><FieldTitle optional>Mức độ ưu tiên</FieldTitle>
            <select defaultValue={editingTicket.priority} name="priority">
              <option value="low">Thấp</option>
              <option value="medium">Trung bình</option>
              <option value="high">Cao</option>
            </select>
          </label>
          <label><FieldTitle>Mã thiết bị</FieldTitle><input disabled readOnly value={deviceById[editingTicket.deviceId]?.code ?? 'Đang tải thông tin thiết bị...'} /></label>
          <label className="api-form__wide"><FieldTitle optional>Mô tả tình trạng</FieldTitle><textarea defaultValue={editingTicket.description ?? ''} name="description" /></label>
          <label className="api-form__wide"><FieldTitle optional>Liên kết hình ảnh</FieldTitle><input defaultValue={editingTicket.imgUrl ?? ''} name="imgUrl" type="url" /></label>
          <p className="page-description api-form__wide">Không thể thay đổi người gửi hoặc thiết bị. Chỉ yêu cầu chưa xác nhận mới sửa được.</p>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
            <button className="button button--secondary" disabled={submitting} onClick={() => setEditingTicket(null)} type="button">Hủy</button>
          </div>
        </form>
      )}

      <FilterPanel panel={filterPanel}>
      <form className="filter-grid requests-filter-grid" onSubmit={applyFilters}>
        <label>Mức độ ưu tiên
          <ClearableFilter kind="select" label="mức độ ưu tiên" onClear={() => setFilters((current) => ({ ...current, priority: '' }))} value={filters.priority}>
            <select onChange={(event) => setFilters((current) => ({ ...current, priority: event.target.value }))} value={filters.priority}>
              <option value="">Tất cả</option>
              <option value="low">Thấp</option>
              <option value="medium">Trung bình</option>
              <option value="high">Cao</option>
            </select>
          </ClearableFilter>
        </label>
        {renderFilterDateField('from', 'Từ ngày')}
        {renderFilterDateField('to', 'Đến ngày')}
        <div className="filter-grid__actions">
          <button className="button button--primary" type="submit">Lọc</button>
          <button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button>
        </div>
      </form>
      </FilterPanel>

      {detailsId !== null && (
        <div className="reference-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) closeTicketDetails() }} role="presentation">
          <section aria-labelledby="maintenance-request-details-title" aria-modal="true" className="reference-modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="reference-modal__header">
              <h2 id="maintenance-request-details-title">Chi tiết yêu cầu sửa chữa</h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" onClick={closeTicketDetails} type="button"><X size={18} /></button>
            </div>
            {detailsLoading && <p className="api-table-state">Đang tải thông tin...</p>}
            {detailsError && (
              <div className="reference-modal__error" role="status">
                <span>Không thể tải thông tin chi tiết.</span>
                <button className="button button--secondary" onClick={() => {
                  setDetailsLoading(true)
                  setDetailsError(null)
                  setDetailsReloadKey((key) => key + 1)
                }} type="button">Thử lại</button>
              </div>
            )}
            {detailsData && (
              <dl className="reference-detail-list">
                {[
                  ['Mã yêu cầu', detailsData.id],
                  ['Người gửi', employeeById[detailsData.creatorId]?.user?.fullName || employeeById[detailsData.creatorId]?.user?.username || detailsData.creatorId],
                  ['Mã thiết bị', deviceById[detailsData.deviceId]?.code || detailsData.deviceId],
                  ['Mức ưu tiên', getLocalizedPriority(detailsData.priority)],
                  ['Mô tả', detailsData.description],
                  ['Ảnh', detailsData.imgUrl ? <a href={detailsData.imgUrl} key="ticket-image" rel="noreferrer" target="_blank">Xem ảnh</a> : '—'],
                  ['Xác nhận', detailsData.isConfirmed ? 'Đã xác nhận' : 'Chờ xác nhận'],
                  ['Giải quyết', detailsData.isResolved ? 'Đã giải quyết' : 'Chưa giải quyết'],
                  ['Ngày tạo', formatDate(detailsData.createdAt)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value === null || value === undefined || value === '' ? '—' : value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="reference-modal__footer">
              <button className="button button--secondary" onClick={closeTicketDetails} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}

      <ApiTable
        actions={(ticket) => {
          const canEdit = canCreate && Number(ticket.creatorId) === employeeId && !ticket.isConfirmed
          const canDelete = canEdit
          return (
            <div className="row-actions">
              <button
                aria-label="Chi tiết yêu cầu"
                className="button button--secondary"
                onClick={() => openTicketDetails(ticket.id)}
                title="Chi tiết"
                type="button"
              ><Eye aria-hidden="true" size={14} /></button>
              {canEdit && <button className="button button--secondary" disabled={pendingTicketId !== null} onClick={() => { setShowForm(false); setEditingTicket(ticket) }} type="button">Sửa</button>}
              {canDelete && (
                <button
                  aria-label={`Xóa yêu cầu sửa chữa ${ticket.id}`}
                  className="button button--secondary"
                  disabled={pendingTicketId !== null}
                  onClick={() => handleTicketAction(ticket, 'delete')}
                  title="Xóa yêu cầu sửa chữa"
                  type="button"
                ><Trash2 aria-hidden="true" size={14} /></button>
              )}
              {canConfirm && !ticket.isConfirmed && (
                <button
                  aria-label="Xác nhận yêu cầu"
                  className="button button--secondary"
                  disabled={pendingTicketId !== null}
                  onClick={() => handleTicketAction(ticket, 'confirm')}
                  title="Xác nhận"
                  type="button"
                >
                  <Check aria-hidden="true" size={14} />
                </button>
              )}
              {canConfirm && ticket.isConfirmed && !ticket.isResolved && (
                <button
                  aria-label="Đánh dấu yêu cầu đã giải quyết"
                  className="button button--secondary"
                  disabled={pendingTicketId !== null}
                  onClick={() => handleTicketAction(ticket, 'resolve')}
                  title={pendingTicketId === Number(ticket.id) ? 'Đang xử lý yêu cầu...' : 'Đánh dấu yêu cầu đã giải quyết'}
                  type="button"
                >
                  <CheckCircle2 aria-hidden="true" size={14} />
                </button>
              )}
            </div>
          )
        }}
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
            <button className="button button--secondary" disabled={page <= 1 || loading} onClick={() => {
              setLoading(true)
              setError(null)
              setPage((current) => current - 1)
            }} type="button">Trước</button>
            <span>Trang {data.page} / {Math.max(1, Math.ceil(data.total / data.limit))}</span>
            <button className="button button--secondary" disabled={page >= Math.ceil(data.total / data.limit) || loading} onClick={() => {
              setLoading(true)
              setError(null)
              setPage((current) => current + 1)
            }} type="button">Sau</button>
          </div>
        </div>
      )}
    </section>
  )
}
