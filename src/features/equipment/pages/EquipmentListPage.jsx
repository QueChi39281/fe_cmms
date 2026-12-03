import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Plus, Upload, X } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { changeEquipmentState, createDeviceCategory, createDeviceSource, createEquipment, getDeviceCategories, getDeviceEmployeeAssignments, getDeviceSources, getEquipment, getEquipmentById } from '../../../services/api/equipment.js'
import { equipmentStates, stateTransitions } from '../equipment.constants.js'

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

function formatDate(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat('vi-VN').format(parsed)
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
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [feedback, setFeedback] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [createAttempted, setCreateAttempted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [referenceData, setReferenceData] = useState({ categories: [], manufacturers: [], suppliers: [] })
  const [referenceErrors, setReferenceErrors] = useState({})
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [referenceDialogType, setReferenceDialogType] = useState(null)
  const [referenceSubmitting, setReferenceSubmitting] = useState(false)
  const [referenceFeedback, setReferenceFeedback] = useState(null)
  const [showExcelImportDialog, setShowExcelImportDialog] = useState(false)
  const [excelImporting, setExcelImporting] = useState(false)
  const [excelExporting, setExcelExporting] = useState(false)
  const [excelTemplateLoading, setExcelTemplateLoading] = useState(false)
  const [excelImportProgress, setExcelImportProgress] = useState('')
  const [excelDialogFeedback, setExcelDialogFeedback] = useState(null)
  const excelInput = useRef(null)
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
        if (active) setEmployeeDevicesError(requestError)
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
  const rows = data?.items ?? []
  const loading = isEquipmentUser ? responseLoading || (!responseError && employeeDevicesLoading) : responseLoading
  const error = isEquipmentUser ? responseError || employeeDevicesError : responseError
  const reload = isEquipmentUser ? reloadEmployeeDevices : reloadResponse

  useEffect(() => {
    let active = true
    const requests = [
      getDeviceCategories('?page=1&limit=100'),
      getDeviceSources('?page=1&limit=100&type=manufacturer'),
      getDeviceSources('?page=1&limit=100&type=supplier'),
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

  async function handleCreateReference(event) {
    event.preventDefault()
    if (!referenceDialogType) return
    const formData = new FormData(event.currentTarget)
    setReferenceSubmitting(true)
    setReferenceFeedback(null)
    try {
      const payload = {
        name: String(formData.get('name')).trim(),
        code: String(formData.get('code')).trim(),
      }
      if (referenceDialogType === 'category') {
        const category = await createDeviceCategory(payload)
        setReferenceData((current) => ({
          ...current,
          categories: [...current.categories, category].sort((a, b) => a.code.localeCompare(b.code)),
        }))
        setReferenceErrors((current) => ({ ...current, categories: null }))
        setReferenceFeedback({ type: 'success', text: 'Đã thêm danh mục vào danh sách.' })
      } else {
        const source = await createDeviceSource({ ...payload, type: referenceDialogType })
        const field = referenceDialogType === 'manufacturer' ? 'manufacturers' : 'suppliers'
        setReferenceData((current) => ({
          ...current,
          [field]: [...current[field], source].sort((a, b) => a.code.localeCompare(b.code)),
        }))
        setReferenceErrors((current) => ({ ...current, [field]: null }))
        setReferenceFeedback({
          type: 'success',
          text: `Đã thêm ${referenceDialogType === 'manufacturer' ? 'nhà sản xuất' : 'nhà cung cấp'} vào danh sách.`,
        })
      }
      setReferenceDialogType(null)
    } catch (requestError) {
      setReferenceFeedback({ type: 'error', text: requestError.message })
    } finally {
      setReferenceSubmitting(false)
    }
  }

  function openReferenceDialog(type) {
    setReferenceFeedback(null)
    setReferenceDialogType(type)
  }

  function closeReferenceDialog() {
    if (referenceSubmitting) return
    setReferenceDialogType(null)
    setReferenceFeedback(null)
  }

  async function handleCreate(event) {
    event.preventDefault()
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

    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    setFeedback(null)
    try {
      const payload = {
        categoryId: Number(formData.get('categoryId')),
        manufacturerId: Number(formData.get('manufacturerId')),
        supplierId: Number(formData.get('supplierId')),
        code: String(formData.get('code')).trim(),
      }
      for (const field of ['model', 'serialNumber', 'installLocation', 'manufactureDate', 'purchaseDate', 'purchasePrice', 'originalCost']) {
        const value = String(formData.get(field) ?? '').trim()
        if (value) payload[field] = value
      }
      await createEquipment(payload)
      event.currentTarget.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã thêm thiết bị.' })
      setPage(1)
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleStateChange(device, newState) {
    setFeedback(null)
    try {
      await changeEquipmentState(device.id, newState)
      setFeedback({ type: 'success', text: `Đã cập nhật trạng thái thiết bị ${device.code}.` })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
      reload()
    }
  }

  async function handleExcelImport(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setExcelImporting(true)
    setExcelImportProgress('Đang đọc file Excel...')
    setFeedback(null)
    try {
      const { readEquipmentImport } = await import('../utils/equipmentExcel.js')
      const importedRows = await readEquipmentImport(file)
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

      setFeedback({
        type: failures.length ? 'error' : 'success',
        text: `Đã nhập ${created}/${importedRows.length} thiết bị.${failures.length ? ` Có ${failures.length} dòng không nhập được.` : ''}`,
        errors: failures.slice(0, 8),
        remainingErrors: Math.max(0, failures.length - 8),
      })
      if (created > 0) {
        if (page === 1) reload()
        else setPage(1)
      }
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setExcelImporting(false)
      setExcelImportProgress('')
      setShowExcelImportDialog(false)
    }
  }

  async function handleExcelExport() {
    setExcelExporting(true)
    setFeedback(null)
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
      setFeedback({ type: 'success', text: `Đã xuất ${devices.length} thiết bị ra Excel.` })
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setExcelExporting(false)
    }
  }

  async function handleDownloadExcelTemplate() {
    setExcelTemplateLoading(true)
    setExcelDialogFeedback(null)
    try {
      const { downloadEquipmentTemplate } = await import('../utils/equipmentExcel.js')
      await downloadEquipmentTemplate()
      setExcelDialogFeedback({ type: 'success', text: 'Đã tải file mẫu nhập thiết bị.' })
    } catch (requestError) {
      setExcelDialogFeedback({ type: 'error', text: requestError.message })
    } finally {
      setExcelTemplateLoading(false)
    }
  }

  function closeExcelImportDialog() {
    if (excelImporting) return
    setShowExcelImportDialog(false)
    setExcelDialogFeedback(null)
  }

  function applyFilters(event) {
    event.preventDefault()
    setPage(1)
    setAppliedFilters({ ...filters })
  }

  function clearFilters() {
    setFilters(initialFilters)
    setAppliedFilters(initialFilters)
    setPage(1)
  }

  const columns = [
    { key: 'code', label: 'Mã thiết bị', sortable: true, render: (device) => <Link className="device-code-link" to={`/${role.id}/equipment/${device.id}`}>{device.code}</Link> },
    { key: 'model', label: 'Model', sortable: true, render: (device) => device.model || '—' },
    { key: 'category', label: 'Danh mục', sortable: true, sortValue: (device) => device.category?.name, render: (device) => device.category?.name || '—' },
    { key: 'manufacturer', label: 'Nhà sản xuất', sortable: true, sortValue: (device) => device.manufacturer?.name, render: (device) => device.manufacturer?.name || '—' },
    { key: 'supplier', label: 'Nhà cung cấp', sortable: true, sortValue: (device) => device.supplier?.name, render: (device) => device.supplier?.name || '—' },
    { key: 'installLocation', label: 'Vị trí lắp đặt', sortable: true, render: (device) => device.installLocation || '—' },
    { key: 'serialNumber', label: 'Số serial', sortable: true, render: (device) => device.serialNumber || '—' },
    { key: 'manufactureDate', label: 'Ngày sản xuất', sortable: true, sortValue: (device) => device.manufactureDate ? new Date(device.manufactureDate).getTime() : null, render: (device) => formatDate(device.manufactureDate) },
    { key: 'purchaseDate', label: 'Ngày mua', sortable: true, sortValue: (device) => device.purchaseDate ? new Date(device.purchaseDate).getTime() : null, render: (device) => formatDate(device.purchaseDate) },
    { key: 'purchasePrice', label: 'Giá mua', sortable: true, sortValue: (device) => Number(device.purchasePrice), render: (device) => device.purchasePrice ? `${new Intl.NumberFormat('vi-VN').format(Number(device.purchasePrice))} đ` : '—' },
    { key: 'state', label: 'Trạng thái', sortable: true, render: (device) => canManage ? (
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
        <div><p className="eyebrow">{role.label}</p><h1>{isEquipmentUser ? 'Thiết bị của tôi' : 'Thiết bị'}</h1><p className="page-description">{isEquipmentUser ? 'Danh sách chỉ gồm thiết bị đang được cấp phát cho bạn.' : 'Tra cứu thiết bị theo bộ lọc của API và xem hồ sơ, lịch sử trạng thái.'}</p></div>
        <div className="row-actions equipment-excel-toolbar">
          <button className="button button--secondary" disabled={excelExporting || excelImporting || (isEquipmentUser && (loading || error))} onClick={handleExcelExport} type="button"><Download size={15} />{excelExporting ? 'Đang xuất...' : 'Xuất Excel'}</button>
          {canManage && (
            <>
              <button className="button button--secondary" disabled={excelImporting} onClick={() => { setFeedback(null); setExcelDialogFeedback(null); setShowExcelImportDialog(true) }} type="button"><Upload size={15} />Nhập Excel</button>
              <button className="button button--primary" onClick={() => { setShowForm((visible) => !visible); setCreateAttempted(false) }} type="button"><Plus size={16} /> Thêm thiết bị</button>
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
            <p className="page-description">Dùng file .xlsx theo mẫu. Các ID danh mục, nhà sản xuất và nhà cung cấp phải tồn tại.</p>
            <div className="equipment-import-modal__actions">
              <button className="button button--secondary" disabled={excelTemplateLoading || excelImporting} onClick={handleDownloadExcelTemplate} type="button"><Download size={15} />{excelTemplateLoading ? 'Đang tạo file mẫu...' : 'Tải file mẫu'}</button>
              <button className="button button--primary" disabled={excelImporting || excelTemplateLoading} onClick={() => excelInput.current?.click()} type="button"><Upload size={15} />Chọn file Excel</button>
              <input accept=".xlsx" hidden onChange={handleExcelImport} ref={excelInput} type="file" />
            </div>
            {excelImportProgress && <p className="page-description" role="status">{excelImportProgress}</p>}
            {excelDialogFeedback && <p className={`api-feedback api-feedback--${excelDialogFeedback.type}`} role={excelDialogFeedback.type === 'error' ? 'alert' : 'status'}>{excelDialogFeedback.text}</p>}
            <div className="equipment-import-modal__footer">
              <button className="button button--secondary" disabled={excelImporting} onClick={closeExcelImportDialog} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}
      {showForm && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Thêm thiết bị</h2>
          <label>Mã thiết bị<input name="code" required /></label>
          <label>Danh mục
            <div className="api-form__field-control">
              <select defaultValue="" name="categoryId" required><option disabled value="">Chọn danh mục</option>{referenceData.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
              <button aria-label="Thêm danh mục" className="button button--secondary api-form__add-button" onClick={() => openReferenceDialog('category')} title="Thêm danh mục" type="button"><Plus size={16} /></button>
            </div>
          </label>
          <label>Nhà sản xuất
            <div className="api-form__field-control">
              <select defaultValue="" name="manufacturerId" required><option disabled value="">{referenceErrors.manufacturers ? 'Không tải được danh sách' : referenceData.manufacturers.length ? 'Chọn nhà sản xuất' : referencesLoading ? 'Đang tải...' : 'Chưa có nhà sản xuất'}</option>{referenceData.manufacturers.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select>
              <button aria-label="Thêm nhà sản xuất" className="button button--secondary api-form__add-button" onClick={() => openReferenceDialog('manufacturer')} title="Thêm nhà sản xuất" type="button"><Plus size={16} /></button>
            </div>
          </label>
          <label>Nhà cung cấp
            <div className="api-form__field-control">
              <select defaultValue="" name="supplierId" required><option disabled value="">{referenceErrors.suppliers ? 'Không tải được danh sách' : referenceData.suppliers.length ? 'Chọn nhà cung cấp' : referencesLoading ? 'Đang tải...' : 'Chưa có nhà cung cấp'}</option>{referenceData.suppliers.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select>
              <button aria-label="Thêm nhà cung cấp" className="button button--secondary api-form__add-button" onClick={() => openReferenceDialog('supplier')} title="Thêm nhà cung cấp" type="button"><Plus size={16} /></button>
            </div>
          </label>
          <label>Model<input name="model" /></label>
          <label>Số serial<input name="serialNumber" /></label>
          <label>Ngày sản xuất<input name="manufactureDate" type="date" /></label>
          <label>Ngày mua<input name="purchaseDate" type="date" /></label>
          <label>Giá mua<input min="0" name="purchasePrice" step="0.01" type="number" /></label>
          <label>Nguyên giá<input min="0" name="originalCost" step="0.01" type="number" /></label>
          <label className="api-form__wide">Vị trí lắp đặt<input name="installLocation" /></label>
          {createAttempted && referenceErrors.categories && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Không tải được danh mục thiết bị: {referenceErrors.categories.message}</p>}
          {createAttempted && referenceErrors.manufacturers && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Không tải được nhà sản xuất: {referenceErrors.manufacturers.message}</p>}
          {createAttempted && referenceErrors.suppliers && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Không tải được nhà cung cấp: {referenceErrors.suppliers.message}</p>}
          {createAttempted && !referenceErrors.categories && !referenceData.categories.length && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Chưa có danh mục thiết bị. Hãy thêm danh mục trước khi tạo thiết bị.</p>}
          {createAttempted && !referenceErrors.manufacturers && !referenceData.manufacturers.length && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Chưa có nhà sản xuất. Hãy thêm nhà sản xuất trước khi tạo thiết bị.</p>}
          {createAttempted && !referenceErrors.suppliers && !referenceData.suppliers.length && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Chưa có nhà cung cấp. Hãy thêm nhà cung cấp trước khi tạo thiết bị.</p>}
          <div className="api-form__actions"><button className="button button--primary" disabled={submitting || referencesLoading} onClick={() => setCreateAttempted(true)} type="submit">{submitting ? 'Đang lưu...' : 'Thêm thiết bị'}</button><button className="button button--secondary" onClick={() => { setShowForm(false); setCreateAttempted(false) }} type="button">Hủy</button></div>
        </form>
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
              <label>Tên<input autoComplete="organization" name="name" required /></label>
              <label>Mã<input name="code" required /></label>
              {referenceFeedback && <p className={`api-feedback api-feedback--${referenceFeedback.type} api-form__wide`} role="alert">{referenceFeedback.text}</p>}
              <div className="api-form__actions">
                <button className="button button--primary" disabled={referenceSubmitting} type="submit">{referenceSubmitting ? 'Đang lưu...' : 'Lưu'}</button>
                <button className="button button--secondary" disabled={referenceSubmitting} onClick={closeReferenceDialog} type="button">Đóng</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {referenceFeedback && !referenceDialogType && <div className={`api-feedback api-feedback--${referenceFeedback.type}`} role="status">{referenceFeedback.text}</div>}
      <form className="filter-grid" onSubmit={applyFilters}>
        <label>Từ khóa (mã/model/serial/vị trí)<input onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} value={filters.search} /></label>
        <label>Danh mục<select onChange={(event) => setFilters((current) => ({ ...current, categoryId: event.target.value }))} value={filters.categoryId}><option value="">Tất cả danh mục</option>{referenceData.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label>Nhà sản xuất<select onChange={(event) => setFilters((current) => ({ ...current, manufacturerId: event.target.value }))} value={filters.manufacturerId}><option value="">Tất cả nhà sản xuất</option>{referenceData.manufacturers.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
        <label>Nhà cung cấp<select onChange={(event) => setFilters((current) => ({ ...current, supplierId: event.target.value }))} value={filters.supplierId}><option value="">Tất cả nhà cung cấp</option>{referenceData.suppliers.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
        <label>Trạng thái<select onChange={(event) => setFilters((current) => ({ ...current, state: event.target.value }))} value={filters.state}><option value="">Tất cả trạng thái</option>{Object.entries(equipmentStates).map(([state, label]) => <option key={state} value={state}>{label}</option>)}</select></label>
        <label>Giá mua từ<input min="0" onChange={(event) => setFilters((current) => ({ ...current, above: event.target.value }))} step="0.01" type="number" value={filters.above} /></label>
        <label>Giá mua đến<input min="0" onChange={(event) => setFilters((current) => ({ ...current, below: event.target.value }))} step="0.01" type="number" value={filters.below} /></label>
        <label>Ngày mua từ<input onChange={(event) => setFilters((current) => ({ ...current, from: event.target.value }))} type="date" value={filters.from} /></label>
        <label>Ngày mua đến<input onChange={(event) => setFilters((current) => ({ ...current, to: event.target.value }))} type="date" value={filters.to} /></label>
        <div className="filter-grid__actions"><button className="button button--primary" type="submit">Lọc thiết bị</button><button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button></div>
      </form>
      {feedback && (
        <div className={`api-feedback api-feedback--${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          <p>{feedback.text}</p>
          {feedback.errors?.length > 0 && <ul>{feedback.errors.map((message) => <li key={message}>{message}</li>)}</ul>}
          {feedback.remainingErrors > 0 && <p>Còn {feedback.remainingErrors} lỗi khác chưa hiển thị.</p>}
        </div>
      )}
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
