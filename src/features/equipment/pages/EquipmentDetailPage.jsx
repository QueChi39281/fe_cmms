import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ImagePlus, List, Pencil, RefreshCw, Save, Trash2, UserPlus } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import SearchableSelect from '../../../components/forms/SearchableSelect.jsx'
import SpecificationTableEditor from '../../../components/forms/SpecificationTableEditor.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { getEmployeeById, getEmployees } from '../../../services/api/employees.js'
import {
  calculateEquipmentValue,
  changeEquipmentState,
  createDeviceEmployeeAssignment,
  getDeviceCategories,
  getDeviceEmployeeAssignmentById,
  getDeviceSources,
  updateEquipment,
} from '../../../services/api/equipment.js'
import {
  confirmDeviceImageUpload,
  deleteDeviceImage,
  requestDeviceImageUpload,
  uploadDeviceImage,
} from '../../../services/api/deviceOperations.js'
import { getImageUploadError, IMAGE_UPLOAD_ACCEPT } from '../../../utils/imageUploadConstraints.js'
import { getUsers } from '../../../services/api/users.js'
import { getWorkOrderAssignees, getWorkOrders } from '../../../services/api/workOrders.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { equipmentStateSortValue, equipmentStates, stateTransitions } from '../equipment.constants.js'
import { formatDate } from '../../../utils/formatters.js'

function displayValue(value) {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
}

function formatSpecificationValue(value) {
  if (value === undefined || value === null || value === '') return '—'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

function getSpecificationRows(value) {
  if (Array.isArray(value)) return value.map((item, index) => [`Thông số ${index + 1}`, item])
  if (!value || typeof value !== 'object') return []
  return Object.entries(value)
}

function dateForInput(value) {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  const year = parsed.getFullYear()
  const month = String(parsed.getMonth() + 1).padStart(2, '0')
  const day = String(parsed.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function makeReferenceOptions(items) {
  return items.map((item) => ({
    value: String(item.id),
    label: [item.code, item.name].filter(Boolean).join(' — ') || 'Chưa có tên',
    searchText: `${item.code ?? ''} ${item.name ?? ''}`,
  }))
}

async function fetchAllEmployees() {
  const employees = []
  let page = 1
  let total = 0
  do {
    const result = await getEmployees(`?page=${page}&limit=100`)
    if (!Array.isArray(result?.items) || !Number.isFinite(Number(result.total))) {
      throw new Error('Dữ liệu nhân viên trả về không đúng định dạng.')
    }
    employees.push(...result.items)
    total = Number(result.total)
    if (employees.length >= total) break
    if (!result.items.length) throw new Error('Không thể tải đủ danh sách nhân viên.')
    page += 1
  } while (employees.length < total)
  return employees
}

async function fetchAllPages(fetchPage, query, resourceName) {
  const items = []
  let total = 0
  let page = 1
  do {
    const params = new URLSearchParams({ ...query, page: String(page), limit: '100' })
    const result = await fetchPage(`?${params}`)
    if (!Array.isArray(result?.items) || !Number.isFinite(Number(result.total))) {
      throw new Error(`Dữ liệu ${resourceName} trả về không đúng định dạng.`)
    }
    items.push(...result.items)
    total = Number(result.total)
    if (items.length >= total) break
    if (!result.items.length) throw new Error(`Không thể tải đủ danh sách ${resourceName}.`)
    page += 1
  } while (items.length < total)
  return items
}

function taskTimestamp(task) {
  return task.actualEndAt || task.actualStartAt || task.createdAt || task.updatedAt
    || task.scheduledEndAt || task.scheduledStartAt
}

function DeviceTaskHistory({ deviceId, role }) {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const canViewAllTasks = role.id === 'admin' || role.id === 'manager'

  useEffect(() => {
    let active = true
    const query = { deviceId: String(deviceId) }
    if (canViewAllTasks) query.me = 'false'
    fetchAllPages(getWorkOrders, query, 'Task')
      .then(async (deviceTasks) => {
        const tasksWithAssignees = await Promise.all(deviceTasks.map(async (task) => {
          const assigneeQuery = { taskId: String(task.id) }
          if (canViewAllTasks) assigneeQuery.me = 'false'
          const assignees = await fetchAllPages(
            getWorkOrderAssignees,
            assigneeQuery,
            'nhân viên kỹ thuật',
          )
          const employees = await Promise.all([...new Set(assignees
            .map((assignee) => Number(assignee.assigneeId))
            .filter((id) => Number.isSafeInteger(id) && id > 0))]
            .map((employeeId) => getEmployeeById(employeeId)))
          return {
            ...task,
            technicians: employees
              .map((employee) => employee.user?.fullName || employee.user?.username)
              .filter(Boolean),
          }
        }))
        if (active) setTasks(tasksWithAssignees)
      })
      .catch((requestError) => {
        if (active) setError(requestError)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [canViewAllTasks, deviceId, reloadKey])

  const columns = [
    {
      key: 'title',
      label: 'Tiêu đề',
      sortable: true,
      sortValue: (task) => task.title || '',
      render: (task) => <Link className="device-code-link" to={`/${role.id}/work-orders/${task.id}`}>{task.title || 'Chi tiết công việc'}</Link>,
    },
    {
      key: 'technicians',
      label: 'Nhân viên kỹ thuật',
      sortable: true,
      sortValue: (task) => task.technicians.join(', '),
      render: (task) => task.technicians.join(', ') || '—',
    },
    {
      key: 'occurredAt',
      label: 'Thời gian',
      sortable: true,
      sortValue: (task) => taskTimestamp(task) ? new Date(taskTimestamp(task)).getTime() : null,
      render: (task) => {
        const timestamp = taskTimestamp(task)
        return timestamp && !Number.isNaN(new Date(timestamp).getTime())
          ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(timestamp))
          : '—'
      },
    },
  ]

  return (
    <ApiTable
      columns={columns}
      error={error}
      loading={loading}
      onRetry={() => {
        setError(null)
        setLoading(true)
        setReloadKey((key) => key + 1)
      }}
      rows={tasks}
    />
  )
}

export default function EquipmentDetailPage({ role }) {
  const { deviceId } = useParams()
  const [searchParams] = useSearchParams()
  const canManage = role.id === 'admin' || role.id === 'manager'
  const [historyPage, setHistoryPage] = useState(1)
  const [showDeviceTasks, setShowDeviceTasks] = useState(false)
  const [editing, setEditing] = useState(searchParams.get('edit') === '1' && canManage)
  const [submitting, setSubmitting] = useState(false)
  const [calculatingBookValue, setCalculatingBookValue] = useState(false)
  const [imageUploading, setImageUploading] = useState(false)
  const [imageUploadError, setImageUploadError] = useState(null)
  const [imageUploadMessage, setImageUploadMessage] = useState(null)
  const [pendingImage, setPendingImage] = useState(null)
  const [deletingImageId, setDeletingImageId] = useState(null)
  const imageInput = useRef(null)
  const [showAssignmentForm, setShowAssignmentForm] = useState(false)
  const [assignmentSubmitting, setAssignmentSubmitting] = useState(false)
  const [employeeOptionsLoading, setEmployeeOptionsLoading] = useState(false)
  const [employeeOptionsError, setEmployeeOptionsError] = useState(null)
  const [employeeOptions, setEmployeeOptions] = useState([])
  const [employeeOptionsReload, setEmployeeOptionsReload] = useState(0)
  const [employeeAssignmentReload, setEmployeeAssignmentReload] = useState(0)
  const [employeeAssignmentResult, setEmployeeAssignmentResult] = useState({
    deviceId: null,
    assignmentId: null,
    assignment: null,
    employee: null,
    loading: false,
    error: null,
  })
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [references, setReferences] = useState({ categories: [], manufacturers: [], suppliers: [] })
  const [referencesError, setReferencesError] = useState(null)
  const { data: device, loading, error, reload } = useApi(`/devices/${encodeURIComponent(deviceId)}`)
  const { data: history, loading: historyLoading, error: historyError, reload: reloadHistory } = useApi(
    `/devices/${encodeURIComponent(deviceId)}/state-history?page=${historyPage}&limit=20`,
  )
  const currentUsageId = device?.currentUsage?.id

  useEffect(() => {
    if (!device?.id || !currentUsageId) return undefined

    let active = true
    getDeviceEmployeeAssignmentById(currentUsageId)
      .then(async (assignment) => {
        if (!assignment || Number(assignment.device?.id) !== Number(device.id) || assignment.isReturned) {
          return { assignment: null, employee: null }
        }
        if (!assignment.employeeId) throw new Error('Bản ghi cấp phát không có mã nhân viên.')
        const employee = await getEmployeeById(assignment.employeeId)
        return { assignment, employee }
      })
      .then(({ assignment, employee }) => {
        if (active) setEmployeeAssignmentResult({
          deviceId: device.id,
          assignmentId: currentUsageId,
          assignment,
          employee,
          loading: false,
          error: null,
        })
      })
      .catch((requestError) => {
        if (active) setEmployeeAssignmentResult({
          deviceId: device.id,
          assignmentId: currentUsageId,
          assignment: null,
          employee: null,
          loading: false,
          error: requestError,
        })
      })
    return () => { active = false }
  }, [currentUsageId, device?.id, employeeAssignmentReload])

  useEffect(() => {
    if (!showAssignmentForm || !canManage) return undefined
    let active = true
    Promise.all([
      fetchAllEmployees(),
      fetchAllPages(getUsers, {}, 'tài khoản người dùng'),
    ])
      .then(([employees, users]) => {
        if (!active) return
        const activeUserIds = new Set(users
          .filter((user) => user.isActive)
          .map((user) => Number(user.id)))
        const availableEmployees = employees
          .filter((employee) => Number.isSafeInteger(Number(employee.id))
            && Number(employee.id) > 0
            && activeUserIds.has(Number(employee.user?.id))
            && !employee.endDate)
          .sort((left, right) => (left.user.fullName || left.user.username)
            .localeCompare(right.user.fullName || right.user.username, 'vi', { sensitivity: 'base' }))
        setEmployeeOptions(availableEmployees)
        setEmployeeOptionsError(null)
      })
      .catch((requestError) => {
        if (active) setEmployeeOptionsError(requestError)
      })
      .finally(() => active && setEmployeeOptionsLoading(false))
    return () => { active = false }
  }, [canManage, employeeOptionsReload, showAssignmentForm])

  useEffect(() => {
    if (!editing || !canManage) return undefined
    let active = true
    Promise.all([
      getDeviceCategories(),
      getDeviceSources('?type=manufacturer'),
      getDeviceSources('?type=supplier'),
    ])
      .then(([categories, manufacturers, suppliers]) => {
        if (!active) return
        if (![categories, manufacturers, suppliers].every((page) => Array.isArray(page?.items))) {
          throw new Error('Dữ liệu danh mục hoặc nguồn thiết bị không đúng định dạng.')
        }
        setReferences({ categories: categories.items, manufacturers: manufacturers.items, suppliers: suppliers.items })
        setReferencesError(null)
      })
      .catch((requestError) => {
        if (!active) return
        setReferencesError(requestError)
      })
      .finally(() => active && setReferencesLoading(false))
    return () => { active = false }
  }, [canManage, editing])

  function openEditor() {
    setReferencesLoading(true)
    setReferencesError(null)
    setEditing(true)
  }

  function openAssignmentForm() {
    setEmployeeOptionsLoading(true)
    setEmployeeOptionsError(null)
    setShowAssignmentForm(true)
  }

  function retryEmployeeOptions() {
    setEmployeeOptionsLoading(true)
    setEmployeeOptionsError(null)
    setEmployeeOptionsReload((current) => current + 1)
  }

  async function handleAssignment(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const employeeId = Number(formData.get('employeeId'))
    const assignedAtInput = String(formData.get('assignedAt') ?? '').trim()
    if (!Number.isSafeInteger(employeeId) || employeeId < 1) {
      notifyToast('error', 'Vui lòng chọn nhân viên được phân công.')
      return
    }

    const payload = {
      deviceId: Number(device.id),
      employeeId,
    }
    if (assignedAtInput) {
      const assignedAt = new Date(assignedAtInput)
      if (Number.isNaN(assignedAt.getTime())) {
        notifyToast('error', 'Thời điểm phân công không hợp lệ.')
        return
      }
      payload.assignedAt = assignedAt.toISOString()
    }

    setAssignmentSubmitting(true)
    try {
      const assignment = await createDeviceEmployeeAssignment(payload)
      if (!assignment?.id) throw new Error('Không nhận được mã phân công thiết bị.')
      notifyToast('success', 'Đã phân công thiết bị cho nhân viên.')
      setShowAssignmentForm(false)
      form.reset()
      reload()
      reloadHistory()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setAssignmentSubmitting(false)
    }
  }

  async function handleUpdate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    let specifications
    try {
      specifications = JSON.parse(String(formData.get('specifications') || '{}'))
      if (!specifications || Array.isArray(specifications) || typeof specifications !== 'object') {
        throw new Error('Thông số kỹ thuật phải là một đối tượng JSON.')
      }
    } catch (requestError) {
      notifyToast('error', requestError instanceof SyntaxError ? 'Thông số kỹ thuật phải là JSON hợp lệ.' : requestError.message)
      return
    }

    const payload = {
      categoryId: Number(formData.get('categoryId')),
      manufacturerId: Number(formData.get('manufacturerId')),
      supplierId: Number(formData.get('supplierId')),
      code: String(formData.get('code') ?? '').trim(),
      model: String(formData.get('model') ?? '').trim(),
      serialNumber: String(formData.get('serialNumber') ?? '').trim(),
      installLocation: String(formData.get('installLocation') ?? '').trim(),
      specifications,
    }
    const allocationPeriodMonths = String(formData.get('allocationPeriodMonths') ?? '').trim()
    if (allocationPeriodMonths) payload.allocationPeriodMonths = Number(allocationPeriodMonths)
    for (const field of ['manufactureDate', 'purchaseDate', 'purchasePrice', 'originalCost']) {
      const value = String(formData.get(field) ?? '').trim()
      if (value) payload[field] = value
    }

    setSubmitting(true)
    try {
      await updateEquipment(device.id, payload)
      notifyToast('success', 'Đã lưu thông tin thiết bị.')
      setEditing(false)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCalculateBookValue() {
    setCalculatingBookValue(true)
    try {
      await calculateEquipmentValue(device.id)
      notifyToast('success', 'Đã cập nhật giá trị còn lại của thiết bị.')
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setCalculatingBookValue(false)
    }
  }

  async function handleImageUpload(event) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return

    const validationError = getImageUploadError(file)
    if (validationError) {
      setImageUploadError(validationError)
      setImageUploadMessage(null)
      return
    }

    setImageUploading(true)
    setImageUploadError(null)
    setImageUploadMessage(null)
    try {
      const ticket = await requestDeviceImageUpload(device.id, {
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      })
      if (!ticket?.imageId) throw new Error('Không thể xác nhận ảnh đã tải lên. Vui lòng thử lại.')
      if (ticket.maxBytes && file.size > Number(ticket.maxBytes)) {
        throw new Error(`Ảnh vượt quá giới hạn ${Math.round(Number(ticket.maxBytes) / 1024 / 1024)} MB.`)
      }

      await uploadDeviceImage(ticket, file)
      const uploadedImage = { deviceId: device.id, imageId: ticket.imageId }
      setPendingImage(uploadedImage)
      await confirmDeviceImageUpload(uploadedImage.deviceId, uploadedImage.imageId)
      setPendingImage(null)
      setImageUploadMessage('Ảnh đã tải lên và được xác nhận.')
      reload()
    } catch (requestError) {
      setImageUploadError(requestError?.message ?? 'Không thể tải ảnh lên.')
    } finally {
      setImageUploading(false)
    }
  }

  async function confirmPendingImage() {
    if (!pendingImage) return
    setImageUploading(true)
    setImageUploadError(null)
    try {
      await confirmDeviceImageUpload(pendingImage.deviceId, pendingImage.imageId)
      setPendingImage(null)
      setImageUploadMessage('Ảnh đã được xác nhận.')
      reload()
    } catch (requestError) {
      setImageUploadError(requestError?.message ?? 'Không thể xác nhận ảnh.')
    } finally {
      setImageUploading(false)
    }
  }

  async function handleImageDelete(image) {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa ảnh "${image.fileName || 'thiết bị'}" không?`)) return
    setDeletingImageId(image.id)
    setImageUploadError(null)
    setImageUploadMessage(null)
    try {
      await deleteDeviceImage(device.id, image.id)
      setImageUploadMessage('Đã xóa ảnh thiết bị.')
      notifyToast('success', 'Đã xóa ảnh thiết bị.')
      reload()
    } catch (requestError) {
      const message = requestError?.message ?? 'Không thể xóa ảnh thiết bị.'
      setImageUploadError(message)
      notifyRequestError(requestError)
    } finally {
      setDeletingImageId(null)
    }
  }

  async function handleStateChange(newState) {
    try {
      await changeEquipmentState(device.id, newState)
      notifyToast('success', 'Đã cập nhật trạng thái thiết bị.')
      reload()
      reloadHistory()
    } catch (requestError) {
      notifyRequestError(requestError)
    }
  }

  if (loading) {
    return <section className="resource-page"><p className="api-table-state">Đang tải hồ sơ thiết bị...</p></section>
  }
  if (error) {
    return (
      <section className="resource-page">
        <div className="api-feedback api-feedback--error" role="status">Không thể tải hồ sơ thiết bị.</div>
        <button className="button button--secondary" onClick={reload} type="button">Thử tải lại</button>
      </section>
    )
  }
  if (!device) return <section className="resource-page"><p className="api-table-state">Không tìm thấy thiết bị.</p></section>

  const employeeAssignmentMatches = Boolean(currentUsageId)
    && employeeAssignmentResult.deviceId === device.id
    && employeeAssignmentResult.assignmentId === currentUsageId
  const employeeAssignmentLoading = Boolean(currentUsageId)
    && (!employeeAssignmentMatches || employeeAssignmentResult.loading)
  const currentEmployeeAssignment = employeeAssignmentMatches ? employeeAssignmentResult.assignment : null
  const currentEmployee = employeeAssignmentMatches ? employeeAssignmentResult.employee : null
  const employeeAssignmentError = employeeAssignmentMatches ? employeeAssignmentResult.error : null

  const details = [
    { label: 'Mã thiết bị', value: device.code, field: 'code' },
    { label: 'Model', value: device.model, field: 'model' },
    { label: 'Số serial', value: device.serialNumber, field: 'serialNumber' },
    { label: 'Danh mục', value: [device.category?.code, device.category?.name].filter(Boolean).join(' — '), field: 'categoryId', selectedId: device.category?.id },
    { label: 'Nhà sản xuất', value: [device.manufacturer?.code, device.manufacturer?.name].filter(Boolean).join(' — '), field: 'manufacturerId', selectedId: device.manufacturer?.id },
    { label: 'Nhà cung cấp', value: [device.supplier?.code, device.supplier?.name].filter(Boolean).join(' — '), field: 'supplierId', selectedId: device.supplier?.id },
    { label: 'Trạng thái', value: equipmentStates[device.state] ?? device.state },
    { label: 'Vị trí lắp đặt', value: device.installLocation, field: 'installLocation' },
    {
      label: 'Nhân viên đang được giao',
      value: employeeAssignmentLoading
        ? 'Đang tải...'
        : employeeAssignmentError
          ? 'Không tải được thông tin nhân viên'
          : currentEmployee?.user?.fullName
            || currentEmployee?.user?.username
            || 'Chưa được giao',
    },
    { label: 'Ngày cấp phát', value: currentEmployeeAssignment?.assignedAt ? formatDate(currentEmployeeAssignment.assignedAt) : null },
    { label: 'Ngày sản xuất', value: formatDate(device.manufactureDate), field: 'manufactureDate', inputValue: dateForInput(device.manufactureDate) },
    { label: 'Ngày mua', value: formatDate(device.purchaseDate), field: 'purchaseDate', inputValue: dateForInput(device.purchaseDate) },
    {
      label: 'Giá mua',
      value: device.purchasePrice ? `${new Intl.NumberFormat('vi-VN').format(Number(device.purchasePrice))} đ` : null,
      field: 'purchasePrice',
      inputValue: device.purchasePrice ?? '',
    },
    {
      label: 'Nguyên giá',
      value: device.originalCost ? `${new Intl.NumberFormat('vi-VN').format(Number(device.originalCost))} đ` : null,
      field: 'originalCost',
      inputValue: device.originalCost ?? '',
    },
    {
      label: 'Giá trị còn lại',
      value: device.bookValue != null ? `${new Intl.NumberFormat('vi-VN').format(Number(device.bookValue))} đ` : null,
    },
    {
      label: 'Thời gian phân bổ giá trị (tháng)',
      value: device.allocationPeriod != null ? `${device.allocationPeriod} tháng` : null,
      field: 'allocationPeriodMonths',
      inputValue: device.allocationPeriod ?? '',
    },
    { label: 'Loại tài sản', value: device.assetType },
    { label: 'Bảo trì gần nhất', value: formatDate(device.lastMaintenanceAt) },
    { label: 'Ngày tạo hồ sơ', value: formatDate(device.createdAt) },
    { label: 'Cập nhật lần cuối', value: formatDate(device.updatedAt) },
  ]
  const historyRows = (history?.items ?? [])
    .slice()
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
  const specificationRows = getSpecificationRows(device.specifications)
  const historyColumns = [
    { key: 'oldState', label: 'Trạng thái trước', sortable: true, sortValue: (entry) => equipmentStateSortValue(entry.oldState), render: (entry) => equipmentStates[entry.oldState] ?? entry.oldState },
    { key: 'newState', label: 'Trạng thái mới', sortable: true, sortValue: (entry) => equipmentStateSortValue(entry.newState), render: (entry) => equipmentStates[entry.newState] ?? entry.newState },
    {
      key: 'description',
      label: 'Mô tả',
      render: (entry) => {
        const taskId = Number(entry.task?.id ?? entry.taskId)
        if (Number.isSafeInteger(taskId) && taskId > 0) {
          return <Link className="device-code-link" to={`/${role.id}/work-orders/${taskId}`}>{entry.task?.title || 'Chi tiết công việc'}</Link>
        }
        return entry.description || `${equipmentStates[entry.oldState] ?? entry.oldState} → ${equipmentStates[entry.newState] ?? entry.newState}`
      },
    },
    {
      key: 'createdAt',
      label: 'Thời điểm',
      sortable: true,
      sortValue: (entry) => new Date(entry.createdAt).getTime(),
      render: (entry) => formatDate(entry.createdAt),
    },
  ]
  const canAssignDevice = canManage
    && !device.currentUsage
    && (stateTransitions[device.state] ?? []).includes('in_use')

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>{device.code}</h1></div>
        <div className="row-actions">
          {canManage && !editing && (
            <button className="button button--primary" onClick={openEditor} type="button">
              <Pencil size={14} /> Chỉnh sửa
            </button>
          )}
          {editing && canManage && (
            <>
              <button className="button button--primary" disabled={submitting || referencesLoading || Boolean(referencesError)} form="equipment-detail-edit-form" type="submit">
                <Save size={14} />{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
              <button className="button button--secondary" disabled={submitting} onClick={() => setEditing(false)} type="button">Hủy</button>
            </>
          )}
          <Link className="button button--secondary" to={`/${role.id}/equipment`}>Quay lại danh sách</Link>
        </div>
      </div>
      <section className="panel equipment-detail-panel">
        <div className="panel__header">
          <div><h2>Thông tin thiết bị</h2></div>
          {canManage ? (
            <div className="equipment-detail__header-actions">
              <select aria-label="Thay đổi trạng thái thiết bị" className="inline-select" onChange={(event) => event.target.value && handleStateChange(event.target.value)} value="">
                <option value="">{equipmentStates[device.state] ?? device.state}</option>
                {(stateTransitions[device.state] ?? []).map((state) => <option key={state} value={state}>{equipmentStates[state]}</option>)}
              </select>
              {canAssignDevice && (
                <button
                  className="button button--primary"
                  onClick={() => showAssignmentForm ? setShowAssignmentForm(false) : openAssignmentForm()}
                  type="button"
                >
                  <UserPlus size={14} />{showAssignmentForm ? 'Đóng form' : 'Phân công thiết bị'}
                </button>
              )}
            </div>
          ) : <span className="status-label">{equipmentStates[device.state] ?? device.state}</span>}
        </div>
        {showAssignmentForm && canAssignDevice && (
          <form className="api-form equipment-assignment-form" onSubmit={handleAssignment}>
            <h2>Phân công thiết bị cho nhân viên</h2>
            {employeeOptionsError && (
              <div className="api-feedback api-feedback--error equipment-assignment-form__error" role="status">
                Không thể tải danh sách nhân viên.
                <button className="button button--secondary" onClick={retryEmployeeOptions} type="button">Thử lại</button>
              </div>
            )}
            <label>
              Nhân viên
              <SearchableSelect
                disabled={employeeOptionsLoading || Boolean(employeeOptionsError)}
                name="employeeId"
                options={employeeOptions.map((employee) => ({
                  value: String(employee.id),
                  label: [employee.user.username, employee.user.fullName].filter(Boolean).join(' — '),
                  searchText: employee.position ?? '',
                }))}
                placeholder={employeeOptionsLoading ? 'Đang tải nhân viên...' : 'Chọn nhân viên'}
                required
              />
              {!employeeOptionsLoading && !employeeOptionsError && employeeOptions.length === 0 && (
                <small className="equipment-assignment-form__empty">Không có nhân viên đang hoạt động.</small>
              )}
            </label>
            <label>
              Thời điểm phân công
              <input name="assignedAt" type="datetime-local" />
            </label>
            <div className="api-form__actions">
              <button
                className="button button--primary"
                disabled={assignmentSubmitting || employeeOptionsLoading || Boolean(employeeOptionsError) || employeeOptions.length === 0}
                type="submit"
              >
                {assignmentSubmitting ? 'Đang phân công...' : 'Xác nhận phân công'}
              </button>
              <button
                className="button button--secondary"
                disabled={assignmentSubmitting}
                onClick={() => setShowAssignmentForm(false)}
                type="button"
              >Hủy</button>
            </div>
          </form>
        )}
        {editing && referencesError && (
          <div className="api-feedback api-feedback--error equipment-detail-edit-error" role="alert">
            Không thể tải danh sách danh mục, nhà sản xuất hoặc nhà cung cấp.
          </div>
        )}
        <form className="equipment-detail-edit-form" id="equipment-detail-edit-form" onSubmit={handleUpdate}>
          <dl className="detail-grid">
            {details.map(({ label, value, field, selectedId, inputValue }) => (
              <div className="detail-field" key={label}>
                <dt>{label}</dt>
                <dd className={editing && !field ? 'equipment-detail__readonly' : undefined}>
                  {label === 'Giá trị còn lại' ? (
                    <div className="equipment-detail__value-with-action">
                      <span>{displayValue(value)}</span>
                      {canManage && (
                        <button
                          aria-label="Cập nhật giá trị còn lại"
                          className="equipment-detail__calculate-button"
                          disabled={calculatingBookValue}
                          onClick={handleCalculateBookValue}
                          title="Tính lại giá trị còn lại"
                          type="button"
                        >
                          <RefreshCw aria-hidden="true" size={15} />
                        </button>
                      )}
                    </div>
                  ) : editing && field === 'categoryId' ? (
                    <label className="equipment-detail__inline-label">
                      <span className="sr-only">{label}</span>
                      <SearchableSelect
                        disabled={referencesLoading || Boolean(referencesError)}
                        defaultValue={String(selectedId ?? '')}
                        name={field}
                        options={makeReferenceOptions(references.categories)}
                        placeholder="Chọn danh mục"
                        required
                      />
                    </label>
                  ) : editing && field === 'manufacturerId' ? (
                    <label className="equipment-detail__inline-label">
                      <span className="sr-only">{label}</span>
                      <SearchableSelect
                        disabled={referencesLoading || Boolean(referencesError)}
                        defaultValue={String(selectedId ?? '')}
                        name={field}
                        options={makeReferenceOptions(references.manufacturers)}
                        placeholder="Chọn nhà sản xuất"
                        required
                      />
                    </label>
                  ) : editing && field === 'supplierId' ? (
                    <label className="equipment-detail__inline-label">
                      <span className="sr-only">{label}</span>
                      <SearchableSelect
                        disabled={referencesLoading || Boolean(referencesError)}
                        defaultValue={String(selectedId ?? '')}
                        name={field}
                        options={makeReferenceOptions(references.suppliers)}
                        placeholder="Chọn nhà cung cấp"
                        required
                      />
                    </label>
                  ) : editing && field ? (
                    <input
                      aria-label={label}
                      className="equipment-detail__input"
                      defaultValue={inputValue ?? value ?? ''}
                      min={['purchasePrice', 'originalCost', 'allocationPeriodMonths'].includes(field) ? '0' : undefined}
                      name={field}
                      pattern={field === 'code' ? '\\S.*' : undefined}
                      required={field === 'code'}
                      step={field === 'allocationPeriodMonths' ? '1' : ['purchasePrice', 'originalCost'].includes(field) ? '0.01' : undefined}
                      title={field === 'code' ? 'Mã thiết bị không được để trống hoặc bắt đầu bằng khoảng trắng.' : undefined}
                      type={['manufactureDate', 'purchaseDate'].includes(field) ? 'date' : ['purchasePrice', 'originalCost', 'allocationPeriodMonths'].includes(field) ? 'number' : 'text'}
                    />
                  ) : displayValue(value)}
                </dd>
              </div>
            ))}
          </dl>
          <section aria-label="Thông số kỹ thuật" className="equipment-specifications">
            <h3>Thông số kỹ thuật</h3>
            {editing ? (
              <SpecificationTableEditor
                key={JSON.stringify(device.specifications ?? {})}
                initialValue={device.specifications ?? {}}
              />
            ) : specificationRows.length > 0 ? (
              <div className="api-table-scroll">
                <table className="api-table equipment-specifications__table">
                  <thead><tr><th scope="col">Thông số</th><th scope="col">Giá trị</th></tr></thead>
                  <tbody>
                    {specificationRows.map(([label, value]) => (
                      <tr key={label}>
                        <th scope="row">{label}</th>
                        <td>{formatSpecificationValue(value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p>Chưa có thông số kỹ thuật.</p>}
          </section>
        </form>
        {employeeAssignmentError && (
          <div className="api-feedback api-feedback--error equipment-assignee-error" role="status">
            Không thể tải nhân viên đang được giao cho thiết bị.
            <button
              className="button button--secondary"
              onClick={() => {
                setEmployeeAssignmentResult((current) => ({ ...current, loading: true, error: null }))
                setEmployeeAssignmentReload((current) => current + 1)
              }}
              type="button"
            >Thử lại</button>
          </div>
        )}
        <section aria-label="Hình ảnh thiết bị" className="equipment-images-section">
          <div className="equipment-images-section__header">
            <h3>Hình ảnh thiết bị</h3>
            {canManage && editing && (
              <div className="equipment-images-section__actions">
                <button
                  className="button button--secondary"
                  disabled={imageUploading}
                  onClick={() => imageInput.current?.click()}
                  type="button"
                >
                  <ImagePlus size={15} />{imageUploading ? 'Đang tải ảnh...' : 'Tải ảnh lên'}
                </button>
                <input
                  accept={IMAGE_UPLOAD_ACCEPT}
                  disabled={imageUploading}
                  hidden
                  onChange={handleImageUpload}
                  ref={imageInput}
                  type="file"
                />
                {pendingImage && (
                  <button className="button button--secondary" disabled={imageUploading} onClick={confirmPendingImage} type="button">
                    {imageUploading ? 'Đang xác nhận...' : 'Thử xác nhận lại ảnh'}
                  </button>
                )}
              </div>
            )}
          </div>
          {imageUploadError && <p className="equipment-image-upload-message equipment-image-upload-message--error" role="alert">{imageUploadError}</p>}
          {imageUploadMessage && <p className="equipment-image-upload-message" role="status">{imageUploadMessage}</p>}
          {device.images?.length > 0 ? (
            <div className="equipment-image-gallery">
              {device.images.map((image, index) => {
                const alt = image.fileName || `Ảnh thiết bị ${index + 1}`
                return (
                  <article className="equipment-image-card" key={image.id}>
                    <a aria-label={`Mở ${alt}`} className="equipment-image" href={image.url} title={image.url}>
                      <img alt={alt} loading="lazy" src={image.url} />
                      <span className="equipment-image__link">{image.url}</span>
                    </a>
                    {canManage && editing && (
                      <button
                        aria-label={`Xóa ảnh ${alt}`}
                        className="equipment-image-card__delete"
                        disabled={imageUploading || deletingImageId !== null}
                        onClick={() => handleImageDelete(image)}
                        title={`Xóa ảnh ${alt}`}
                        type="button"
                      >
                        <Trash2 aria-hidden="true" size={16} />
                      </button>
                    )}
                  </article>
                )
              })}
            </div>
          ) : <p className="equipment-images-section__empty">Không có ảnh.</p>}
        </section>
      </section>
      <section className="equipment-history-section">
        <div className="page-heading equipment-history-heading">
          <div><h2>Lịch sử trạng thái</h2></div>
          <div className="row-actions">
            <button className="button button--secondary" onClick={() => setShowDeviceTasks((visible) => !visible)} type="button">
              <List size={15} />{showDeviceTasks ? 'Ẩn Task' : 'Task của thiết bị'}
            </button>
            <button className="button button--secondary" disabled={historyLoading} onClick={reloadHistory} type="button">Làm mới</button>
          </div>
        </div>
        <ApiTable columns={historyColumns} error={historyError} loading={historyLoading} onRetry={reloadHistory} rows={historyRows} />
        {showDeviceTasks && (
          <div className="equipment-related-tasks">
            <h3>Danh sách Task của thiết bị</h3>
            <DeviceTaskHistory deviceId={device.id} role={role} />
          </div>
        )}
        {history && !historyError && (
          <div className="pagination-bar">
            <span>{history.total} bản ghi lịch sử</span>
            <div className="pagination-bar__actions">
              <button className="button button--secondary" disabled={historyPage <= 1 || historyLoading} onClick={() => setHistoryPage((current) => current - 1)} type="button">Trước</button>
              <span>Trang {history.page} / {Math.max(1, Math.ceil(history.total / history.limit))}</span>
              <button className="button button--secondary" disabled={historyPage >= Math.ceil(history.total / history.limit) || historyLoading} onClick={() => setHistoryPage((current) => current + 1)} type="button">Sau</button>
            </div>
          </div>
        )}
      </section>
    </section>
  )
}
