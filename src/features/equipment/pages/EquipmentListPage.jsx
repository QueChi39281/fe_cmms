import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Download, Plus, Upload, X } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import ClearableFilter from '../../../components/forms/ClearableFilter.jsx'
import FilterPanel, { FilterPanelToggle } from '../../../components/forms/FilterPanel.jsx'
import useFilterPanel from '../../../components/forms/useFilterPanel.js'
import SearchableSelect from '../../../components/forms/SearchableSelect.jsx'
import SpecificationTableEditor from '../../../components/forms/SpecificationTableEditor.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { changeEquipmentState, createDeviceCategory, createDeviceSource, createEquipment, deleteDeviceCategory, deleteDeviceSource, getDeviceCategories, getDeviceCategoryById, getDeviceEmployeeAssignments, getDeviceSourceById, getDeviceSources, getEquipment, getEquipmentById, updateDeviceCategory, updateDeviceSource } from '../../../services/api/equipment.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { equipmentStateSortValue, equipmentStates, stateTransitions } from '../equipment.constants.js'
import { formatDate } from '../../../utils/formatters.js'

const initialFilters = {
  search: '',
  categoryId: '',
  manufacturerId: '',
  supplierId: '',
  state: '',
  above: '',
  below: '',
  from: '',
  to: '',
}

function formatEquipmentDate(digits) {
  return digits.length === 8 ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}` : digits
}

function equipmentDateToIso(value) {
  const digits = value.replace(/\D/g, '')
  return `${digits.slice(4)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`
}

function equipmentDateFromIso(value) {
  const [year, month, day] = value.split('-')
  return year && month && day ? `${day}${month}${year}` : ''
}

function equipmentDateKey(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function equipmentDateBounds() {
  const today = new Date()
  const earliest = new Date(today.getFullYear() - 100, today.getMonth(), today.getDate())
  return {
    min: equipmentDateKey(earliest.getFullYear(), earliest.getMonth() + 1, earliest.getDate()),
    max: equipmentDateKey(today.getFullYear(), today.getMonth() + 1, today.getDate()),
  }
}

function equipmentDateError(value) {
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

  const bounds = equipmentDateBounds()
  const dateKey = equipmentDateKey(year, month, day)
  if (dateKey > bounds.max) return 'Ngày không được ở tương lai.'
  if (dateKey < bounds.min) return 'Ngày không được trước 100 năm.'
  return ''
}

function normalizeEquipmentPrice(value, previousValue) {
  let candidate = value.replace(/[^\d.]/g, '')
  if ((candidate.match(/\./g) ?? []).length > 1) return previousValue
  if (candidate.startsWith('.')) candidate = `0${candidate}`

  const [integer, fraction] = candidate.split('.')
  const normalizedInteger = integer.slice(0, 16)
  return fraction === undefined ? normalizedInteger : `${normalizedInteger}.${fraction.slice(0, 2)}`
}

function formatEquipmentPrice(value) {
  if (!value) return ''
  const [integer, fraction] = value.split('.')
  const groupedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return fraction === undefined ? groupedInteger : `${groupedInteger}.${fraction}`
}

async function getAllDeviceEmployeeAssignments(firstPage) {
  if (!Array.isArray(firstPage?.items) || !Number.isFinite(Number(firstPage.total))) {
    throw new Error('Dữ liệu thiết bị được cấp phát trả về không đúng định dạng.')
  }
  const assignments = [...firstPage.items]
  const total = Number(firstPage.total)
  let page = 2
  while (assignments.length < total) {
    const result = await getDeviceEmployeeAssignments(`?page=${page}&limit=100`)
    if (!Array.isArray(result?.items)) {
      throw new Error('Dữ liệu thiết bị được cấp phát trả về không đúng định dạng.')
    }
    if (!result.items.length) throw new Error('Không thể tải đủ danh sách thiết bị được cấp phát.')
    assignments.push(...result.items)
    page += 1
  }
  return assignments
}

function makeReferenceOptions(items, allLabel) {
  return [
    ...(allLabel ? [{ value: '', label: allLabel }] : []),
    ...items.map((item) => ({
      value: String(item.id),
      label: [item.code, item.name].filter(Boolean).join(' — ') || 'Chưa có tên',
      searchText: `${item.code ?? ''} ${item.name ?? ''}`,
    })),
  ]
}

function filterEmployeeDevices(devices, filters) {
  const search = filters.search.trim().toLocaleLowerCase('vi')
  return devices.filter((device) => {
    if (search && ![
      device.code,
      device.model,
      device.serialNumber,
    ].some((value) => String(value ?? '').toLocaleLowerCase('vi').startsWith(search))
      && !String(device.installLocation ?? '').toLocaleLowerCase('vi').includes(search)) return false
    if (filters.categoryId && String(device.category?.id) !== filters.categoryId) return false
    if (filters.manufacturerId && String(device.manufacturer?.id) !== filters.manufacturerId) return false
    if (filters.supplierId && String(device.supplier?.id) !== filters.supplierId) return false
    if (filters.state && device.state !== filters.state) return false
    if (filters.above && (device.purchasePrice == null || Number(device.purchasePrice) < Number(filters.above))) return false
    if (filters.below && (device.purchasePrice == null || Number(device.purchasePrice) > Number(filters.below))) return false
    if (filters.from || filters.to) {
      const purchaseDate = device.purchaseDate ? new Date(device.purchaseDate) : null
      if (!purchaseDate || Number.isNaN(purchaseDate.getTime())) return false
      if (filters.from && purchaseDate < new Date(filters.from)) return false
      if (filters.to) {
        const toDate = new Date(filters.to)
        toDate.setDate(toDate.getDate() + 1)
        if (purchaseDate >= toDate) return false
      }
    }
    return true
  })
}

export default function EquipmentListPage({ role }) {
  const filterPanel = useFilterPanel()
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const [createAttempted, setCreateAttempted] = useState(false)
  const [createDates, setCreateDates] = useState({ manufactureDate: '', purchaseDate: '' })
  const [createDateEditing, setCreateDateEditing] = useState({ manufactureDate: false, purchaseDate: false })
  const [createPrices, setCreatePrices] = useState({ purchasePrice: '', originalCost: '' })
  const [createSpecificationResetKey, setCreateSpecificationResetKey] = useState(0)
  const [priceFilterEditing, setPriceFilterEditing] = useState({ above: false, below: false })
  const [purchaseDateFilterEditing, setPurchaseDateFilterEditing] = useState({ from: false, to: false })
  const [purchaseDateFilterDigits, setPurchaseDateFilterDigits] = useState({ from: '', to: '' })
  const [submitting, setSubmitting] = useState(false)
  const [referenceData, setReferenceData] = useState({ categories: [], manufacturers: [], suppliers: [] })
  const [referenceErrors, setReferenceErrors] = useState({})
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [referenceDialogType, setReferenceDialogType] = useState(null)
  const [referenceSubmitting, setReferenceSubmitting] = useState(false)
  const [referenceDetails, setReferenceDetails] = useState(null)
  const [referenceDetailsData, setReferenceDetailsData] = useState(null)
  const [referenceDetailsLoading, setReferenceDetailsLoading] = useState(false)
  const [referenceDetailsError, setReferenceDetailsError] = useState(null)
  const [referenceDetailsReloadKey, setReferenceDetailsReloadKey] = useState(0)
  const [referenceDetailsEditing, setReferenceDetailsEditing] = useState(false)
  const [referenceDetailsSubmitting, setReferenceDetailsSubmitting] = useState(false)
  const [showExcelImportDialog, setShowExcelImportDialog] = useState(false)
  const [excelImporting, setExcelImporting] = useState(false)
  const [excelExporting, setExcelExporting] = useState(false)
  const [excelTemplateLoading, setExcelTemplateLoading] = useState(false)
  const [excelImportProgress, setExcelImportProgress] = useState('')
  const excelInput = useRef(null)
  const createDateInputRefs = useRef({})
  const createDatePickerRefs = useRef({})
  const purchaseDateFilterInputRefs = useRef({})
  const purchaseDateFilterPickerRefs = useRef({})
  const isEquipmentUser = role.id === 'equipment-user'
  const canManage = role.id === 'admin' || role.id === 'manager'
  const [employeeDevices, setEmployeeDevices] = useState([])
  const [employeeDevicesLoading, setEmployeeDevicesLoading] = useState(isEquipmentUser)
  const [employeeDevicesError, setEmployeeDevicesError] = useState(null)

  const listUrl = useMemo(() => {
    if (isEquipmentUser) return '/devices/employees?page=1&limit=100'
    const params = new URLSearchParams({ page: String(page), limit: '20' })
    Object.entries(appliedFilters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    return `/devices?${params}`
  }, [appliedFilters, isEquipmentUser, page])
  const { data: responseData, loading: responseLoading, error: responseError, reload: reloadResponse } = useApi(listUrl)
  const categoryOptions = makeReferenceOptions(referenceData.categories)
  const manufacturerOptions = makeReferenceOptions(referenceData.manufacturers)
  const supplierOptions = makeReferenceOptions(referenceData.suppliers)

  useEffect(() => {
    if (!isEquipmentUser || responseLoading || responseError || !responseData) return undefined
    let active = true
    async function loadEmployeeDevices() {
      try {
        const assignments = await getAllDeviceEmployeeAssignments(responseData)
        const deviceIds = [...new Set(assignments
          .map((assignment) => Number(assignment.device?.id))
          .filter((id) => Number.isInteger(id) && id > 0))]
        const devices = await Promise.all(deviceIds.map((id) => getEquipmentById(id)))
        if (!active) return
        setEmployeeDevices(devices.sort((left, right) => left.code.localeCompare(right.code, 'vi', { numeric: true })))
        setEmployeeDevicesError(null)
      } catch (requestError) {
        if (active) {
          notifyRequestError(requestError)
          setEmployeeDevicesError(requestError)
        }
      } finally {
        if (active) setEmployeeDevicesLoading(false)
      }
    }
    loadEmployeeDevices()
    return () => { active = false }
  }, [isEquipmentUser, responseData, responseError, responseLoading])

  function reloadEmployeeDevices() {
    setEmployeeDevices([])
    setEmployeeDevicesError(null)
    setEmployeeDevicesLoading(true)
    reloadResponse()
  }

  const filteredEmployeeDevices = useMemo(
    () => filterEmployeeDevices(employeeDevices, appliedFilters),
    [appliedFilters, employeeDevices],
  )
  const data = isEquipmentUser
    ? {
      items: filteredEmployeeDevices.slice((page - 1) * 20, page * 20),
      total: filteredEmployeeDevices.length,
      page,
      limit: 20,
    }
    : responseData
  const rows = useMemo(
    () => isEquipmentUser
      ? filteredEmployeeDevices.slice((page - 1) * 20, page * 20)
      : responseData?.items ?? [],
    [filteredEmployeeDevices, isEquipmentUser, page, responseData?.items],
  )
  const loading = isEquipmentUser ? responseLoading || (!responseError && employeeDevicesLoading) : responseLoading
  const error = isEquipmentUser ? responseError || employeeDevicesError : responseError
  const reload = isEquipmentUser ? reloadEmployeeDevices : reloadResponse

  useEffect(() => {
    let active = true
    const requests = [
      getDeviceCategories(),
      getDeviceSources('?type=manufacturer'),
      getDeviceSources('?type=supplier'),
    ]
    Promise.all(requests.map((request) => request.then(
      (value) => ({ value }),
      (reason) => ({ reason }),
    )))
      .then(([categoriesResult, manufacturersResult, suppliersResult]) => {
        if (!active) return
        const results = [categoriesResult, manufacturersResult, suppliersResult]
        const names = ['categories', 'manufacturers', 'suppliers']
        const nextErrors = {}
        const nextData = {}
        results.forEach((result, index) => {
          if (result.reason) {
            nextErrors[names[index]] = result.reason
          } else if (!Array.isArray(result.value?.items)) {
            nextErrors[names[index]] = new Error('Dữ liệu danh mục trả về không đúng định dạng.')
          } else {
            nextData[names[index]] = result.value.items
          }
        })
        setReferenceData((current) => ({ ...current, ...nextData }))
        setReferenceErrors(nextErrors)
      })
      .finally(() => active && setReferencesLoading(false))
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!referenceDetails) return undefined
    let active = true
    const request = referenceDetails.type === 'category'
      ? getDeviceCategoryById(referenceDetails.id)
      : getDeviceSourceById(referenceDetails.id)
    request
      .then((result) => active && setReferenceDetailsData(result))
      .catch((error) => active && setReferenceDetailsError(error))
      .finally(() => active && setReferenceDetailsLoading(false))
    return () => { active = false }
  }, [referenceDetails, referenceDetailsReloadKey])

  async function handleCreateReference(event) {
    event.preventDefault()
    if (!referenceDialogType) return
    const formData = new FormData(event.currentTarget)
    setReferenceSubmitting(true)
    try {
      const name = String(formData.get('name') ?? '').trim()
      const code = String(formData.get('code') ?? '').trim()
      if (!name || !code) {
        notifyToast('error', 'Tên và mã không được để trống.')
        return
      }
      const payload = {
        name,
        code,
      }
      if (referenceDialogType === 'category') {
        const intervalValue = String(formData.get('intervalValue') ?? '').trim()
        const intervalUnit = String(formData.get('intervalUnit') ?? '').trim()
        const depreciationMin = String(formData.get('depreciationPeriodMinMonths') ?? '').trim()
        const depreciationMax = String(formData.get('depreciationPeriodMaxMonths') ?? '').trim()
        if (Boolean(intervalValue) !== Boolean(intervalUnit)) {
          notifyToast('error', 'Chu kỳ bảo trì cần có cả giá trị và đơn vị.')
          return
        }
        if (depreciationMin && depreciationMax && Number(depreciationMax) < Number(depreciationMin)) {
          notifyToast('error', 'Thời hạn khấu hao tối đa phải lớn hơn hoặc bằng tối thiểu.')
          return
        }
        if (String(formData.get('description') ?? '').trim()) payload.description = String(formData.get('description')).trim()
        if (intervalValue) {
          payload.intervalValue = Number(intervalValue)
          payload.intervalUnit = intervalUnit
        }
        if (depreciationMin) payload.depreciationPeriodMinMonths = Number(depreciationMin)
        if (depreciationMax) payload.depreciationPeriodMaxMonths = Number(depreciationMax)
        const category = await createDeviceCategory(payload)
        setReferenceData((current) => ({
          ...current,
          categories: [...current.categories, category].sort((a, b) => a.code.localeCompare(b.code)),
        }))
        setReferenceErrors((current) => ({ ...current, categories: null }))
        notifyToast('success', 'Đã thêm danh mục vào danh sách.')
      } else {
        const source = await createDeviceSource({ ...payload, type: referenceDialogType })
        const field = referenceDialogType === 'manufacturer' ? 'manufacturers' : 'suppliers'
        setReferenceData((current) => ({
          ...current,
          [field]: [...current[field], source].sort((a, b) => a.code.localeCompare(b.code)),
        }))
        setReferenceErrors((current) => ({ ...current, [field]: null }))
        notifyToast('success', `Đã thêm ${referenceDialogType === 'manufacturer' ? 'nhà sản xuất' : 'nhà cung cấp'} vào danh sách.`)
      }
      setReferenceDialogType(null)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setReferenceSubmitting(false)
    }
  }

  function openReferenceDialog(type) {
    setReferenceDialogType(type)
  }

  function openReferenceDetails(type, reference, deviceId) {
    if (!reference?.id) return
    setReferenceDetailsData(null)
    setReferenceDetailsError(null)
    setReferenceDetailsLoading(true)
    setReferenceDetailsEditing(false)
    setReferenceDetails({ type, id: reference.id, deviceId })
  }

  function closeReferenceDetails() {
    if (referenceDetailsSubmitting) return
    setReferenceDetails(null)
    setReferenceDetailsEditing(false)
  }

  async function handleUpdateReference(event) {
    event.preventDefault()
    if (!referenceDetails || !referenceDetailsData) return
    const formData = new FormData(event.currentTarget)
    const name = String(formData.get('name') ?? '').trim()
    if (!name) {
      notifyToast('error', 'Tên không được để trống.')
      return
    }

    let payload
    if (referenceDetails.type === 'category') {
      const intervalValue = String(formData.get('intervalValue') ?? '').trim()
      const intervalUnit = String(formData.get('intervalUnit') ?? '').trim()
      const depreciationMin = String(formData.get('depreciationPeriodMinMonths') ?? '').trim()
      const depreciationMax = String(formData.get('depreciationPeriodMaxMonths') ?? '').trim()
      if (Boolean(intervalValue) !== Boolean(intervalUnit)) {
        notifyToast('error', 'Chu kỳ bảo trì cần có cả giá trị và đơn vị.')
        return
      }
      if (depreciationMin && depreciationMax && Number(depreciationMax) < Number(depreciationMin)) {
        notifyToast('error', 'Thời hạn khấu hao tối đa phải lớn hơn hoặc bằng tối thiểu.')
        return
      }
      payload = {
        name,
        description: String(formData.get('description') ?? '').trim(),
      }
      if (intervalValue) {
        payload.intervalValue = Number(intervalValue)
        payload.intervalUnit = intervalUnit
      } else {
        payload.intervalValue = null
        payload.intervalUnit = null
      }
      if (depreciationMin) payload.depreciationPeriodMinMonths = Number(depreciationMin)
      if (depreciationMax) payload.depreciationPeriodMaxMonths = Number(depreciationMax)
    } else {
      const code = String(formData.get('code') ?? '').trim()
      if (!code) {
        notifyToast('error', 'Mã không được để trống.')
        return
      }
      payload = { name, code }
    }

    setReferenceDetailsSubmitting(true)
    try {
      const updated = referenceDetails.type === 'category'
        ? await updateDeviceCategory(referenceDetails.id, payload)
        : await updateDeviceSource(referenceDetails.id, payload)
      setReferenceDetailsData(updated)
      setReferenceDetailsEditing(false)
      setReferenceData((current) => {
        if (referenceDetails.type === 'category') {
          return {
            ...current,
            categories: current.categories.map((item) => item.id === updated.id ? updated : item),
          }
        }
        const field = updated.type === 'manufacturer' ? 'manufacturers' : 'suppliers'
        return {
          ...current,
          [field]: current[field].map((item) => item.id === updated.id ? updated : item),
        }
      })
      notifyToast('success', 'Đã cập nhật thông tin.')
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setReferenceDetailsSubmitting(false)
    }
  }

  async function handleDeleteReference() {
    if (!referenceDetails || !referenceDetailsData || !canManage) return
    const label = referenceDetails.type === 'category' ? 'danh mục' : 'nguồn thiết bị'
    if (!window.confirm(`Bạn có chắc chắn muốn xóa ${label} "${referenceDetailsData.name}" không?`)) return
    setReferenceDetailsSubmitting(true)
    try {
      if (referenceDetails.type === 'category') {
        await deleteDeviceCategory(referenceDetails.id)
        setReferenceData((current) => ({
          ...current,
          categories: current.categories.filter((item) => item.id !== referenceDetails.id),
        }))
        setFilters((current) => current.categoryId === String(referenceDetails.id) ? { ...current, categoryId: '' } : current)
        setAppliedFilters((current) => current.categoryId === String(referenceDetails.id) ? { ...current, categoryId: '' } : current)
      } else {
        await deleteDeviceSource(referenceDetails.id)
        const field = referenceDetailsData.type === 'manufacturer' ? 'manufacturers' : 'suppliers'
        setReferenceData((current) => ({
          ...current,
          [field]: current[field].filter((item) => item.id !== referenceDetails.id),
        }))
        setFilters((current) => referenceDetailsData.type === 'manufacturer' && current.manufacturerId === String(referenceDetails.id)
          ? { ...current, manufacturerId: '' }
          : referenceDetailsData.type === 'supplier' && current.supplierId === String(referenceDetails.id)
            ? { ...current, supplierId: '' }
            : current)
        setAppliedFilters((current) => referenceDetailsData.type === 'manufacturer' && current.manufacturerId === String(referenceDetails.id)
          ? { ...current, manufacturerId: '' }
          : referenceDetailsData.type === 'supplier' && current.supplierId === String(referenceDetails.id)
            ? { ...current, supplierId: '' }
            : current)
      }
      notifyToast('success', `Đã xóa ${label}.`)
      setReferenceDetails(null)
      setReferenceDetailsEditing(false)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setReferenceDetailsSubmitting(false)
    }
  }

  function closeReferenceDialog() {
    if (referenceSubmitting) return
    setReferenceDialogType(null)
  }

  function handleCreateDateChange(field, event) {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 8)
    setCreateDates((current) => ({ ...current, [field]: digits }))
    event.target.setCustomValidity(equipmentDateError(digits))
  }

  function handleCreateDatePickerChange(field, event) {
    const digits = equipmentDateFromIso(event.target.value)
    setCreateDates((current) => ({ ...current, [field]: digits }))
    setCreateDateEditing((current) => ({ ...current, [field]: false }))
    createDateInputRefs.current[field]?.setCustomValidity(equipmentDateError(digits))
  }

  function openCreateDatePicker(field) {
    const picker = createDatePickerRefs.current[field]
    if (typeof picker?.showPicker === 'function') picker.showPicker()
    else picker?.click()
  }

  function renderCreateDateField(field, label) {
    const digits = createDates[field]
    const bounds = equipmentDateBounds()
    const pickerValue = digits.length === 8 && !equipmentDateError(digits) ? equipmentDateToIso(digits) : ''
    return (
      <label key={field}>{label}
        <span className="date-input-control">
          <input
            inputMode="numeric"
            maxLength={createDateEditing[field] ? 8 : 10}
            name={field}
            onBlur={() => setCreateDateEditing((current) => ({ ...current, [field]: false }))}
            onChange={(event) => handleCreateDateChange(field, event)}
            onFocus={() => setCreateDateEditing((current) => ({ ...current, [field]: true }))}
            placeholder="DDMMYYYY"
            ref={(element) => {
              if (element) createDateInputRefs.current[field] = element
              else delete createDateInputRefs.current[field]
            }}
            type="text"
            value={createDateEditing[field] ? digits : formatEquipmentDate(digits)}
          />
          <button aria-label={`Chọn ${label.toLowerCase()} từ lịch`} className="date-input-control__button" onClick={() => openCreateDatePicker(field)} title="Chọn ngày từ lịch" type="button"><CalendarDays aria-hidden="true" size={16} /></button>
          <input
            aria-hidden="true"
            max={bounds.max}
            min={bounds.min}
            onChange={(event) => handleCreateDatePickerChange(field, event)}
            ref={(element) => {
              if (element) createDatePickerRefs.current[field] = element
              else delete createDatePickerRefs.current[field]
            }}
            tabIndex={-1}
            type="date"
            value={pickerValue}
          />
        </span>
      </label>
    )
  }

  function handlePurchaseDateFilterChange(field, event) {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 8)
    const isoValue = digits.length === 8 && !equipmentDateError(digits)
      ? equipmentDateToIso(digits)
      : ''
    event.target.setCustomValidity(equipmentDateError(digits))
    setPurchaseDateFilterEditing((current) => ({ ...current, [field]: true }))
    setPurchaseDateFilterDigits((current) => ({ ...current, [field]: digits }))
    setFilters((current) => ({ ...current, [field]: isoValue }))
  }

  function handlePurchaseDateFilterPickerChange(field, event) {
    const digits = equipmentDateFromIso(event.target.value)
    const isoValue = digits.length === 8 && !equipmentDateError(digits)
      ? equipmentDateToIso(digits)
      : ''
    setFilters((current) => ({ ...current, [field]: isoValue }))
    setPurchaseDateFilterEditing((current) => ({ ...current, [field]: false }))
    setPurchaseDateFilterDigits((current) => ({ ...current, [field]: digits }))
  }

  function openPurchaseDateFilterPicker(field) {
    const picker = purchaseDateFilterPickerRefs.current[field]
    if (typeof picker?.showPicker === 'function') picker.showPicker()
    else picker?.click()
  }

  function renderPurchaseDateFilter(field, label) {
    const isoValue = filters[field]
    const digits = purchaseDateFilterEditing[field]
      ? purchaseDateFilterDigits[field]
      : (isoValue ? equipmentDateFromIso(isoValue) : '')
    const bounds = equipmentDateBounds()
    return (
      <label>{label}
        <ClearableFilter
          kind="date"
          label={label.toLocaleLowerCase('vi')}
          onClear={() => {
            setFilters((current) => ({ ...current, [field]: '' }))
            setPurchaseDateFilterEditing((current) => ({ ...current, [field]: false }))
            setPurchaseDateFilterDigits((current) => ({ ...current, [field]: '' }))
          }}
          value={isoValue}
        >
          <span className="date-input-control equipment-purchase-date-filter">
            <input
              inputMode="numeric"
              maxLength={purchaseDateFilterEditing[field] ? 8 : 10}
              onBlur={() => setPurchaseDateFilterEditing((current) => ({ ...current, [field]: false }))}
              onChange={(event) => handlePurchaseDateFilterChange(field, event)}
              onFocus={() => setPurchaseDateFilterEditing((current) => ({ ...current, [field]: true }))}
              placeholder="DDMMYYYY"
              ref={(element) => {
                if (element) purchaseDateFilterInputRefs.current[field] = element
                else delete purchaseDateFilterInputRefs.current[field]
              }}
              type="text"
              value={purchaseDateFilterEditing[field] ? digits : formatEquipmentDate(digits)}
            />
            <button
              aria-label={`Chọn ${label.toLocaleLowerCase('vi')} từ lịch`}
              className="date-input-control__button"
              onClick={() => openPurchaseDateFilterPicker(field)}
              title="Chọn ngày từ lịch"
              type="button"
            ><CalendarDays aria-hidden="true" size={16} /></button>
            <input
              aria-hidden="true"
              max={bounds.max}
              min={bounds.min}
              onChange={(event) => handlePurchaseDateFilterPickerChange(field, event)}
              ref={(element) => {
                if (element) purchaseDateFilterPickerRefs.current[field] = element
                else delete purchaseDateFilterPickerRefs.current[field]
              }}
              tabIndex={-1}
              type="date"
              value={isoValue}
            />
          </span>
        </ClearableFilter>
      </label>
    )
  }

  function handleCreatePriceChange(field, event) {
    setCreatePrices((current) => ({
      ...current,
      [field]: normalizeEquipmentPrice(event.target.value, current[field]),
    }))
  }

  function handleCreatePriceBlur(field) {
    setCreatePrices((current) => ({
      ...current,
      [field]: current[field].endsWith('.') ? current[field].slice(0, -1) : current[field],
    }))
  }

  function clearCreateFormState() {
    setCreateDates({ manufactureDate: '', purchaseDate: '' })
    setCreateDateEditing({ manufactureDate: false, purchaseDate: false })
    setCreatePrices({ purchasePrice: '', originalCost: '' })
    setCreateSpecificationResetKey((key) => key + 1)
  }

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    setCreateAttempted(true)
    if (
      referencesLoading
      || referenceErrors.categories
      || referenceErrors.manufacturers
      || referenceErrors.suppliers
      || !referenceData.categories.length
      || !referenceData.manufacturers.length
      || !referenceData.suppliers.length
    ) return

    const formData = new FormData(form)
    const code = String(formData.get('code') ?? '')
    if (!code.trim() || /^\s/.test(code)) {
      notifyToast('error', 'Mã thiết bị không được để trống hoặc bắt đầu bằng khoảng trắng.')
      return
    }
    setSubmitting(true)
    try {
      const payload = {
        categoryId: Number(formData.get('categoryId')),
        manufacturerId: Number(formData.get('manufacturerId')),
        supplierId: Number(formData.get('supplierId')),
        code: code.trim(),
      }
      for (const field of ['model', 'serialNumber', 'installLocation', 'manufactureDate', 'purchaseDate', 'purchasePrice', 'originalCost']) {
        const value = String(formData.get(field) ?? '').trim()
        if (value) payload[field] = ['manufactureDate', 'purchaseDate'].includes(field) ? equipmentDateToIso(value) : value
      }
      const allocationPeriodMonths = String(formData.get('allocationPeriodMonths') ?? '').trim()
      if (allocationPeriodMonths) payload.allocationPeriodMonths = Number(allocationPeriodMonths)
      const specifications = JSON.parse(String(formData.get('specifications') ?? '{}'))
      if (Object.keys(specifications).length) payload.specifications = specifications
      await createEquipment(payload)
      form.reset()
      clearCreateFormState()
      setShowForm(false)
      notifyToast('success', 'Đã thêm thiết bị.')
      setPage(1)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleStateChange(device, newState) {
    try {
      await changeEquipmentState(device.id, newState)
      notifyToast('success', `Đã cập nhật trạng thái thiết bị ${device.code}.`)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
      reload()
    }
  }

  async function handleExcelImport(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setExcelImporting(true)
    setExcelImportProgress('Đang đọc file Excel...')
    try {
      if (referencesLoading || !referenceData.categories.length || !referenceData.manufacturers.length || !referenceData.suppliers.length) {
        throw new Error('Không tải được danh mục, nhà sản xuất hoặc nhà cung cấp. Vui lòng thử lại sau.')
      }
      const { readEquipmentImport } = await import('../utils/equipmentExcel.js')
      const importedRows = await readEquipmentImport(file, referenceData)
      let created = 0
      const failures = []

      for (let index = 0; index < importedRows.length; index += 1) {
        const row = importedRows[index]
        setExcelImportProgress(`Đang nhập ${index + 1}/${importedRows.length} dòng...`)
        if (row.errors.length) {
          failures.push(`Dòng ${row.rowNumber}: ${row.errors.join(', ')}.`)
          continue
        }
        try {
          await createEquipment(row.payload)
          created += 1
        } catch (requestError) {
          failures.push(`Dòng ${row.rowNumber} (${row.payload.code}): ${requestError.message}`)
        }
      }

      const summary = `Đã nhập ${created}/${importedRows.length} thiết bị.${failures.length ? ` Có ${failures.length} dòng không nhập được.` : ''}`
      const details = failures.length ? `\n${failures.slice(0, 5).join('\n')}` : ''
      notifyToast(failures.length ? 'error' : 'success', `${summary}${details}`)
      if (created > 0) {
        if (page === 1) reload()
        else setPage(1)
      }
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setExcelImporting(false)
      setExcelImportProgress('')
      setShowExcelImportDialog(false)
    }
  }

  async function handleExcelExport() {
    setExcelExporting(true)
    try {
      let devices
      if (isEquipmentUser) {
        devices = filteredEmployeeDevices
      } else {
        const exportParams = new URLSearchParams({ page: '1', limit: '100' })
        Object.entries(appliedFilters).forEach(([key, value]) => {
          if (value) exportParams.set(key, value)
        })
        devices = []
        let total = 0
        do {
          const result = await getEquipment(`?${exportParams}`)
          if (!Array.isArray(result?.items)) throw new Error('Dữ liệu thiết bị trả về không đúng định dạng.')
          devices.push(...result.items)
          total = result.total
          if (!result.items.length && devices.length < total) {
            throw new Error('Không thể tải đủ dữ liệu thiết bị để xuất Excel.')
          }
          exportParams.set('page', String(Number(exportParams.get('page')) + 1))
        } while (devices.length < total)
      }

      const { downloadEquipmentExport } = await import('../utils/equipmentExcel.js')
      await downloadEquipmentExport(devices, equipmentStates)
      notifyToast('success', `Đã xuất ${devices.length} thiết bị ra Excel.`)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setExcelExporting(false)
    }
  }

  async function handleDownloadExcelTemplate() {
    setExcelTemplateLoading(true)
    try {
      const { downloadEquipmentTemplate } = await import('../utils/equipmentExcel.js')
      await downloadEquipmentTemplate()
      notifyToast('success', 'Đã tải file mẫu nhập thiết bị.')
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setExcelTemplateLoading(false)
    }
  }

  function closeExcelImportDialog() {
    if (excelImporting) return
    setShowExcelImportDialog(false)
  }

  function applyFilters(event) {
    event.preventDefault()
    setPage(1)
    setPriceFilterEditing({ above: false, below: false })
    setAppliedFilters({ ...filters })
  }

  function clearFilters() {
    setFilters(initialFilters)
    setAppliedFilters(initialFilters)
    setPriceFilterEditing({ above: false, below: false })
    setPage(1)
  }

  function handlePriceFilterChange(field, event) {
    const value = event.target.value
    setFilters((current) => ({
      ...current,
      [field]: normalizeEquipmentPrice(value, current[field]),
    }))
  }

  function addPriceFilterZeros(field, zeroCount) {
    setFilters((current) => {
      const value = current[field]
      if (!/^\d+$/.test(value) || value.length + zeroCount > 16) return current
      return { ...current, [field]: `${value}${'0'.repeat(zeroCount)}` }
    })
  }

  function renderPriceFilter(field, label) {
    const zeroOptions = [
      { count: 5, label: '×100.000' },
      { count: 6, label: '×1.000.000' },
    ]
    return (
      <label key={field}>{label}
        <ClearableFilter
          kind="price"
          label={label.toLowerCase()}
          onClear={() => {
            setFilters((current) => ({ ...current, [field]: '' }))
            setPriceFilterEditing((current) => ({ ...current, [field]: false }))
          }}
          value={filters[field]}
        >
          <div className="equipment-price-filter">
            <input
              inputMode="decimal"
              onBlur={() => setPriceFilterEditing((current) => ({ ...current, [field]: false }))}
              onChange={(event) => handlePriceFilterChange(field, event)}
              onFocus={() => setPriceFilterEditing((current) => ({ ...current, [field]: true }))}
              type="text"
              value={priceFilterEditing[field] ? filters[field] : formatEquipmentPrice(filters[field])}
            />
            <div aria-label={`Gợi ý nhanh cho ${label.toLowerCase()}`} className="equipment-price-filter__quick">
              {zeroOptions.map(({ count, label: optionLabel }) => (
                <button
                  aria-label={`Thêm nhanh ${count} số 0 vào ${label.toLowerCase()}`}
                  disabled={!/^\d+$/.test(filters[field]) || filters[field].length + count > 16}
                  key={count}
                  onClick={() => addPriceFilterZeros(field, count)}
                  title={`Thêm nhanh ${count} số 0`}
                  type="button"
                >{optionLabel}</button>
              ))}
            </div>
          </div>
        </ClearableFilter>
      </label>
    )
  }

  const columns = [
    { key: 'code', label: 'Mã thiết bị', sortable: true, sticky: true, render: (device) => <Link className="device-code-link" to={`/${role.id}/equipment/${device.id}`}>{device.code}</Link> },
    { key: 'model', label: 'Model', sortable: true, render: (device) => device.model || '—' },
    { key: 'category', label: 'Danh mục', sortable: true, sortValue: (device) => device.category?.name, render: (device) => device.category?.id ? <button className="device-reference-link" onClick={() => openReferenceDetails('category', device.category, device.id)} type="button">{[device.category.code, device.category.name].filter(Boolean).join(' — ')}</button> : '—' },
    { key: 'manufacturer', label: 'Nhà sản xuất', sortable: true, sortValue: (device) => device.manufacturer?.name, render: (device) => device.manufacturer?.id ? <button className="device-reference-link" onClick={() => openReferenceDetails('source', device.manufacturer, device.id)} type="button">{[device.manufacturer.code, device.manufacturer.name].filter(Boolean).join(' — ')}</button> : '—' },
    { key: 'supplier', label: 'Nhà cung cấp', sortable: true, sortValue: (device) => device.supplier?.name, render: (device) => device.supplier?.id ? <button className="device-reference-link" onClick={() => openReferenceDetails('source', device.supplier, device.id)} type="button">{[device.supplier.code, device.supplier.name].filter(Boolean).join(' — ')}</button> : '—' },
    { key: 'serialNumber', label: 'Số serial', sortable: true, render: (device) => device.serialNumber || '—' },
    { key: 'purchaseDate', label: 'Ngày mua', sortable: true, sortValue: (device) => device.purchaseDate ? new Date(device.purchaseDate).getTime() : null, render: (device) => formatDate(device.purchaseDate) },
    { key: 'purchasePrice', label: 'Giá mua', sortable: true, sortValue: (device) => Number(device.purchasePrice), render: (device) => device.purchasePrice ? `${new Intl.NumberFormat('vi-VN').format(Number(device.purchasePrice))} đ` : '—' },
    { key: 'state', label: 'Trạng thái', sortable: true, sortValue: (device) => equipmentStateSortValue(device.state), render: (device) => canManage ? (
      <select
        aria-label={`Trạng thái thiết bị ${device.code}`}
        className="inline-select"
        onChange={(event) => handleStateChange(device, event.target.value)}
        value={device.state}
      >
        <option value={device.state}>{equipmentStates[device.state] ?? device.state}</option>
        {(stateTransitions[device.state] ?? []).map((state) => <option key={state} value={state}>{equipmentStates[state]}</option>)}
      </select>
    ) : <span className="status-label">{equipmentStates[device.state] ?? device.state}</span> },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>{isEquipmentUser ? 'Thiết bị của tôi' : 'Thiết bị'}</h1><p className="page-description">{isEquipmentUser ? 'Danh sách chỉ gồm thiết bị đang được cấp phát cho bạn.' : 'Danh sách các thiết bị. Nhấn vào mã thiết bị để xem hồ sơ thiết bị'}</p></div>
        <div className="row-actions equipment-excel-toolbar">
          <FilterPanelToggle panel={filterPanel} />
          <button className="button button--secondary" disabled={excelExporting || excelImporting || (isEquipmentUser && (loading || error))} onClick={handleExcelExport} type="button"><Download size={15} />{excelExporting ? 'Đang xuất...' : 'Xuất Excel'}</button>
          {canManage && (
            <>
              <button className="button button--secondary" disabled={excelImporting} onClick={() => setShowExcelImportDialog(true)} type="button"><Upload size={15} />Nhập Excel</button>
              <button className="button button--primary" onClick={() => {
                if (showForm) clearCreateFormState()
                setShowForm((visible) => !visible)
                setCreateAttempted(false)
              }} type="button"><Plus size={16} /> Thêm thiết bị</button>
            </>
          )}
        </div>
      </div>
      {showExcelImportDialog && canManage && (
        <div
          className="reference-modal-backdrop"
          onClick={(event) => { if (event.target === event.currentTarget) closeExcelImportDialog() }}
          role="presentation"
        >
          <section
            aria-labelledby="equipment-import-title"
            aria-modal="true"
            className="reference-modal equipment-import-modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="reference-modal__header">
              <h2 id="equipment-import-title">Nhập thiết bị từ Excel</h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" disabled={excelImporting} onClick={closeExcelImportDialog} type="button"><X size={18} /></button>
            </div>
            <p className="page-description">Dùng file .xlsx theo mẫu. Chọn danh mục, nhà sản xuất và nhà cung cấp bằng mã hoặc tên đang có.</p>
            <div className="equipment-import-modal__actions">
              <button className="button button--secondary" disabled={excelTemplateLoading || excelImporting} onClick={handleDownloadExcelTemplate} type="button"><Download size={15} />{excelTemplateLoading ? 'Đang tạo file mẫu...' : 'Tải file mẫu'}</button>
              <button className="button button--primary" disabled={excelImporting || excelTemplateLoading} onClick={() => excelInput.current?.click()} type="button"><Upload size={15} />Chọn file Excel</button>
              <input accept=".xlsx" hidden onChange={handleExcelImport} ref={excelInput} type="file" />
            </div>
            {excelImportProgress && <p className="page-description" role="status">{excelImportProgress}</p>}
            <div className="equipment-import-modal__footer">
              <button className="button button--secondary" disabled={excelImporting} onClick={closeExcelImportDialog} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}
      {showForm && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Thêm thiết bị</h2>
          <label><span className="form-label-title">Mã thiết bị<span aria-hidden="true" className="required-mark">*</span></span><input name="code" pattern="\S.*" required title="Mã thiết bị không được để trống hoặc bắt đầu bằng khoảng trắng." /></label>
          <label><span className="form-label-title">Danh mục<span aria-hidden="true" className="required-mark">*</span></span>
            <div className="api-form__field-control">
              <SearchableSelect name="categoryId" options={categoryOptions} placeholder="Chọn danh mục" required />
              <button aria-label="Thêm danh mục" className="button button--secondary api-form__add-button" onClick={() => openReferenceDialog('category')} title="Thêm danh mục" type="button"><Plus size={16} /></button>
            </div>
          </label>
          <label><span className="form-label-title">Nhà sản xuất<span aria-hidden="true" className="required-mark">*</span></span>
            <div className="api-form__field-control">
              <SearchableSelect disabled={referencesLoading || Boolean(referenceErrors.manufacturers) || !referenceData.manufacturers.length} name="manufacturerId" options={manufacturerOptions} placeholder={referencesLoading ? 'Đang tải...' : referenceData.manufacturers.length ? 'Chọn nhà sản xuất' : 'Chưa có nhà sản xuất'} required />
              <button aria-label="Thêm nhà sản xuất" className="button button--secondary api-form__add-button" onClick={() => openReferenceDialog('manufacturer')} title="Thêm nhà sản xuất" type="button"><Plus size={16} /></button>
            </div>
          </label>
          <label><span className="form-label-title">Nhà cung cấp<span aria-hidden="true" className="required-mark">*</span></span>
            <div className="api-form__field-control">
              <SearchableSelect disabled={referencesLoading || Boolean(referenceErrors.suppliers) || !referenceData.suppliers.length} name="supplierId" options={supplierOptions} placeholder={referencesLoading ? 'Đang tải...' : referenceData.suppliers.length ? 'Chọn nhà cung cấp' : 'Chưa có nhà cung cấp'} required />
              <button aria-label="Thêm nhà cung cấp" className="button button--secondary api-form__add-button" onClick={() => openReferenceDialog('supplier')} title="Thêm nhà cung cấp" type="button"><Plus size={16} /></button>
            </div>
          </label>
          <label>Model<input name="model" /></label>
          <label>Số serial<input name="serialNumber" /></label>
          {renderCreateDateField('manufactureDate', 'Ngày sản xuất')}
          {renderCreateDateField('purchaseDate', 'Ngày mua')}
          <label>Giá mua<input inputMode="decimal" maxLength="19" name="purchasePrice" onBlur={() => handleCreatePriceBlur('purchasePrice')} onChange={(event) => handleCreatePriceChange('purchasePrice', event)} pattern="[0-9]{1,16}([.][0-9]{1,2})?" title="Chỉ nhập số, tối đa 2 chữ số thập phân." type="text" value={createPrices.purchasePrice} /></label>
          <label>Nguyên giá<input inputMode="decimal" maxLength="19" name="originalCost" onBlur={() => handleCreatePriceBlur('originalCost')} onChange={(event) => handleCreatePriceChange('originalCost', event)} pattern="[0-9]{1,16}([.][0-9]{1,2})?" title="Chỉ nhập số, tối đa 2 chữ số thập phân." type="text" value={createPrices.originalCost} /></label>
          <label>Thời gian phân bổ giá trị (tháng)<input min="0" name="allocationPeriodMonths" step="1" type="number" /></label>
          <label className="api-form__wide">Vị trí lắp đặt<input name="installLocation" /></label>
          <div className="api-form__wide">
            <span className="equipment-specifications-editor__title">Thông số kỹ thuật</span>
            <SpecificationTableEditor key={createSpecificationResetKey} />
          </div>
          {createAttempted && !referenceErrors.categories && !referenceData.categories.length && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Chưa có danh mục thiết bị. Hãy thêm danh mục trước khi tạo thiết bị.</p>}
          {createAttempted && !referenceErrors.manufacturers && !referenceData.manufacturers.length && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Chưa có nhà sản xuất. Hãy thêm nhà sản xuất trước khi tạo thiết bị.</p>}
          {createAttempted && !referenceErrors.suppliers && !referenceData.suppliers.length && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Chưa có nhà cung cấp. Hãy thêm nhà cung cấp trước khi tạo thiết bị.</p>}
          <div className="api-form__actions"><button className="button button--primary" disabled={submitting || referencesLoading} onClick={() => setCreateAttempted(true)} type="submit">{submitting ? 'Đang lưu...' : 'Thêm thiết bị'}</button><button className="button button--secondary" onClick={() => { clearCreateFormState(); setShowForm(false); setCreateAttempted(false) }} type="button">Hủy</button></div>
        </form>
      )}
      {referenceDetails && (
        <div className="reference-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) closeReferenceDetails() }} role="presentation">
          <section aria-labelledby="reference-details-title" aria-modal="true" className="reference-modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="reference-modal__header">
              <h2 id="reference-details-title">{referenceDetails.type === 'category' ? 'Chi tiết danh mục' : 'Chi tiết nhà sản xuất / nhà cung cấp'}</h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" disabled={referenceDetailsSubmitting} onClick={closeReferenceDetails} type="button"><X size={18} /></button>
            </div>
            {referenceDetailsLoading && <p className="api-table-state">Đang tải thông tin...</p>}
            {referenceDetailsError && (
              <div className="reference-modal__error" role="status">
                Không thể tải thông tin chi tiết.
                <button className="button button--secondary" onClick={() => {
                  setReferenceDetailsError(null)
                  setReferenceDetailsLoading(true)
                  setReferenceDetailsReloadKey((key) => key + 1)
                }} type="button">Thử lại</button>
              </div>
            )}
            {referenceDetailsData && referenceDetailsEditing && canManage && (
              <form className="api-form reference-modal__form" onSubmit={handleUpdateReference}>
                <label><span className="form-label-title">Tên<span aria-hidden="true" className="required-mark">*</span></span><input defaultValue={referenceDetailsData.name ?? ''} name="name" required /></label>
                {referenceDetails.type === 'category' ? (
                  <>
                    <label>Mã<input readOnly value={referenceDetailsData.code ?? ''} /></label>
                    <label className="api-form__wide">Mô tả<input defaultValue={referenceDetailsData.description ?? ''} name="description" /></label>
                    <label>Chu kỳ bảo trì<input defaultValue={referenceDetailsData.intervalValue ?? ''} min="1" name="intervalValue" step="1" type="number" /></label>
                    <label>Đơn vị chu kỳ
                      <select defaultValue={referenceDetailsData.intervalUnit ?? ''} name="intervalUnit">
                        <option value="">Không thiết lập</option>
                        <option value="day">Ngày</option>
                        <option value="week">Tuần</option>
                        <option value="month">Tháng</option>
                        <option value="year">Năm</option>
                      </select>
                    </label>
                    <label>Khấu hao tối thiểu (tháng)<input defaultValue={referenceDetailsData.depreciationPeriodMinMonths ?? ''} min="1" name="depreciationPeriodMinMonths" step="1" type="number" /></label>
                    <label>Khấu hao tối đa (tháng)<input defaultValue={referenceDetailsData.depreciationPeriodMaxMonths ?? ''} min="1" name="depreciationPeriodMaxMonths" step="1" type="number" /></label>
                  </>
                ) : (
                  <>
                    <label><span className="form-label-title">Mã<span aria-hidden="true" className="required-mark">*</span></span><input defaultValue={referenceDetailsData.code ?? ''} name="code" required /></label>
                    <label>Loại<input readOnly value={referenceDetailsData.type === 'manufacturer' ? 'Nhà sản xuất' : 'Nhà cung cấp'} /></label>
                  </>
                )}
                <div className="api-form__actions">
                  <button className="button button--primary" disabled={referenceDetailsSubmitting} type="submit">{referenceDetailsSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
                  <button className="button button--secondary" disabled={referenceDetailsSubmitting} onClick={() => setReferenceDetailsEditing(false)} type="button">Hủy</button>
                </div>
              </form>
            )}
            {referenceDetailsData && !referenceDetailsEditing && (
              <dl className="reference-detail-list">
                {(referenceDetails.type === 'category'
                  ? [
                    ['Tên', referenceDetailsData.name],
                    ['Mã', referenceDetailsData.code],
                    ['Mô tả', referenceDetailsData.description],
                    ['Chu kỳ bảo trì', referenceDetailsData.intervalValue && referenceDetailsData.intervalUnit ? `${referenceDetailsData.intervalValue} ${referenceDetailsData.intervalUnit}` : null],
                    ['Khấu hao tối thiểu (tháng)', referenceDetailsData.depreciationPeriodMinMonths],
                    ['Khấu hao tối đa (tháng)', referenceDetailsData.depreciationPeriodMaxMonths],
                    ['Trạng thái', referenceDetailsData.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'],
                    ['Ngày tạo', formatDate(referenceDetailsData.createdAt ?? referenceDetailsData.created_at)],
                    ['Cập nhật lần cuối', formatDate(referenceDetailsData.updatedAt ?? referenceDetailsData.updated_at)],
                  ]
                  : [
                    ['Tên', referenceDetailsData.name],
                    ['Mã', referenceDetailsData.code],
                    ['Loại', referenceDetailsData.type === 'manufacturer' ? 'Nhà sản xuất' : referenceDetailsData.type === 'supplier' ? 'Nhà cung cấp' : referenceDetailsData.type],
                    ['Ngày tạo', formatDate(referenceDetailsData.createdAt ?? referenceDetailsData.created_at)],
                    ['Cập nhật lần cuối', formatDate(referenceDetailsData.updatedAt ?? referenceDetailsData.updated_at)],
                  ]).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value === null || value === undefined || value === '' ? '—' : value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="reference-modal__footer">
              {canManage && referenceDetailsData && !referenceDetailsEditing && (
                <>
                  <div className="row-actions">
                    <button className="button button--primary" disabled={referenceDetailsSubmitting} onClick={() => setReferenceDetailsEditing(true)} type="button">Sửa {referenceDetails.type === 'category' ? 'danh mục' : 'nguồn'}</button>
                    <button className="button button--secondary" disabled={referenceDetailsSubmitting} onClick={handleDeleteReference} type="button">Xóa</button>
                  </div>
                  <button className="button button--secondary" disabled={referenceDetailsSubmitting} onClick={closeReferenceDetails} type="button">Hủy</button>
                </>
              )}
              {(!canManage || !referenceDetailsData) && (
                <button className="button button--secondary" disabled={referenceDetailsSubmitting} onClick={closeReferenceDetails} type="button">Hủy</button>
              )}
            </div>
          </section>
        </div>
      )}
      {referenceDialogType && (
        <div className="reference-modal-backdrop" onClick={closeReferenceDialog} role="presentation">
          <section
            aria-labelledby="reference-modal-title"
            aria-modal="true"
            className="reference-modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="reference-modal__header">
              <h2 id="reference-modal-title">
                Thêm {referenceDialogType === 'category' ? 'danh mục' : referenceDialogType === 'manufacturer' ? 'nhà sản xuất' : 'nhà cung cấp'}
              </h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" disabled={referenceSubmitting} onClick={closeReferenceDialog} type="button"><X size={18} /></button>
            </div>
            <form className="api-form reference-modal__form" onSubmit={handleCreateReference}>
              <label><span className="form-label-title">Tên<span aria-hidden="true" className="required-mark">*</span></span><input autoComplete="organization" name="name" required /></label>
              <label><span className="form-label-title">Mã<span aria-hidden="true" className="required-mark">*</span></span><input name="code" required /></label>
              {referenceDialogType === 'category' && (
                <>
                  <label className="api-form__wide">Mô tả<input name="description" /></label>
                  <label>Chu kỳ bảo trì<input min="1" name="intervalValue" step="1" type="number" /></label>
                  <label>Đơn vị chu kỳ
                    <select defaultValue="" name="intervalUnit">
                      <option value="">Không thiết lập</option>
                      <option value="day">Ngày</option>
                      <option value="week">Tuần</option>
                      <option value="month">Tháng</option>
                      <option value="year">Năm</option>
                    </select>
                  </label>
                  <label>Khấu hao tối thiểu (tháng)<input min="1" name="depreciationPeriodMinMonths" step="1" type="number" /></label>
                  <label>Khấu hao tối đa (tháng)<input min="1" name="depreciationPeriodMaxMonths" step="1" type="number" /></label>
                </>
              )}
              <div className="api-form__actions">
                <button className="button button--primary" disabled={referenceSubmitting} type="submit">{referenceSubmitting ? 'Đang lưu...' : 'Lưu'}</button>
                <button className="button button--secondary" disabled={referenceSubmitting} onClick={closeReferenceDialog} type="button">Đóng</button>
              </div>
            </form>
          </section>
        </div>
      )}
      <FilterPanel panel={filterPanel}>
      <form className="equipment-filter-groups" onSubmit={applyFilters}>
        <section className="equipment-filter-group">
          <h3>Tìm kiếm và trạng thái</h3>
          <div className="equipment-filter-group__fields">
            <label>Từ khóa
              <ClearableFilter label="từ khóa" onClear={() => setFilters((current) => ({ ...current, search: '' }))} value={filters.search}>
                <input onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} value={filters.search} />
              </ClearableFilter>
            </label>
            <label>Trạng thái
              <ClearableFilter kind="select" label="trạng thái" onClear={() => setFilters((current) => ({ ...current, state: '' }))} value={filters.state}>
                <select onChange={(event) => setFilters((current) => ({ ...current, state: event.target.value }))} value={filters.state}>
                  <option value="">Tất cả</option>
                  {Object.entries(equipmentStates).map(([state, label]) => <option key={state} value={state}>{label}</option>)}
                </select>
              </ClearableFilter>
            </label>
          </div>
        </section>
        <section className="equipment-filter-group">
          <h3>Thông tin thiết bị</h3>
          <div className="equipment-filter-group__fields">
            <label>Danh mục
              <ClearableFilter kind="searchable" label="danh mục" onClear={() => setFilters((current) => ({ ...current, categoryId: '' }))} value={filters.categoryId}>
                <SearchableSelect onChange={(categoryId) => setFilters((current) => ({ ...current, categoryId }))} options={makeReferenceOptions(referenceData.categories, 'Tất cả danh mục')} value={filters.categoryId} />
              </ClearableFilter>
            </label>
            <label>Nhà sản xuất
              <ClearableFilter kind="searchable" label="nhà sản xuất" onClear={() => setFilters((current) => ({ ...current, manufacturerId: '' }))} value={filters.manufacturerId}>
                <SearchableSelect onChange={(manufacturerId) => setFilters((current) => ({ ...current, manufacturerId }))} options={makeReferenceOptions(referenceData.manufacturers, 'Tất cả nhà sản xuất')} value={filters.manufacturerId} />
              </ClearableFilter>
            </label>
            <label>Nhà cung cấp
              <ClearableFilter kind="searchable" label="nhà cung cấp" onClear={() => setFilters((current) => ({ ...current, supplierId: '' }))} value={filters.supplierId}>
                <SearchableSelect onChange={(supplierId) => setFilters((current) => ({ ...current, supplierId }))} options={makeReferenceOptions(referenceData.suppliers, 'Tất cả nhà cung cấp')} value={filters.supplierId} />
              </ClearableFilter>
            </label>
          </div>
        </section>
        <section className="equipment-filter-group">
          <h3>Giá trị</h3>
          <div className="equipment-filter-group__fields">
            {renderPriceFilter('above', 'Từ')}
            {renderPriceFilter('below', 'Đến')}
          </div>
        </section>
        <section className="equipment-filter-group">
          <h3>Thời gian mua</h3>
          <div className="equipment-filter-group__fields">
            {renderPurchaseDateFilter('from', 'Từ ngày')}
            {renderPurchaseDateFilter('to', 'Đến ngày')}
          </div>
        </section>
        <div className="equipment-filter-actions">
          <button className="button button--primary" type="submit">Lọc</button>
          <button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button>
        </div>
      </form>
      </FilterPanel>
      <ApiTable columns={columns} error={error} loading={loading} onRetry={reload} rows={rows} />
      {data && !error && (
        <div className="pagination-bar">
          <span>Hiển thị {rows.length ? (page - 1) * data.limit + 1 : 0}–{(page - 1) * data.limit + rows.length} / {data.total} thiết bị</span>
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
