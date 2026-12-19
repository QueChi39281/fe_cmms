import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, Camera, Check, ChevronDown, Eye, ImagePlus, Pencil, Plus, RefreshCw, RotateCcw, Trash2, Upload, X,
} from 'lucide-react'
import ClearableFilter from '../../../components/forms/ClearableFilter.jsx'
import FilterPanel, { FilterPanelToggle } from '../../../components/forms/FilterPanel.jsx'
import useFilterPanel from '../../../components/forms/useFilterPanel.js'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import SearchableSelect from '../../../components/forms/SearchableSelect.jsx'
import ImageThumbnail from '../../../components/common/ImageThumbnail.jsx'
import { getEmployees } from '../../../services/api/employees.js'
import {
  getDeviceCategories,
  getEquipment,
  getEquipmentById,
} from '../../../services/api/equipment.js'
import {
  assignmentRequestsApi,
  confirmDeviceImageUpload,
  deleteDeviceImage,
  deviceDisposalsApi,
  deviceEmployeeAssignmentsApi,
  handoverRequestsApi,
  requestDeviceImageUpload,
  retrievalRequestsApi,
  uploadDeviceImage,
} from '../../../services/api/deviceOperations.js'
import { equipmentStates } from '../../equipment/equipment.constants.js'
import { getImageUploadError, IMAGE_UPLOAD_ACCEPT } from '../../../utils/imageUploadConstraints.js'
import './DeviceOperationsPage.css'

const PAGE_LIMIT = 20
const STATUS_OPTIONS = [
  { value: 'pending', label: 'Đang chờ' },
  { value: 'approved', label: 'Đã duyệt' },
  { value: 'rejected', label: 'Từ chối' },
]
const HANDOVER_TYPES = [
  { value: 'assign', label: 'Cấp phát' },
  { value: 'maintenance', label: 'Bảo trì' },
  { value: 'retrieve', label: 'Thu hồi' },
]
const yesNoOptions = [
  { value: 'false', label: 'Chưa' },
  { value: 'true', label: 'Rồi' },
]
const deviceStateOptions = Object.entries(equipmentStates).map(([value, label]) => ({ value, label }))
const detailLabels = {
  device: 'Thiết bị',
  category: 'Danh mục',
  employee: 'Nhân viên',
  creator: 'Người yêu cầu',
  deliver: 'Người giao',
  receiver: 'Người nhận',
  isReturned: 'Đã trả',
  isConfirmed: 'Đã xác nhận',
  isHandoverd: 'Đã bàn giao',
  assignedAt: 'Ngày cấp',
  returnedAt: 'Ngày trả',
  requireTime: 'Thời gian cần thu hồi',
  requiredTime: 'Thời gian cần thu hồi',
  disposalDate: 'Ngày thanh lý',
  disposalValue: 'Giá trị thanh lý',
  reason: 'Lý do',
  require: 'Yêu cầu',
  status: 'Trạng thái',
  type: 'Loại biên bản',
  createdAt: 'Ngày tạo',
  updatedAt: 'Cập nhật lần cuối',
}

const resourceDefinitions = {
  assignments: {
    title: 'Cấp phát nhân viên',
    description: 'Theo dõi thiết bị đang được giao cho nhân viên và ghi nhận hoàn trả.',
    api: deviceEmployeeAssignmentsApi,
    columns: [
      ['device', 'Thiết bị'],
      ['employeeId', 'Nhân viên'],
      ['assignedAt', 'Ngày cấp'],
      ['isReturned', 'Đã trả'],
    ],
    filters: [{ key: 'isReturned', label: 'Tình trạng trả', options: yesNoOptions }],
    canCreate: (role) => ['admin', 'manager'].includes(role),
    canEdit: () => false,
    canDelete: () => false,
    fields: (options) => [
      { name: 'deviceId', label: 'Thiết bị', type: 'select', required: true, valueAsNumber: true, options: options.devices },
      { name: 'employeeId', label: 'Nhân viên', type: 'select', required: true, valueAsNumber: true, options: options.employees },
      { name: 'assignedAt', label: 'Thời điểm cấp', type: 'datetime-local' },
    ],
  },
  assignmentRequests: {
    title: 'Yêu cầu cấp thiết bị',
    description: 'Tạo, cập nhật, hủy và duyệt yêu cầu cấp thiết bị.',
    api: assignmentRequestsApi,
    columns: [
      ['creatorId', 'Người yêu cầu'],
      ['category', 'Danh mục'],
      ['reason', 'Lý do'],
      ['status', 'Trạng thái'],
    ],
    filters: [{ key: 'status', label: 'Trạng thái', options: STATUS_OPTIONS }],
    canCreate: (role) => role === 'equipment-user',
    canEdit: (role) => role === 'equipment-user',
    canDelete: (role) => role === 'equipment-user',
    confirm: (id, status, record) => assignmentRequestsApi.confirm(id, {
      categoryId: Number(record.categoryId ?? record.category?.id),
      status,
    }),
    fields: (options) => [
      { name: 'categoryId', label: 'Danh mục thiết bị', type: 'select', required: false, valueAsNumber: true, options: options.categories },
      { name: 'reason', label: 'Lý do yêu cầu', type: 'textarea', required: true },
      { name: 'require', label: 'Yêu cầu / mô tả thiết bị', type: 'textarea', required: true },
    ],
    editFields: (options) => [
      { name: 'categoryId', label: 'Danh mục thiết bị', type: 'select', required: false, valueAsNumber: true, options: options.categories },
      { name: 'reason', label: 'Lý do yêu cầu', type: 'textarea' },
      { name: 'require', label: 'Yêu cầu / mô tả thiết bị', type: 'textarea' },
      { name: 'status', label: 'Trạng thái', type: 'select', options: STATUS_OPTIONS },
    ],
  },
  retrievalRequests: {
    title: 'Yêu cầu thu hồi',
    description: 'Quản lý yêu cầu thu hồi thiết bị, thời gian cần thu hồi và xác nhận xử lý.',
    api: retrievalRequestsApi,
    columns: [
      ['device', 'Thiết bị'],
      ['creatorId', 'Người yêu cầu'],
      ['requireTime', 'Thời gian cần thu hồi'],
      ['isConfirmed', 'Đã xác nhận'],
    ],
    filters: [{ key: 'isConfirmed', label: 'Đã xác nhận', options: yesNoOptions }],
    canCreate: (role) => ['equipment-user', 'manager'].includes(role),
    canEdit: (role) => ['equipment-user', 'manager'].includes(role),
    canDelete: (role) => ['equipment-user', 'manager'].includes(role),
    confirm: (id) => retrievalRequestsApi.confirm(id),
    fields: (options) => [
      { name: 'deviceId', label: 'Thiết bị', type: 'select', required: true, valueAsNumber: true, options: options.returnDevices },
      { name: 'requiredTime', label: 'Thời gian cần thu hồi', type: 'datetime-local', required: true },
    ],
    editFields: () => [
      { name: 'requiredTime', label: 'Thời gian cần thu hồi', type: 'datetime-local' },
      { name: 'handoverId', label: 'Mã biên bản bàn giao (tùy chọn)', type: 'number', min: 1, optional: true },
    ],
  },
  handovers: {
    title: 'Biên bản bàn giao',
    description: 'Tạo, cập nhật, hủy và xác nhận biên bản bàn giao thiết bị.',
    api: handoverRequestsApi,
    columns: [
      ['device', 'Thiết bị'],
      ['deliverId', 'Người giao'],
      ['receiverId', 'Người nhận'],
      ['type', 'Loại'],
      ['isHandoverd', 'Đã bàn giao'],
    ],
    filters: [
      { key: 'isHandoverd', label: 'Đã bàn giao', options: yesNoOptions },
      { key: 'type', label: 'Loại biên bản', options: HANDOVER_TYPES },
    ],
    canCreate: () => true,
    canEdit: () => true,
    canDelete: () => true,
    confirm: async (id, _status, record) => {
      const handover = await handoverRequestsApi.detail(id)
      const updatedAt = new Date(handover?.updatedAt ?? record?.updatedAt)
      if (Number.isNaN(updatedAt.getTime())) {
        throw new Error('Biên bản chưa có thời gian cập nhật hợp lệ. Vui lòng tải lại danh sách rồi thử lại.')
      }
      return handoverRequestsApi.confirm(id, { updatedAt: updatedAt.toISOString() })
    },
    fields: (options) => [
      { name: 'deviceId', label: 'Thiết bị', type: 'select', required: true, valueAsNumber: true, options: options.devices },
      { name: 'deliverId', label: 'Mã nhân viên giao', type: 'select', required: true, valueAsNumber: true, options: options.employees },
      { name: 'receiverId', label: 'Mã nhân viên nhận', type: 'select', required: true, valueAsNumber: true, options: options.employees },
      { name: 'type', label: 'Loại biên bản', type: 'select', required: true, options: options.handoverTypes },
      { name: 'taskId', label: 'Mã task (tùy chọn)', type: 'number', min: 1, optional: true },
    ],
    editFields: (options) => [
      { name: 'deliverId', label: 'Mã nhân viên giao', type: 'select', valueAsNumber: true, optional: true, options: options.employees },
      { name: 'receiverId', label: 'Mã nhân viên nhận', type: 'select', valueAsNumber: true, optional: true, options: options.employees },
      { name: 'type', label: 'Loại biên bản', type: 'select', optional: true, options: options.handoverTypes },
      { name: 'handoveredAt', label: 'Thời điểm bàn giao', type: 'datetime-local' },
    ],
  },
  disposals: {
    title: 'Hồ sơ thanh lý',
    description: 'Tra cứu hồ sơ thanh lý và tạo hồ sơ mới cho thiết bị.',
    api: deviceDisposalsApi,
    columns: [
      ['deviceCode', 'Thiết bị'],
      ['disposalDate', 'Ngày thanh lý'],
      ['disposalValue', 'Giá trị'],
      ['reason', 'Lý do'],
    ],
    filters: [
      { key: 'from', label: 'Ngày thanh lý từ', type: 'date' },
      { key: 'to', label: 'Ngày thanh lý đến', type: 'date' },
      { key: 'above', label: 'Giá trị từ', type: 'number', min: 0, step: '0.01' },
      { key: 'below', label: 'Giá trị đến', type: 'number', min: 0, step: '0.01' },
      { key: 'userId', label: 'Người tạo', type: 'searchable', optionsKey: 'employees' },
    ],
    canCreate: (role) => ['admin', 'manager'].includes(role),
    canEdit: () => false,
    canDelete: () => false,
    fields: (options) => [
      { name: 'deviceId', label: 'Thiết bị', type: 'select', searchable: true, placeholder: 'Nhập mã hoặc tên thiết bị', required: true, valueAsNumber: true, options: options.disposalDevices },
      { name: 'disposalDate', label: 'Ngày thanh lý', type: 'date', required: true },
      { name: 'disposalValue', label: 'Giá trị thanh lý', type: 'number', min: 0, step: '0.01', required: true, valueAsString: true },
      { name: 'reason', label: 'Lý do', type: 'textarea' },
    ],
  },
}

function getInitialFieldValue(record, field) {
  if (!record) return ''
  if (field.name === 'categoryId') return record.categoryId ?? record.category?.id ?? ''
  if (field.name === 'requiredTime') return record.requiredTime ?? record.requireTime ?? ''
  return record[field.name] ?? ''
}

function getNestedValue(record, path) {
  return path.split('.').reduce((value, key) => value?.[key], record)
}

function formatValue(value) {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  if (typeof value === 'object') {
    return [value.code, value.name ?? value.fullname ?? value.username ?? value.title]
      .filter(Boolean)
      .join(' — ') || '—'
  }
  return String(value)
}

function getEmployeeLabel(employee) {
  const user = employee?.user ?? employee
  const username = user?.username
  const name = user?.fullname ?? user?.fullName ?? user?.name
  return [username, name].filter(Boolean).join(' — ') || '—'
}

function getColumnValue(record, path, referenceData) {
  const value = getNestedValue(record, path)
  if (path === 'employeeId' || path === 'creatorId' || path === 'deliverId' || path === 'receiverId') {
    const employee = referenceData.employees.find((item) => (
      Number(item.employee?.id ?? item.employeeId ?? item.id) === Number(value)
      || Number(item.user?.id) === Number(value)
    ))
    return employee ? getEmployeeLabel(employee) : record[path.replace('Id', '')]?.fullname ?? '—'
  }
  if (path === 'category') {
    const category = value ?? referenceData.categories.find((item) => Number(item.id) === Number(record.categoryId))
    return category ? [category.code, category.name].filter(Boolean).join(' — ') : '—'
  }
  if (path === 'device') {
    const device = value ?? referenceData.devices.find((item) => Number(item.id) === Number(record.deviceId))
    return device ? [device.code, device.model ?? device.name].filter(Boolean).join(' — ') : '—'
  }
  return value
}

function getRecordSummary(record, section, referenceData) {
  if (section === 'assignmentRequests') return getColumnValue(record, 'category', referenceData)
  if (section === 'assignments') {
    return [getColumnValue(record, 'device', referenceData), getColumnValue(record, 'employeeId', referenceData)]
      .filter((value) => value !== '—')
      .join(' · ')
  }
  if (section === 'retrievalRequests' || section === 'handovers') return getColumnValue(record, 'device', referenceData)
  if (section === 'disposals') return record.deviceCode || record.reason || ''
  return record.code || record.name || record.reason || ''
}

function inputDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function buildQuery(page, filters, showAllAssignments) {
  const params = new URLSearchParams({ page: String(page), limit: String(PAGE_LIMIT) })
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== '') params.set(key, value)
  })
  if (showAllAssignments) params.set('me', 'false')
  return `?${params.toString()}`
}

function getRoleId(role) {
  return typeof role === 'string' ? role : role?.id
}

async function fetchAllPages(fetchPage, label) {
  const results = []
  let page = 1
  let total = 0
  do {
    const response = await fetchPage(`?page=${page}&limit=100`)
    if (!Array.isArray(response?.items) || !Number.isFinite(Number(response.total))) {
      throw new Error(`Dữ liệu ${label} trả về không đúng định dạng.`)
    }
    results.push(...response.items)
    total = Number(response.total)
    if (results.length >= total) break
    if (!response.items.length) throw new Error(`Không thể tải đủ danh sách ${label}.`)
    page += 1
  } while (results.length < total)
  return results
}

function buildOptions(referenceData, roleId) {
  const disposalDevices = referenceData.devices
    .slice()
    .sort((left, right) => Number(right.state === 'awaiting_disposed') - Number(left.state === 'awaiting_disposed'))
    .map((item) => {
      const awaitingDisposal = item.state === 'awaiting_disposed'
      const label = [item.code, item.model ?? item.name].filter(Boolean).join(' — ') || 'Thiết bị'
      return {
        value: item.id,
        label: awaitingDisposal ? `${label} — Chờ thanh lý` : label,
        searchText: `${item.code ?? ''} ${item.model ?? item.name ?? ''}`,
        ...(awaitingDisposal ? { className: 'searchable-select__option--danger' } : {}),
      }
    })
  return {
    devices: referenceData.devices.map((item) => ({
      value: item.id,
      label: [item.code, item.model ?? item.name].filter(Boolean).join(' — ') || 'Thiết bị',
      searchText: `${item.code ?? ''} ${item.model ?? item.name ?? ''}`,
    })),
    disposalDevices,
    returnDevices: referenceData.returnDevices.map((item) => ({
      value: item.id,
      label: [item.code, item.model ?? item.name].filter(Boolean).join(' — ') || 'Thiết bị',
      searchText: `${item.code ?? ''} ${item.model ?? item.name ?? ''}`,
    })),
    employees: referenceData.employees.map((item) => {
      const user = item.user ?? item
      const employeeId = item.employee?.id ?? item.employeeId ?? item.id
      const employeeCode = String(user.username ?? '')
      const employeeCodeDigits = employeeCode.match(/\d+/)?.[0] ?? ''
      return {
        value: employeeId,
        label: [user.username, user.fullname ?? user.fullName ?? user.name ?? user.email].filter(Boolean).join(' — ') || 'Nhân viên',
        searchText: `${employeeCode} ${employeeCodeDigits} ${employeeId}`,
      }
    }),
    categories: referenceData.categories.map((item) => ({ value: item.id, label: [item.code, item.name].filter(Boolean).join(' — ') || 'Danh mục' })),
    handoverTypes: roleId === 'equipment-user'
      ? HANDOVER_TYPES.filter((type) => type.value !== 'retrieve')
      : HANDOVER_TYPES,
  }
}

function getFormFields(resource, options, mode) {
  const createFields = resource.fields(options)
  if (mode === 'edit' && resource.editFields) return resource.editFields(options)
  return createFields.filter((field) => {
    if (mode !== 'edit') return true
    return !['deviceId', 'employeeId', 'taskId'].includes(field.name)
  })
}

function buildPayload(formData, fields) {
  const payload = {}
  fields.forEach((field) => {
    let value = formData.get(field.name)
    if (value === '' || value === null) return
    if ((field.type === 'number' || field.valueAsNumber) && !field.valueAsString) value = Number(value)
    if (field.type === 'datetime-local') value = new Date(value).toISOString()
    payload[field.name] = value
  })
  return payload
}

export default function DeviceOperationsPage({ role }) {
  const filterPanel = useFilterPanel()
  const location = useLocation()
  const navigate = useNavigate()
  const initialHandoverPrefill = location.state?.createHandover
  const roleId = getRoleId(role)
  const isManager = ['admin', 'manager'].includes(roleId)
  const visibleSections = useMemo(() => Object.entries(resourceDefinitions)
    .filter(([key]) => {
      if (key === 'disposals') return isManager
      if (roleId === 'equipment-user') return ['assignmentRequests', 'retrievalRequests', 'handovers'].includes(key)
      if (roleId === 'technician') return key === 'handovers'
      return true
    }), [isManager, roleId])
  const canManageImages = isManager
  const availableSections = useMemo(() => [
    ...visibleSections.map(([key]) => key),
    ...(canManageImages ? ['images'] : []),
  ], [canManageImages, visibleSections])
  const [activeSection, setActiveSection] = useState(() => {
    if (initialHandoverPrefill) return 'handovers'
    if (roleId === 'equipment-user') return 'assignmentRequests'
    if (roleId === 'technician') return 'handovers'
    return 'assignments'
  })
  const [page, setPage] = useState(1)
  const [filterValues, setFilterValues] = useState({})
  const [appliedFilterValues, setAppliedFilterValues] = useState({})
  const [records, setRecords] = useState([])
  const [total, setTotal] = useState(0)
  const [loadedListQuery, setLoadedListQuery] = useState('')
  const [listError, setListError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [referenceData, setReferenceData] = useState({ devices: [], returnDevices: [], employees: [], categories: [] })
  const [referenceLoading, setReferenceLoading] = useState(true)
  const [referenceErrors, setReferenceErrors] = useState([])
  const [modal, setModal] = useState(() => (
    initialHandoverPrefill ? { mode: 'create', record: initialHandoverPrefill } : null
  ))
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [imageDeviceId, setImageDeviceId] = useState('')
  const [imageDevice, setImageDevice] = useState(null)
  const [imageLoading, setImageLoading] = useState(false)
  const [imageError, setImageError] = useState(null)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageMessage, setImageMessage] = useState(null)
  const [pendingImage, setPendingImage] = useState(null)
  const imageUploadForm = useRef(null)
  const cameraImageInput = useRef(null)
  const [sort, setSort] = useState({ path: null, direction: 'asc' })

  const currentResource = resourceDefinitions[activeSection]
  const isReturnRequestForEmployee = roleId === 'equipment-user' && activeSection === 'retrievalRequests'
  const currentTitle = isReturnRequestForEmployee ? 'Yêu cầu trả thiết bị' : currentResource?.title
  const currentDescription = isReturnRequestForEmployee
    ? 'Gửi yêu cầu trả thiết bị đang được giao cho bạn và theo dõi xác nhận.'
    : currentResource?.description
  const currentColumns = isReturnRequestForEmployee
    ? currentResource.columns.map(([path, label]) => [path, path === 'requireTime' ? 'Thời gian cần trả' : label])
    : currentResource?.columns ?? []
  const sortedRecords = useMemo(() => {
    if (!sort.path) return records
    return [...records].sort((leftRecord, rightRecord) => {
      const left = getColumnValue(leftRecord, sort.path, referenceData)
      const right = getColumnValue(rightRecord, sort.path, referenceData)
      if (left == null && right == null) return 0
      if (left == null) return 1
      if (right == null) return -1
      const comparison = typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(formatValue(left)).localeCompare(String(formatValue(right)), 'vi', { numeric: true, sensitivity: 'base' })
      return sort.direction === 'asc' ? comparison : -comparison
    })
  }, [records, referenceData, sort])
  const options = useMemo(() => buildOptions(referenceData, roleId), [referenceData, roleId])
  const activeFilters = filterValues[activeSection] ?? {}
  const activeAppliedFilters = appliedFilterValues[activeSection] ?? {}
  const pageCount = Math.max(1, Math.ceil(total / PAGE_LIMIT))
  const listQuery = buildQuery(page, activeAppliedFilters, activeSection === 'assignments' && isManager)
  const listRequestKey = `${activeSection}${listQuery}:${reloadKey}`
  const listLoading = Boolean(currentResource) && loadedListQuery !== listRequestKey
  const refresh = useCallback(() => setReloadKey((value) => value + 1), [])

  useEffect(() => {
    if (!availableSections.includes(activeSection)) {
      setActiveSection(availableSections[0] ?? '')
      setPage(1)
      setModal(null)
    }
  }, [activeSection, availableSections])

  useEffect(() => {
    let active = true
    Promise.allSettled([
      fetchAllPages(getEquipment, 'thiết bị'),
      fetchAllPages(getEmployees, 'nhân viên'),
      fetchAllPages(getDeviceCategories, 'danh mục thiết bị'),
      ['equipment-user', 'manager'].includes(roleId)
        ? fetchAllPages((query) => deviceEmployeeAssignmentsApi.list(query), 'thiết bị đang được giao')
        : Promise.resolve([]),
    ]).then((results) => {
      if (!active) return
      const labels = ['thiết bị', 'nhân viên', 'danh mục', 'thiết bị đang được giao']
      const loaded = { devices: [], returnDevices: [], employees: [], categories: [] }
      const errors = []
      const keys = ['devices', 'employees', 'categories', 'returnDevices']
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          loaded[keys[index]] = index === 3 ? result.value.map((assignment) => assignment.device).filter(Boolean) : result.value
        } else errors.push(`${labels[index]}: ${result.reason?.message ?? 'Không thể tải dữ liệu.'}`)
      })
      setReferenceData(loaded)
      setReferenceErrors(errors)
    }).finally(() => active && setReferenceLoading(false))
    return () => { active = false }
  }, [roleId])

  useEffect(() => {
    const prefill = location.state?.createHandover
    if (!prefill || referenceLoading) return
    navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate, referenceLoading])

  useEffect(() => {
    if (!currentResource) return undefined
    let active = true
    currentResource.api.list(listQuery)
      .then((response) => {
        if (!active) return
        if (Array.isArray(response)) {
          setRecords(response)
          setTotal(response.length)
          return
        }
        if (!Array.isArray(response?.items) || !Number.isFinite(Number(response.total))) {
          throw new Error('Dữ liệu danh sách trả về không đúng định dạng (thiếu items hoặc total).')
        }
        setRecords(response.items)
        setTotal(Number(response.total))
      })
      .catch((error) => active && setListError({ key: listRequestKey, error }))
      .finally(() => active && setLoadedListQuery(listRequestKey))
    return () => { active = false }
  }, [currentResource, listQuery, listRequestKey, reloadKey])

  function chooseSection(section) {
    setActiveSection(section)
    setPage(1)
    setModal(null)
    setActionError(null)
  }

  function updateFilter(key, value) {
    setFilterValues((current) => ({
      ...current,
      [activeSection]: { ...(current[activeSection] ?? {}), [key]: value },
    }))
  }

  function applyFilters() {
    setAppliedFilterValues((current) => ({
      ...current,
      [activeSection]: { ...(filterValues[activeSection] ?? {}) },
    }))
    setPage(1)
  }

  function clearFilters() {
    setFilterValues((current) => ({ ...current, [activeSection]: {} }))
    setAppliedFilterValues((current) => ({ ...current, [activeSection]: {} }))
    setPage(1)
  }

  async function openDetail(record) {
    setModal({ mode: 'detail', record })
    setDetailError(null)
    setDetailLoading(true)
    try {
      const detail = await currentResource.api.detail(record.id)
      setModal({ mode: 'detail', record: detail })
    } catch (error) {
      setDetailError(error)
    } finally {
      setDetailLoading(false)
    }
  }

  async function runAction(action, id, payload, successMessage) {
    setActionError(null)
    try {
      await action(id, payload)
      setModal(null)
      refresh()
    } catch (error) {
      setActionError(error?.message ?? successMessage ?? 'Thao tác không thành công.')
    }
  }

  async function handleFormSubmit(event) {
    event.preventDefault()
    const fields = getFormFields(currentResource, options, modal.mode)
    const payload = buildPayload(new FormData(event.currentTarget), fields)
    setSubmitting(true)
    setActionError(null)
    try {
      if (modal.mode === 'edit') await currentResource.api.update(modal.record.id, payload)
      else await currentResource.api.create(payload)
      setModal(null)
      refresh()
    } catch (error) {
      setActionError(error?.message ?? 'Không thể lưu dữ liệu.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(record) {
    if (!window.confirm(`Bạn có chắc muốn hủy hoặc xóa ${currentTitle.toLocaleLowerCase('vi')} này?`)) return
    await runAction(currentResource.api.remove, record.id, undefined, 'Đã xóa bản ghi.')
  }

  async function handleConfirm(record, status) {
    const confirmAction = currentResource.confirm
    if (!confirmAction) return
    if (!window.confirm(`Xác nhận thao tác với ${currentTitle.toLocaleLowerCase('vi')} này?`)) return
    setActionError(null)
    try {
      await confirmAction(record.id, status, record)
      setModal(null)
      refresh()
    } catch (error) {
      setActionError(error?.message ?? 'Không thể xác nhận bản ghi.')
    }
  }

  function openReturnForm(record) {
    setActionError(null)
    setModal({
      mode: 'return',
      record,
      fields: [
        { name: 'returnedAt', label: 'Thời điểm nhận trả', type: 'datetime-local', required: true },
        { name: 'newState', label: 'Trạng thái thiết bị sau khi trả', type: 'select', options: [{ value: '', label: 'Không đổi trạng thái' }, ...deviceStateOptions] },
      ],
    })
  }

  async function handleReturnSubmit(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const payload = { returnedAt: new Date(formData.get('returnedAt')).toISOString() }
    const newState = formData.get('newState')
    if (newState) payload.newState = newState
    setSubmitting(true)
    setActionError(null)
    try {
      await deviceEmployeeAssignmentsApi.returnDevice(modal.record.id, payload)
      setModal(null)
      refresh()
    } catch (error) {
      setActionError(error?.message ?? 'Không thể ghi nhận hoàn trả.')
    } finally {
      setSubmitting(false)
    }
  }

  async function loadImageDevice() {
    if (!imageDeviceId) {
      setImageError('Vui lòng chọn thiết bị trước.')
      return
    }
    setImageLoading(true)
    setImageError(null)
    try {
      const result = await getEquipmentById(imageDeviceId)
      setImageDevice(result)
    } catch (error) {
      setImageError(error?.message ?? 'Không thể tải thông tin thiết bị.')
    } finally {
      setImageLoading(false)
    }
  }

  async function uploadSelectedImage(file, form) {
    if (!imageDeviceId) {
      setImageError('Vui lòng chọn thiết bị trước.')
      return
    }
    const validationError = getImageUploadError(file)
    if (validationError) {
      setImageError(validationError)
      return
    }
    setImageBusy(true)
    setImageError(null)
    setImageMessage(null)
    try {
      const ticket = await requestDeviceImageUpload(imageDeviceId, {
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      })
      if (!ticket?.imageId) {
        throw new Error('Không thể xác nhận ảnh đã tải lên. Vui lòng thử lại.')
      }
      if (ticket.maxBytes && file.size > Number(ticket.maxBytes)) {
        throw new Error(`Ảnh vượt quá giới hạn ${Math.round(Number(ticket.maxBytes) / 1024 / 1024)} MB.`)
      }
      await uploadDeviceImage(ticket, file)
      setPendingImage({ deviceId: imageDeviceId, imageId: ticket.imageId })
      await confirmDeviceImageUpload(imageDeviceId, ticket.imageId)
      setPendingImage(null)
      setImageMessage('Ảnh đã tải lên và được xác nhận.')
      form?.reset()
      await loadImageDevice()
    } catch (error) {
      setImageError(error?.message ?? 'Không thể tải ảnh lên.')
    } finally {
      setImageBusy(false)
    }
  }

  async function handleImageUpload(event) {
    event.preventDefault()
    const form = event.currentTarget
    const file = new FormData(form).get('imageFile')
    await uploadSelectedImage(file, form)
  }

  async function handleCameraImageSelection(event) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    await uploadSelectedImage(file, imageUploadForm.current)
  }

  async function confirmPendingImage() {
    if (!pendingImage) return
    setImageBusy(true)
    setImageError(null)
    try {
      await confirmDeviceImageUpload(pendingImage.deviceId, pendingImage.imageId)
      setPendingImage(null)
      setImageMessage('Ảnh đã được xác nhận.')
      await loadImageDevice()
    } catch (error) {
      setImageError(error?.message ?? 'Không thể xác nhận ảnh.')
    } finally {
      setImageBusy(false)
    }
  }

  async function removeImage(image) {
    if (!window.confirm(`Gỡ ảnh "${image.fileName || 'thiết bị'}" khỏi thiết bị?`)) return
    setImageBusy(true)
    setImageError(null)
    try {
      await deleteDeviceImage(imageDeviceId, image.id)
      setImageMessage('Đã gỡ ảnh khỏi thiết bị.')
      await loadImageDevice()
    } catch (error) {
      setImageError(error?.message ?? 'Không thể gỡ ảnh.')
    } finally {
      setImageBusy(false)
    }
  }

  const canCreate = currentResource?.canCreate(roleId) ?? false
  const canUpdate = currentResource?.canEdit(roleId) ?? false
  const canDelete = currentResource?.canDelete(roleId) ?? false
  const visibleListError = listError?.key === listRequestKey ? listError.error : null
  const activeFields = modal && ['create', 'edit'].includes(modal.mode)
    ? getFormFields(currentResource, options, modal.mode).map((field) => (
      isReturnRequestForEmployee && field.name === 'requiredTime'
        ? { ...field, label: 'Thời gian cần trả' }
        : field
    ))
    : modal?.mode === 'return' ? modal.fields : []

  return (
    <section className="device-operations-page">
      <header className="device-operations__heading">
        <div>
          <h1>Vận hành thiết bị</h1>
          {roleId === 'technician' ? (
            <p className="page-description">Tạo biên bản bàn giao tại đây; gửi yêu cầu thanh lý trong Task đang được giao. <Link to="/technician/work-orders">Mở danh sách Task</Link></p>
          ) : roleId !== 'equipment-user' ? (
            <p className="page-description">Quản lý cấp phát, yêu cầu trả, bàn giao, thanh lý và hình ảnh thiết bị.</p>
          ) : null}
        </div>
        <button className="button button--secondary" type="button" onClick={refresh} disabled={listLoading}>
          <RefreshCw size={15} /> Làm mới
        </button>
      </header>

      <nav className="device-operations__tabs" aria-label="Nhóm thao tác thiết bị">
        {visibleSections.map(([key, resource]) => (
          <button
            className={activeSection === key ? 'is-active' : ''}
            key={key}
            type="button"
            onClick={() => chooseSection(key)}
          >
            {roleId === 'equipment-user' && key === 'retrievalRequests' ? 'Yêu cầu trả thiết bị' : resource.title}
          </button>
        ))}
        {canManageImages && (
          <button className={activeSection === 'images' ? 'is-active' : ''} type="button" onClick={() => chooseSection('images')}>
            Hình ảnh
          </button>
        )}
      </nav>

      {activeSection === 'images' ? (
        <section className="device-operations__panel">
          {canManageImages && (
            <>
              <div className="device-operations__panel-heading">
                <div><h2>Ảnh thiết bị</h2><p>Tải ảnh lên, xác nhận hoặc gỡ ảnh thiết bị.</p></div>
              </div>
              <div className="device-operations__image-toolbar">
                <label className="device-operations__field">
                  <FieldTitle required>Thiết bị</FieldTitle>
                  <SearchableSelect
                    className="device-operations__image-device-select"
                    maxOptionsHeight={300}
                    onChange={(value) => {
                      setImageDeviceId(value)
                      setImageDevice(null)
                      setImageError(null)
                    }}
                    options={options.devices}
                    placeholder="Nhập mã hoặc tên thiết bị"
                    portalOptions
                    value={imageDeviceId}
                  />
                </label>
                <button className="button button--secondary" type="button" onClick={loadImageDevice} disabled={!imageDeviceId || imageLoading}>
                  <Eye size={15} /> Tải danh sách ảnh
                </button>
              </div>
              {referenceLoading && <p className="device-operations__hint">Đang tải danh sách thiết bị…</p>}
              {referenceErrors.map((error) => <p className="device-operations__error" key={error}>{error}</p>)}
              <form className="device-operations__upload" onSubmit={handleImageUpload} ref={imageUploadForm}>
                <label className="device-operations__field">
                  <FieldTitle required>Chọn ảnh</FieldTitle>
                  <input type="file" name="imageFile" accept={IMAGE_UPLOAD_ACCEPT} required disabled={!imageDeviceId || imageBusy} />
                </label>
                <button className="button button--primary" type="submit" disabled={!imageDeviceId || imageBusy}>
                  <Upload size={15} /> {imageBusy ? 'Đang xử lý…' : 'Tải ảnh lên'}
                </button>
                <button className="button button--secondary" type="button" onClick={() => cameraImageInput.current?.click()} disabled={!imageDeviceId || imageBusy}>
                  <Camera size={15} /> Chụp ảnh
                </button>
              </form>
              <input
                accept={IMAGE_UPLOAD_ACCEPT}
                capture="environment"
                disabled={!imageDeviceId || imageBusy}
                hidden
                onChange={handleCameraImageSelection}
                ref={cameraImageInput}
                type="file"
              />
              <p className="device-operations__hint">Hỗ trợ JPG, PNG, WEBP; tối đa 5 MB mỗi ảnh. Mỗi lần tải lên một ảnh.</p>
              {pendingImage && (
                <div className="device-operations__notice">
                  Ảnh đã tải lên nhưng chưa được xác nhận.
                  <button className="button button--secondary" type="button" onClick={confirmPendingImage} disabled={imageBusy}>Thử xác nhận lại</button>
                </div>
              )}
              {imageError && <p className="device-operations__error" role="alert">{imageError}</p>}
              {imageMessage && <p className="device-operations__success" role="status">{imageMessage}</p>}
              {imageLoading && <p className="device-operations__hint">Đang tải ảnh…</p>}
              {imageDevice && (
                <div className="device-operations__image-grid">
                  {(imageDevice.images ?? []).length ? imageDevice.images.map((image) => (
                    <article className="device-operations__image-card" key={image.id}>
                      {image.url ? <ImageThumbnail alt={image.fileName ?? 'Ảnh thiết bị'} src={image.url} /> : <span className="device-operations__image-placeholder"><ImagePlus size={22} /></span>}
                      <div><strong>{image.fileName ?? 'Ảnh thiết bị'}</strong><small>{image.mimeType ?? 'Loại tệp không xác định'}</small></div>
                      <button className="device-operations__icon-button is-danger" type="button" aria-label={`Gỡ ảnh ${image.fileName ?? 'thiết bị'}`} onClick={() => removeImage(image)} disabled={imageBusy}>
                        <Trash2 size={16} />
                      </button>
                    </article>
                  )) : <p className="device-operations__empty">Thiết bị này chưa có ảnh.</p>}
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <section className="device-operations__panel">
          <div className="device-operations__panel-heading">
            <div><h2>{currentTitle}</h2>{roleId !== 'equipment-user' && <p>{currentDescription}</p>}</div>
            <div className="device-operations__panel-heading-actions">
              <FilterPanelToggle panel={filterPanel} />
              {canCreate && (
                <button className="button button--primary" type="button" onClick={() => {
                  setActionError(null)
                  setModal({ mode: 'create' })
                }}>
                  <Plus size={16} /> Tạo mới
                </button>
              )}
            </div>
          </div>

          <FilterPanel className="device-operations__filter-panel" panel={filterPanel}>
          <div className="device-operations__toolbar">
            {currentResource.filters.map((filter) => {
              const filterType = filter.type ?? 'select'
              const filterOptions = filter.options ?? options[filter.optionsKey] ?? []
              const clearKind = filterType === 'date'
                ? 'date'
                : ['select', 'searchable'].includes(filterType) ? 'select' : 'input'
              return (
                <label className="device-operations__field device-operations__filter" key={filter.key}>
                  <FieldTitle optional>{filter.label}</FieldTitle>
                  <ClearableFilter
                    kind={clearKind}
                    label={filter.label.toLowerCase()}
                    onClear={() => updateFilter(filter.key, '')}
                    value={activeFilters[filter.key] ?? ''}
                  >
                    {filterType === 'searchable' ? (
                      <SearchableSelect
                        onChange={(value) => updateFilter(filter.key, value)}
                        options={[
                          { value: '', label: filter.emptyLabel ?? 'Tất cả' },
                          ...filterOptions,
                        ]}
                        placeholder={filter.placeholder ?? 'Tất cả'}
                        value={activeFilters[filter.key] ?? ''}
                      />
                    ) : filterType === 'select' ? (
                      <span className="device-operations__select-wrap">
                        <select
                          value={activeFilters[filter.key] ?? ''}
                          onChange={(event) => updateFilter(filter.key, event.target.value)}
                        >
                          <option value="">Tất cả</option>
                          {filterOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                        <ChevronDown size={14} />
                      </span>
                    ) : (
                      <input
                        min={filter.min}
                        onChange={(event) => updateFilter(filter.key, event.target.value)}
                        step={filter.step}
                        type={filterType}
                        value={activeFilters[filter.key] ?? ''}
                      />
                    )}
                  </ClearableFilter>
                </label>
              )
            })}
            <div className="device-operations__filter-actions">
              <button className="button button--primary" type="button" onClick={applyFilters}>Lọc</button>
              {(activeSection === 'disposals' || Object.values(activeFilters).some(Boolean)) && (
                <button className="device-operations__clear-filter" type="button" onClick={clearFilters}>Xóa lọc</button>
              )}
            </div>
          </div>
          </FilterPanel>

          {visibleListError && <div className="device-operations__error-box" role="alert">
            <span>{visibleListError.message ?? 'Không thể tải danh sách.'}</span>
            <button type="button" onClick={refresh}>Thử lại</button>
          </div>}
          {actionError && <div className="device-operations__error-box" role="alert">{actionError}</div>}
          {referenceErrors.length > 0 && canCreate && <div className="device-operations__notice">
            Một số danh sách chọn không tải được; các thao tác cần dữ liệu đó có thể chưa dùng được.
            {referenceErrors.map((error) => <span key={error}>{error}</span>)}
          </div>}

          <div className="device-operations__table-wrap">
            <table className="device-operations__table">
              <thead><tr>
                {currentColumns.map(([path, label]) => (
                  <th key={label}>
                    <button className="device-operations__sort" onClick={() => setSort((current) => ({
                      path,
                      direction: current.path === path && current.direction === 'asc' ? 'desc' : 'asc',
                    }))} type="button">
                      {label}
                      {sort.path !== path ? <ArrowUpDown size={12} /> : sort.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                    </button>
                  </th>
                ))}
                <th className="device-operations__actions-heading">Thao tác</th>
              </tr></thead>
              <tbody>
                {listLoading && <tr><td className="device-operations__empty" colSpan={currentColumns.length + 1}>Đang tải dữ liệu…</td></tr>}
                {!listLoading && !visibleListError && records.length === 0 && <tr><td className="device-operations__empty" colSpan={currentColumns.length + 1}>Không tìm thấy bản ghi phù hợp.</td></tr>}
                {!listLoading && !visibleListError && sortedRecords.map((record) => (
                  <tr key={record.id}>
                    {currentColumns.map(([path, label]) => <td key={label}>{formatValue(getColumnValue(record, path, referenceData))}</td>)}
                    <td className="device-operations__actions">
                      <button type="button" title="Chi tiết" aria-label="Chi tiết bản ghi" onClick={() => openDetail(record)}><Eye size={15} /></button>
                      {activeSection === 'assignments' && isManager && !record.isReturned && (
                        <button type="button" title="Ghi nhận trả" aria-label="Ghi nhận trả thiết bị" onClick={() => openReturnForm(record)}><RotateCcw size={15} /></button>
                      )}
                      {canUpdate && <button type="button" title="Cập nhật" aria-label="Cập nhật bản ghi" onClick={() => openDetail(record)}><Pencil size={15} /></button>}
                      {currentResource.confirm && activeSection === 'assignmentRequests' && isManager && record.status === 'pending' && (
                        <>
                          <button type="button" title="Duyệt" aria-label="Duyệt yêu cầu" onClick={() => handleConfirm(record, 'approved')}><Check size={15} /></button>
                          <button className="is-danger" type="button" title="Từ chối" aria-label="Từ chối yêu cầu" onClick={() => handleConfirm(record, 'rejected')}><X size={15} /></button>
                        </>
                      )}
                      {currentResource.confirm && activeSection !== 'assignmentRequests' && !record.isConfirmed && !record.isHandoverd && (
                        <button type="button" title="Xác nhận" aria-label="Xác nhận bản ghi" onClick={() => handleConfirm(record)}><Check size={15} /></button>
                      )}
                      {canDelete && <button className="is-danger" type="button" title="Hủy" aria-label="Hủy bản ghi" onClick={() => handleDelete(record)}><Trash2 size={15} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="device-operations__pagination">
            <span>{total ? `Hiển thị ${(page - 1) * PAGE_LIMIT + 1}–${Math.min(page * PAGE_LIMIT, total)} trên ${total}` : '0 bản ghi'}</span>
            <div>
              <button className="button button--secondary" type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || listLoading}><ArrowLeft size={14} /> Trước</button>
              <span>Trang {page} / {pageCount}</span>
              <button className="button button--secondary" type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount || listLoading}>Sau <ArrowRight size={14} /></button>
            </div>
          </footer>
        </section>
      )}

      {modal && (!referenceLoading || modal.mode !== 'create') && (
        <div className="device-operations__backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setModal(null)
        }}>
          <section className="device-operations__dialog" role="dialog" aria-modal="true" aria-labelledby="device-operation-dialog-title">
            <header>
              <div>
                <p className="eyebrow">{modal.mode === 'detail' ? 'CHI TIẾT BẢN GHI' : modal.mode === 'edit' ? 'CẬP NHẬT' : modal.mode === 'return' ? 'HOÀN TRẢ THIẾT BỊ' : 'TẠO MỚI'}</p>
                <h2 id="device-operation-dialog-title">{modal.mode === 'return' ? 'Ghi nhận trả thiết bị' : modal.mode === 'detail' || modal.mode === 'edit' ? [currentTitle, getRecordSummary(modal.record, activeSection, referenceData)].filter((value) => value && value !== '—').join(' · ') : currentTitle}</h2>
              </div>
              <button className="device-operations__icon-button" type="button" aria-label="Đóng" onClick={() => setModal(null)}><X size={18} /></button>
            </header>
            {detailLoading && <p className="device-operations__hint">Đang tải chi tiết…</p>}
            {detailError && <p className="device-operations__error" role="alert">{detailError.message}</p>}
            {modal.mode === 'detail' && !detailLoading && (
              <>
                <dl className="device-operations__details">
                  {Object.entries(modal.record).filter(([key]) => !/(^id$|Id$|_id$)/i.test(key)).map(([key, value]) => (
                    <div key={key}><dt>{detailLabels[key] ?? key}</dt><dd>{formatValue(value)}</dd></div>
                  ))}
                </dl>
                <div className="device-operations__dialog-actions">
                  {canUpdate && <button className="button button--secondary" type="button" onClick={() => {
                    setActionError(null)
                    setModal({ ...modal, mode: 'edit' })
                  }}><Pencil size={15} /> Cập nhật</button>}
                  {currentResource.confirm && activeSection !== 'assignmentRequests' && !modal.record.isConfirmed && !modal.record.isHandoverd && (
                    <button className="button button--primary" type="button" onClick={() => handleConfirm(modal.record)}><Check size={15} /> Xác nhận</button>
                  )}
                  {currentResource.confirm && activeSection === 'assignmentRequests' && isManager && modal.record.status === 'pending' && (
                    <>
                      <button className="button button--primary" type="button" onClick={() => handleConfirm(modal.record, 'approved')}><Check size={15} /> Duyệt</button>
                      <button className="button button--secondary" type="button" onClick={() => handleConfirm(modal.record, 'rejected')}>Từ chối</button>
                    </>
                  )}
                </div>
              </>
            )}
            {['create', 'edit', 'return'].includes(modal.mode) && (
              <form className="device-operations__form" onSubmit={modal.mode === 'return' ? handleReturnSubmit : handleFormSubmit}>
                <div className="device-operations__form-grid">
                  {activeFields.map((field) => {
                    const value = getInitialFieldValue(modal.record, field)
                    const inputValue = field.type === 'datetime-local' ? inputDateTime(value) : value ?? ''
                    return (
                      <label className={`device-operations__field ${field.type === 'textarea' ? 'is-wide' : ''}`} key={field.name}>
                        <FieldTitle required={field.required} optional={field.optional || !field.required}>{field.label}</FieldTitle>
                        {field.type === 'select' && (field.name === 'categoryId' || field.searchable) ? (
                          <SearchableSelect
                            defaultValue={String(inputValue)}
                            name={field.name}
                            options={[
                              ...(!field.required ? [{ value: '', label: 'Không chọn' }] : []),
                              ...(field.options ?? []),
                            ]}
                            placeholder={field.placeholder ?? (field.required ? `Chọn ${field.label.toLocaleLowerCase('vi')}` : 'Không chọn')}
                            required={field.required}
                          />
                        ) : field.type === 'select' ? (
                          <select name={field.name} defaultValue={inputValue} required={field.required}>
                            {!field.required && <option value="">Không chọn</option>}
                            {(field.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </select>
                        ) : field.type === 'textarea' ? (
                          <textarea name={field.name} defaultValue={inputValue} required={field.required} rows={3} />
                        ) : (
                          <input
                            name={field.name}
                            type={field.type}
                            defaultValue={inputValue}
                            min={field.min}
                            step={field.step}
                            required={field.required}
                          />
                        )}
                      </label>
                    )
                  })}
                </div>
                {actionError && <p className="device-operations__error" role="alert">{actionError}</p>}
                <footer className="device-operations__dialog-actions">
                  <button className="button button--secondary" type="button" onClick={() => setModal(null)}>Đóng</button>
                  <button className="button button--primary" type="submit" disabled={submitting || (referenceLoading && modal.mode === 'create')}>
                    {submitting ? 'Đang lưu…' : modal.mode === 'edit' ? 'Lưu thay đổi' : modal.mode === 'return' ? 'Ghi nhận trả' : 'Tạo bản ghi'}
                  </button>
                </footer>
              </form>
            )}
            {actionError && modal.mode === 'detail' && <p className="device-operations__error" role="alert">{actionError}</p>}
          </section>
        </div>
      )}
    </section>
  )
}
