import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Camera, Download, Eye, Pencil, Plus, Save, Trash2, Upload, X } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import ImageThumbnail from '../../../components/common/ImageThumbnail.jsx'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import SearchableSelect from '../../../components/forms/SearchableSelect.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { getDeviceSourceById, getDeviceSources } from '../../../services/api/equipment.js'
import {
  createInventoryItem,
  createInventoryBatch,
  deleteInventoryImage,
  getInventoryItemById,
  getInventoryItems,
  updateInventoryItem,
  uploadInventoryImage,
} from '../../../services/api/inventory.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { formatDate } from '../../../utils/formatters.js'
import { getImageUploadError, IMAGE_UPLOAD_ACCEPT } from '../../../utils/imageUploadConstraints.js'

const initialFilters = { search: '', unit: '' }

function formatImportDateInput(digits) {
  return digits.length === 8 ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}` : digits
}

function importDateToIso(value) {
  const digits = value.replace(/\D/g, '')
  return `${digits.slice(4)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`
}

function importDateFromIso(value) {
  const [year, month, day] = value.split('-')
  return year && month && day ? `${day}${month}${year}` : ''
}

function importDateKey(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function getImportDateBounds() {
  const today = new Date()
  const earliest = new Date(today.getFullYear() - 100, today.getMonth(), today.getDate())
  return {
    min: importDateKey(earliest.getFullYear(), earliest.getMonth() + 1, earliest.getDate()),
    max: importDateKey(today.getFullYear(), today.getMonth() + 1, today.getDate()),
  }
}

function getImportDateError(value) {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  if (digits.length !== 8) return 'Nhập đủ 8 chữ số ngày theo định dạng DDMMYYYY.'

  const day = Number(digits.slice(0, 2))
  const month = Number(digits.slice(2, 4))
  const year = Number(digits.slice(4))
  const date = new Date(0)
  date.setHours(0, 0, 0, 0)
  date.setFullYear(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return 'Ngày nhập không hợp lệ.'
  }

  const bounds = getImportDateBounds()
  const dateKey = importDateKey(year, month, day)
  if (dateKey > bounds.max) return 'Ngày nhập không được ở tương lai.'
  if (dateKey < bounds.min) return 'Ngày nhập không được trước 100 năm.'
  return ''
}

async function fetchAllInventoryItems() {
  const items = []
  let page = 1
  let total = 0
  do {
    const result = await getInventoryItems(`?page=${page}&limit=100`)
    if (!Array.isArray(result?.items) || !Number.isFinite(Number(result.total))) {
      throw new Error('Dữ liệu danh sách vật tư không đúng định dạng.')
    }
    items.push(...result.items)
    total = Number(result.total)
    if (items.length >= total) break
    if (!result.items.length) throw new Error('Không thể tải đủ danh sách vật tư.')
    page += 1
  } while (items.length < total)
  return items
}

export default function InventoryPage({ role }) {
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const [showBatchForm, setShowBatchForm] = useState(false)
  const [batchItems, setBatchItems] = useState([])
  const [importDateDigits, setImportDateDigits] = useState('')
  const [importDateEditing, setImportDateEditing] = useState(false)
  const importDateTextInput = useRef(null)
  const importDatePickerInput = useRef(null)
  const [batchItemsLoading, setBatchItemsLoading] = useState(false)
  const [batchItemsError, setBatchItemsError] = useState(null)
  const [batchItemsReload, setBatchItemsReload] = useState(0)
  const [batchSubmitting, setBatchSubmitting] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [detailsId, setDetailsId] = useState(null)
  const [detailsData, setDetailsData] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState(null)
  const [detailsReloadKey, setDetailsReloadKey] = useState(0)
  const [referenceData, setReferenceData] = useState({ manufacturers: [], suppliers: [] })
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [referencesError, setReferencesError] = useState(null)
  const [sourceDetails, setSourceDetails] = useState(null)
  const [sourceDetailsData, setSourceDetailsData] = useState(null)
  const [sourceDetailsLoading, setSourceDetailsLoading] = useState(false)
  const [sourceDetailsError, setSourceDetailsError] = useState(null)
  const [sourceDetailsReloadKey, setSourceDetailsReloadKey] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [imageUploading, setImageUploading] = useState(false)
  const [deletingImageId, setDeletingImageId] = useState(null)
  const [importing, setImporting] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [templateLoading, setTemplateLoading] = useState(false)
  const [importProgress, setImportProgress] = useState('')
  const [exporting, setExporting] = useState(false)
  const importInput = useRef(null)
  const imageInput = useRef(null)
  const imageCaptureInput = useRef(null)
  const canManage = role.id === 'admin' || role.id === 'manager'

  const listUrl = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' })
    Object.entries(appliedFilters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    return `/items?${params}`
  }, [appliedFilters, page])
  const { data, loading, error, reload } = useApi(listUrl)
  const rows = data?.items ?? []
  const importDateBounds = getImportDateBounds()
  const importDatePickerValue = importDateDigits.length === 8 && !getImportDateError(importDateDigits)
    ? importDateToIso(importDateDigits)
    : ''

  useEffect(() => {
    if (!showBatchForm || !canManage) return undefined
    let active = true
    fetchAllInventoryItems()
      .then((items) => {
        if (active) setBatchItems(items)
      })
      .catch((requestError) => {
        if (active) setBatchItemsError(requestError)
      })
      .finally(() => active && setBatchItemsLoading(false))
    return () => { active = false }
  }, [batchItemsReload, canManage, showBatchForm])

  useEffect(() => {
    let active = true
    Promise.all([
      getDeviceSources('?type=manufacturer'),
      getDeviceSources('?type=supplier'),
    ])
      .then(([manufacturers, suppliers]) => {
        if (!Array.isArray(manufacturers?.items) || !Array.isArray(suppliers?.items)) {
          throw new Error('Danh sách nhà sản xuất hoặc nhà cung cấp không đúng định dạng.')
        }
        if (active) {
          setReferenceData({ manufacturers: manufacturers.items, suppliers: suppliers.items })
          setReferencesError(null)
        }
      })
      .catch((requestError) => {
        if (active) {
          setReferencesError(requestError)
          notifyRequestError(requestError)
        }
      })
      .finally(() => active && setReferencesLoading(false))
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (detailsId === null) return undefined
    let active = true
    getInventoryItemById(detailsId)
      .then((result) => {
        if (active) setDetailsData(result)
      })
      .catch((requestError) => {
        if (active) setDetailsError(requestError)
      })
      .finally(() => {
        if (active) setDetailsLoading(false)
      })
    return () => { active = false }
  }, [detailsId, detailsReloadKey])

  useEffect(() => {
    if (!sourceDetails) return undefined
    let active = true
    getDeviceSourceById(sourceDetails.id)
      .then((result) => {
        if (active) setSourceDetailsData(result)
      })
      .catch((requestError) => {
        if (active) setSourceDetailsError(requestError)
      })
      .finally(() => {
        if (active) setSourceDetailsLoading(false)
      })
    return () => { active = false }
  }, [sourceDetails, sourceDetailsReloadKey])

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setSubmitting(true)
    try {
      await createInventoryItem({
        manufacturerId: Number(formData.get('manufacturerId')),
        supplierId: Number(formData.get('supplierId')),
        name: String(formData.get('name')).trim(),
        code: String(formData.get('code')).trim(),
        unit: String(formData.get('unit')).trim(),
        description: String(formData.get('description')).trim(),
        minimum: Number(formData.get('minimum')),
      })
      form.reset()
      setShowForm(false)
      notifyToast('success', 'Đã thêm vật tư vào kho.')
      setPage(1)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleBatchCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(event.currentTarget)
    const importDate = String(formData.get('importDate') ?? '')
    const importDateError = getImportDateError(importDate)
    const importDateField = form.elements.namedItem('importDate')
    importDateField.setCustomValidity(importDateError)
    if (importDateError) {
      importDateField.reportValidity()
      return
    }

    setBatchSubmitting(true)
    try {
      await createInventoryBatch({
        itemId: Number(formData.get('itemId')),
        quantity: Number(formData.get('quantity')),
        unitPrice: String(formData.get('unitPrice') ?? '').trim(),
        importDate: importDateToIso(importDate),
      })
      setShowBatchForm(false)
      setImportDateDigits('')
      setImportDateEditing(false)
      notifyToast('success', 'Đã nhập linh kiện vào kho.')
      setPage(1)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setBatchSubmitting(false)
    }
  }

  function toggleBatchForm() {
    setShowForm(false)
    setEditingItem(null)
    setImportDateDigits('')
    setImportDateEditing(false)
    if (!showBatchForm) {
      setBatchItemsLoading(true)
      setBatchItemsError(null)
    }
    setShowBatchForm((visible) => !visible)
  }

  function handleImportDateInputChange(event) {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 8)
    setImportDateDigits(digits)
    event.target.setCustomValidity(getImportDateError(digits))
  }

  function handleImportDatePickerChange(event) {
    const digits = importDateFromIso(event.target.value)
    setImportDateDigits(digits)
    setImportDateEditing(false)
    importDateTextInput.current?.setCustomValidity(getImportDateError(digits))
  }

  function openImportDatePicker() {
    const picker = importDatePickerInput.current
    if (typeof picker?.showPicker === 'function') picker.showPicker()
    else picker?.click()
  }

  async function handleUpdate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setSubmitting(true)
    try {
      await updateInventoryItem(editingItem.id, {
        name: String(formData.get('name')).trim(),
        code: String(formData.get('code')).trim(),
        unit: String(formData.get('unit')).trim(),
        description: String(formData.get('description')).trim(),
        ...(formData.get('minimum') ? { minimum: Number(formData.get('minimum')) } : {}),
      })
      setEditingItem(null)
      notifyToast('success', 'Đã cập nhật thông tin vật tư.')
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleImageUpload(event) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!files.length || !editingItem) return

    setImageUploading(true)
    let uploadedCount = 0
    const failures = []
    try {
      for (const file of files) {
        const validationError = getImageUploadError(file)
        if (validationError) {
          failures.push(`${file.name}: ${validationError}`)
          continue
        }
        try {
          await uploadInventoryImage(editingItem.id, file)
          uploadedCount += 1
        } catch (requestError) {
          failures.push(`${file.name}: ${requestError.message}`)
        }
      }

      if (uploadedCount) {
        reload()
        notifyToast('success', `Đã tải lên ${uploadedCount} ảnh vật tư.`)
        try {
          setEditingItem(await getInventoryItemById(editingItem.id))
        } catch (requestError) {
          failures.push(`Không thể tải lại chi tiết vật tư: ${requestError.message}`)
        }
      }
      if (failures.length) notifyRequestError(new Error(failures.join('\n')))
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setImageUploading(false)
    }
  }

  async function handleImageDelete(imageId) {
    setDeletingImageId(imageId)
    try {
      await deleteInventoryImage(editingItem.id, imageId)
      reload()
      notifyToast('success', 'Đã xóa ảnh vật tư.')
      setEditingItem(await getInventoryItemById(editingItem.id))
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setDeletingImageId(null)
    }
  }

  async function handleImportFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setImporting(true)
    setImportProgress('Đang đọc file Excel...')
    try {
      const { readInventoryImport } = await import('../utils/inventoryExcel.js')
      if (referencesLoading || referencesError) {
        throw new Error('Không tải được danh sách nhà sản xuất hoặc nhà cung cấp. Vui lòng thử lại sau.')
      }
      const importedRows = await readInventoryImport(file, referenceData)
      let created = 0
      const failures = []

      for (let index = 0; index < importedRows.length; index += 1) {
        const row = importedRows[index]
        setImportProgress(`Đang nhập ${index + 1}/${importedRows.length} dòng...`)
        if (row.errors.length) {
          failures.push(`Dòng ${row.rowNumber}: ${row.errors.join(', ')}.`)
          continue
        }
        try {
          await createInventoryItem(row.payload)
          created += 1
        } catch (requestError) {
          failures.push(`Dòng ${row.rowNumber} (${row.payload.code}): ${requestError.message}`)
        }
      }

      const summary = `Đã nhập ${created}/${importedRows.length} vật tư.${failures.length ? ` Có ${failures.length} dòng không nhập được.` : ''}`
      const details = failures.length ? `\n${failures.slice(0, 5).join('\n')}` : ''
      notifyToast(failures.length ? 'error' : 'success', `${summary}${details}`)
      if (created > 0) {
        if (page === 1) reload()
        else setPage(1)
      }
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setImporting(false)
      setImportProgress('')
      setShowImportDialog(false)
    }
  }

  async function handleExport() {
    setExporting(true)
    try {
      const exportParams = new URLSearchParams({ page: '1', limit: '100' })
      Object.entries(appliedFilters).forEach(([key, value]) => {
        if (value) exportParams.set(key, value)
      })
      const items = []
      let total = 0
      do {
        const result = await getInventoryItems(`?${exportParams}`)
        if (!Array.isArray(result?.items)) throw new Error('Dữ liệu vật tư trả về không đúng định dạng.')
        items.push(...result.items)
        total = result.total
        if (!result.items.length && items.length < total) {
          throw new Error('Không thể tải đủ dữ liệu vật tư để xuất Excel.')
        }
        exportParams.set('page', String(Number(exportParams.get('page')) + 1))
      } while (items.length < total)

      const { downloadInventoryExport } = await import('../utils/inventoryExcel.js')
      await downloadInventoryExport(items)
      notifyToast('success', `Đã xuất ${items.length} vật tư ra Excel.`)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setExporting(false)
    }
  }

  async function handleDownloadTemplate() {
    setTemplateLoading(true)
    try {
      const { downloadInventoryTemplate } = await import('../utils/inventoryExcel.js')
      await downloadInventoryTemplate()
      notifyToast('success', 'Đã tải file mẫu nhập vật tư.')
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setTemplateLoading(false)
    }
  }

  function closeImportDialog() {
    if (importing) return
    setShowImportDialog(false)
  }

  function openSourceDetails(type, source) {
    if (!source?.id) return
    setSourceDetails({ type, id: source.id })
    setSourceDetailsData(null)
    setSourceDetailsError(null)
    setSourceDetailsLoading(true)
  }

  function closeSourceDetails() {
    setSourceDetails(null)
    setSourceDetailsData(null)
    setSourceDetailsError(null)
  }

  function openItemDetails(itemId) {
    setDetailsId(itemId)
    setDetailsData(null)
    setDetailsError(null)
    setDetailsLoading(true)
  }

  function closeItemDetails() {
    setDetailsId(null)
    setDetailsData(null)
    setDetailsError(null)
  }

  function renderSourceLink(source, type) {
    if (!source?.id) return source?.name || '—'
    return (
      <button className="device-reference-link" onClick={() => openSourceDetails(type, source)} type="button">
        {[source.code, source.name].filter(Boolean).join(' — ') || '—'}
      </button>
    )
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
    { key: 'code', label: 'Mã vật tư', sortable: true, render: (item) => <strong>{item.code}</strong> },
    { key: 'name', label: 'Tên vật tư', sortable: true, render: (item) => item.name || '—' },
    { key: 'manufacturer', label: 'Nhà sản xuất', sortable: true, sortValue: (item) => item.manufacturer?.name, render: (item) => renderSourceLink(item.manufacturer, 'manufacturer') },
    { key: 'supplier', label: 'Nhà cung cấp', sortable: true, sortValue: (item) => item.supplier?.name, render: (item) => renderSourceLink(item.supplier, 'supplier') },
    { key: 'unit', label: 'Đơn vị tính', sortable: true, render: (item) => item.unit || '—' },
    { key: 'stock', label: 'Tồn kho', sortable: true, sortValue: (item) => item.stock, render: (item) => `${item.stock ?? 0} ${item.unit ?? ''}`.trim() },
    { key: 'minimum', label: 'Tồn tối thiểu', sortable: true, render: (item) => item.minimum },
    { key: 'isLow', label: 'Tình trạng', sortable: true, sortValue: (item) => Number(item.isLow), render: (item) => <span className={`status-label ${item.isLow ? 'status-label--amber' : 'status-label--green'}`}>{item.isLow ? 'Sắp hết' : 'Đủ hàng'}</span> },
    { key: 'description', label: 'Mô tả', sortable: true, render: (item) => item.description || '—' },
    { key: 'images', label: 'Hình ảnh', sortable: false, render: (item) => item.images?.length
      ? item.images.map((image, index) => <ImageThumbnail alt={image.fileName || `Ảnh vật tư ${index + 1}`} key={image.id} openOnClick src={image.url} />)
      : '—' },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>Vật tư</h1><p className="page-description">Theo dõi danh mục vật tư và số lượng tồn kho.</p></div>
        <div className="row-actions inventory-toolbar">
          <button className="button button--secondary" disabled={exporting || importing} onClick={handleExport} type="button"><Download size={15} />{exporting ? 'Đang xuất...' : 'Xuất Excel'}</button>
          {canManage && (
            <>
              <button className="button button--secondary" disabled={importing} onClick={() => setShowImportDialog(true)} type="button"><Upload size={15} />Nhập Excel</button>
              <button className="button button--primary" disabled={importing} onClick={() => { setShowBatchForm(false); setShowForm((visible) => !visible); setEditingItem(null) }} type="button"><Plus size={16} /> Thêm</button>
              <button className="button button--primary" disabled={importing || batchSubmitting} onClick={toggleBatchForm} type="button"><Plus size={16} /> Nhập</button>
            </>
          )}
        </div>
      </div>
      {showImportDialog && canManage && (
        <div
          className="reference-modal-backdrop"
          onClick={(event) => { if (event.target === event.currentTarget) closeImportDialog() }}
          role="presentation"
        >
          <section
            aria-labelledby="inventory-import-title"
            aria-modal="true"
            className="reference-modal inventory-import-modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="reference-modal__header">
              <h2 id="inventory-import-title">Nhập vật tư từ Excel</h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" disabled={importing} onClick={closeImportDialog} type="button"><X size={18} /></button>
            </div>
            <p className="page-description">Dùng file .xlsx theo mẫu. Chọn nhà sản xuất và nhà cung cấp bằng mã hoặc tên đang có.</p>
            <div className="inventory-import-modal__actions">
              <button className="button button--secondary" disabled={templateLoading || importing} onClick={handleDownloadTemplate} type="button"><Download size={15} />{templateLoading ? 'Đang tạo file mẫu...' : 'Tải file mẫu'}</button>
              <button className="button button--primary" disabled={importing || templateLoading} onClick={() => importInput.current?.click()} type="button"><Upload size={15} />Chọn file Excel</button>
              <input accept=".xlsx" hidden onChange={handleImportFile} ref={importInput} type="file" />
            </div>
            {importProgress && <p className="page-description" role="status">{importProgress}</p>}
            <div className="inventory-import-modal__footer">
              <button className="button button--secondary" disabled={importing} onClick={closeImportDialog} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}
      {showForm && canManage && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Thêm vật tư</h2>
          <label><FieldTitle required>Mã vật tư</FieldTitle><input name="code" required /></label>
          <label><FieldTitle required>Tên vật tư</FieldTitle><input name="name" required /></label>
          <label><FieldTitle required>Nhà sản xuất</FieldTitle>
            <SearchableSelect disabled={referencesLoading || Boolean(referencesError) || !referenceData.manufacturers.length} name="manufacturerId" options={referenceData.manufacturers.map((source) => ({ value: String(source.id), label: [source.code, source.name].filter(Boolean).join(' — ') || 'Chưa có tên', searchText: `${source.code ?? ''} ${source.name ?? ''}` }))} placeholder={referencesLoading ? 'Đang tải...' : 'Chọn nhà sản xuất'} required />
          </label>
          <label><FieldTitle required>Nhà cung cấp</FieldTitle>
            <SearchableSelect disabled={referencesLoading || Boolean(referencesError) || !referenceData.suppliers.length} name="supplierId" options={referenceData.suppliers.map((source) => ({ value: String(source.id), label: [source.code, source.name].filter(Boolean).join(' — ') || 'Chưa có tên', searchText: `${source.code ?? ''} ${source.name ?? ''}` }))} placeholder={referencesLoading ? 'Đang tải...' : 'Chọn nhà cung cấp'} required />
          </label>
          {referencesError && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Không tải được nhà sản xuất và nhà cung cấp. Hãy tải lại trang rồi thử lại.</p>}
          <label><FieldTitle required>Đơn vị tính</FieldTitle><input name="unit" placeholder="cái, hộp..." required /></label>
          <label><FieldTitle required>Tồn tối thiểu</FieldTitle><input defaultValue="1" min="1" name="minimum" required type="number" /></label>
          <label className="api-form__wide"><FieldTitle optional>Mô tả</FieldTitle><textarea name="description" /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang lưu...' : 'Thêm vật tư'}</button>
            <button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      {showBatchForm && canManage && (
        <form className="api-form" onSubmit={handleBatchCreate}>
          <h2>Nhập linh kiện</h2>
          <label><FieldTitle required>Linh kiện</FieldTitle>
            <SearchableSelect
              disabled={batchItemsLoading || Boolean(batchItemsError) || !batchItems.length}
              name="itemId"
              options={batchItems.map((item) => ({
                value: String(item.id),
                label: [item.code, item.name].filter(Boolean).join(' — ') || 'Chưa có tên',
                searchText: `${item.code ?? ''} ${item.name ?? ''}`,
              }))}
              placeholder={batchItemsLoading ? 'Đang tải linh kiện...' : batchItems.length ? 'Chọn linh kiện' : 'Chưa có linh kiện'}
              required
            />
          </label>
          <label><FieldTitle required>Số lượng nhập</FieldTitle><input min="1" name="quantity" required step="1" type="number" /></label>
          <label><FieldTitle required>Đơn giá</FieldTitle><input min="0" name="unitPrice" required step="0.01" type="number" /></label>
          <label><FieldTitle required>Ngày nhập</FieldTitle>
            <span className="date-input-control">
              <input
                inputMode="numeric"
                maxLength={importDateEditing ? 8 : 10}
                name="importDate"
                onBlur={() => setImportDateEditing(false)}
                onChange={handleImportDateInputChange}
                onFocus={() => setImportDateEditing(true)}
                placeholder="DDMMYYYY"
                ref={importDateTextInput}
                required
                type="text"
                value={importDateEditing ? importDateDigits : formatImportDateInput(importDateDigits)}
              />
              <button aria-label="Chọn ngày nhập từ lịch" className="date-input-control__button" onClick={openImportDatePicker} title="Chọn ngày nhập từ lịch" type="button"><CalendarDays aria-hidden="true" size={16} /></button>
              <input
                aria-hidden="true"
                max={importDateBounds.max}
                min={importDateBounds.min}
                onChange={handleImportDatePickerChange}
                ref={importDatePickerInput}
                tabIndex={-1}
                type="date"
                value={importDatePickerValue}
              />
            </span>
          </label>
          {batchItemsError && (
            <div className="api-feedback api-feedback--error api-form__wide" role="alert">
              <span>Không tải được danh sách linh kiện.</span>
              <button className="button button--secondary" onClick={() => {
                setBatchItemsLoading(true)
                setBatchItemsError(null)
                setBatchItemsReload((key) => key + 1)
              }} type="button">Thử lại</button>
            </div>
          )}
          {!batchItemsLoading && !batchItemsError && !batchItems.length && <p className="api-feedback api-feedback--error api-form__wide" role="alert">Chưa có vật tư trong kho để nhập linh kiện.</p>}
          <div className="api-form__actions">
            <button className="button button--primary" disabled={batchSubmitting || batchItemsLoading || Boolean(batchItemsError) || !batchItems.length} type="submit">{batchSubmitting ? 'Đang nhập...' : 'Nhập linh kiện'}</button>
            <button className="button button--secondary" disabled={batchSubmitting} onClick={() => setShowBatchForm(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      {editingItem && canManage && (
        <div className="reference-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !submitting && !imageUploading && !deletingImageId) setEditingItem(null) }} role="presentation">
          <section aria-labelledby="inventory-edit-title" aria-modal="true" className="reference-modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="reference-modal__header">
              <h2 id="inventory-edit-title">Cập nhật vật tư {editingItem.code}</h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" disabled={submitting || imageUploading || Boolean(deletingImageId)} onClick={() => setEditingItem(null)} type="button"><X size={18} /></button>
            </div>
            <form className="api-form reference-modal__form" onSubmit={handleUpdate}>
              <label><FieldTitle optional>Mã vật tư</FieldTitle><input defaultValue={editingItem.code} name="code" /></label>
              <label><FieldTitle optional>Tên vật tư</FieldTitle><input defaultValue={editingItem.name ?? ''} name="name" /></label>
              <label><FieldTitle optional>Đơn vị tính</FieldTitle><input defaultValue={editingItem.unit ?? ''} name="unit" /></label>
              <label><FieldTitle optional>Tồn tối thiểu</FieldTitle><input defaultValue={editingItem.minimum} min="1" name="minimum" type="number" /></label>
              <label className="api-form__wide"><FieldTitle optional>Mô tả</FieldTitle><textarea defaultValue={editingItem.description ?? ''} name="description" /></label>
              <p className="page-description api-form__wide">
                Nhà sản xuất: {renderSourceLink(editingItem.manufacturer, 'manufacturer')} · Nhà cung cấp: {renderSourceLink(editingItem.supplier, 'supplier')} · Tồn kho: {editingItem.stock ?? 0} {editingItem.unit ?? ''}.
              </p>
              <div className="api-form__wide inventory-image-manager">
                <h3>Ảnh vật tư</h3>
                {editingItem.images?.length ? editingItem.images.map((image) => (
                  <div className="inventory-image-manager__item" key={image.id}>
                    <span className="inventory-image-manager__preview">
                      <ImageThumbnail alt={image.fileName || 'Ảnh vật tư'} openOnClick src={image.url} />
                      <span>{image.fileName || 'Ảnh vật tư'}</span>
                    </span>
                    <button
                      aria-label={`Xóa ${image.fileName || 'ảnh vật tư'}`}
                      className="button button--secondary"
                      disabled={imageUploading || Boolean(deletingImageId)}
                      onClick={() => handleImageDelete(image.id)}
                      type="button"
                    >
                      {deletingImageId === image.id ? 'Đang xóa...' : <><Trash2 size={14} /> Xóa</>}
                    </button>
                  </div>
                )) : <p className="page-description">Chưa có ảnh vật tư.</p>}
                <p className="page-description">Hỗ trợ JPG, PNG, WEBP; tối đa 5 MB mỗi ảnh. Có thể chọn nhiều ảnh.</p>
                <input accept={IMAGE_UPLOAD_ACCEPT} hidden multiple onChange={handleImageUpload} ref={imageInput} type="file" />
                <input accept={IMAGE_UPLOAD_ACCEPT} capture="environment" hidden onChange={handleImageUpload} ref={imageCaptureInput} type="file" />
                <div className="row-actions">
                  <button className="button button--secondary" disabled={imageUploading || Boolean(deletingImageId)} onClick={() => imageInput.current?.click()} type="button">
                    <Upload size={15} />{imageUploading ? 'Đang tải ảnh...' : 'Chọn ảnh tải lên'}
                  </button>
                  <button className="button button--secondary" disabled={imageUploading || Boolean(deletingImageId)} onClick={() => imageCaptureInput.current?.click()} type="button">
                    <Camera size={15} /> Chụp ảnh
                  </button>
                </div>
              </div>
              <div className="api-form__actions">
                <button className="button button--primary" disabled={submitting || imageUploading || Boolean(deletingImageId)} type="submit"><Save size={14} />{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
                <button className="button button--secondary" disabled={submitting || imageUploading || Boolean(deletingImageId)} onClick={() => setEditingItem(null)} type="button">Hủy</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {detailsId !== null && (
        <div className="reference-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) closeItemDetails() }} role="presentation">
          <section aria-labelledby="inventory-details-title" aria-modal="true" className="reference-modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="reference-modal__header">
              <h2 id="inventory-details-title">Chi tiết vật tư</h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" onClick={closeItemDetails} type="button"><X size={18} /></button>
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
              <>
                <dl className="reference-detail-list">
                  {[
                    ['Mã vật tư', detailsData.code],
                    ['Tên vật tư', detailsData.name],
                    ['Nhà sản xuất', [detailsData.manufacturer?.code, detailsData.manufacturer?.name].filter(Boolean).join(' — ')],
                    ['Nhà cung cấp', [detailsData.supplier?.code, detailsData.supplier?.name].filter(Boolean).join(' — ')],
                    ['Đơn vị tính', detailsData.unit],
                    ['Tồn kho', detailsData.stock],
                    ['Tồn tối thiểu', detailsData.minimum],
                    ['Mô tả', detailsData.description],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value === null || value === undefined || value === '' ? '—' : value}</dd>
                    </div>
                  ))}
                </dl>
                {detailsData.images?.length > 0 && (
                  <div className="inventory-image-manager">
                    <h3>Ảnh vật tư</h3>
                    {detailsData.images.map((image, index) => (
                      <div className="inventory-image-manager__item" key={image.id}>
                        <span className="inventory-image-manager__preview">
                          <ImageThumbnail alt={image.fileName || `Ảnh vật tư ${index + 1}`} openOnClick src={image.url} />
                          <span>{image.fileName || `Ảnh ${index + 1}`}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            <div className="reference-modal__footer">
              <button className="button button--secondary" onClick={closeItemDetails} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}
      {sourceDetails && (
        <div className="reference-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) closeSourceDetails() }} role="presentation">
          <section aria-labelledby="inventory-source-title" aria-modal="true" className="reference-modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="reference-modal__header">
              <h2 id="inventory-source-title">{sourceDetails.type === 'manufacturer' ? 'Chi tiết nhà sản xuất' : 'Chi tiết nhà cung cấp'}</h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" onClick={closeSourceDetails} type="button"><X size={18} /></button>
            </div>
            {sourceDetailsLoading && <p className="api-table-state">Đang tải thông tin...</p>}
            {sourceDetailsError && (
              <div className="reference-modal__error" role="status">
                <span>Không thể tải thông tin chi tiết.</span>
                <button className="button button--secondary" onClick={() => {
                  setSourceDetailsError(null)
                  setSourceDetailsLoading(true)
                  setSourceDetailsReloadKey((key) => key + 1)
                }} type="button">Thử lại</button>
              </div>
            )}
            {sourceDetailsData && (
              <dl className="reference-detail-list">
                {[
                  ['Tên', sourceDetailsData.name],
                  ['Mã', sourceDetailsData.code],
                  ['Loại', sourceDetailsData.type === 'manufacturer' ? 'Nhà sản xuất' : sourceDetailsData.type === 'supplier' ? 'Nhà cung cấp' : sourceDetailsData.type],
                  ['Ngày tạo', formatDate(sourceDetailsData.createdAt ?? sourceDetailsData.created_at)],
                  ['Cập nhật lần cuối', formatDate(sourceDetailsData.updatedAt ?? sourceDetailsData.updated_at)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value === null || value === undefined || value === '' ? '—' : value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="reference-modal__footer">
              <button className="button button--secondary" onClick={closeSourceDetails} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}
      <form className="filter-grid inventory-filter-grid" onSubmit={applyFilters}>
        <label>Từ khóa (mã/tên)<input onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} value={filters.search} /></label>
        <label>Đơn vị tính<input onChange={(event) => setFilters((current) => ({ ...current, unit: event.target.value }))} value={filters.unit} /></label>
        <div className="filter-grid__actions">
          <button className="button button--primary" type="submit">Lọc vật tư</button>
          <button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button>
        </div>
      </form>
      <ApiTable
        actions={canManage ? (item) => (
          <div className="row-actions">
            <button
              aria-label={`Chi tiết vật tư ${item.code}`}
              className="button button--secondary"
              onClick={() => openItemDetails(item.id)}
              title="Chi tiết"
              type="button"
            ><Eye aria-hidden="true" size={14} /></button>
            <button
              aria-label={`Chỉnh sửa vật tư ${item.code}`}
              className="button button--secondary"
              onClick={() => { setShowForm(false); setShowBatchForm(false); setEditingItem(item) }}
              title={`Chỉnh sửa thông tin vật tư ${item.code}`}
              type="button"
            ><Pencil aria-hidden="true" size={14} /></button>
          </div>
        ) : (item) => (
          <button
            aria-label={`Chi tiết vật tư ${item.code}`}
            className="button button--secondary"
            onClick={() => openItemDetails(item.id)}
            title="Chi tiết"
            type="button"
          ><Eye aria-hidden="true" size={14} /></button>
        )}
        columns={columns}
        error={error}
        loading={loading}
        onRetry={reload}
        rows={rows}
      />
      {data && !error && (
        <div className="pagination-bar">
          <span>Hiển thị {rows.length ? (page - 1) * data.limit + 1 : 0}–{(page - 1) * data.limit + rows.length} / {data.total} vật tư</span>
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
