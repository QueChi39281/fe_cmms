import { useMemo, useRef, useState } from 'react'
import { Download, Plus, Save, Upload, X } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { createInventoryItem, getInventoryItems, updateInventoryItem } from '../../../services/api/inventory.js'

const initialFilters = { search: '', unit: '' }

export default function InventoryPage({ role }) {
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [templateLoading, setTemplateLoading] = useState(false)
  const [importDialogMessage, setImportDialogMessage] = useState(null)
  const [importProgress, setImportProgress] = useState('')
  const [exporting, setExporting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const importInput = useRef(null)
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

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setSubmitting(true)
    setFeedback(null)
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
      setFeedback({ type: 'success', text: 'Đã thêm vật tư vào kho.' })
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
    const form = event.currentTarget
    const formData = new FormData(form)
    setSubmitting(true)
    setFeedback(null)
    try {
      await updateInventoryItem(editingItem.id, {
        name: String(formData.get('name')).trim(),
        code: String(formData.get('code')).trim(),
        unit: String(formData.get('unit')).trim(),
        description: String(formData.get('description')).trim(),
        minimum: Number(formData.get('minimum')),
      })
      setEditingItem(null)
      setFeedback({ type: 'success', text: 'Đã cập nhật thông tin vật tư.' })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleImportFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setImporting(true)
    setImportProgress('Đang đọc file Excel...')
    setFeedback(null)
    try {
      const { readInventoryImport } = await import('../utils/inventoryExcel.js')
      const importedRows = await readInventoryImport(file)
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

      setFeedback({
        type: failures.length ? 'error' : 'success',
        text: `Đã nhập ${created}/${importedRows.length} vật tư.${failures.length ? ` Có ${failures.length} dòng không nhập được.` : ''}`,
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
      setImporting(false)
      setImportProgress('')
      setShowImportDialog(false)
    }
  }

  async function handleExport() {
    setExporting(true)
    setFeedback(null)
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
      setFeedback({ type: 'success', text: `Đã xuất ${items.length} vật tư ra Excel.` })
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setExporting(false)
    }
  }

  async function handleDownloadTemplate() {
    setTemplateLoading(true)
    setImportDialogMessage(null)
    try {
      const { downloadInventoryTemplate } = await import('../utils/inventoryExcel.js')
      await downloadInventoryTemplate()
      setImportDialogMessage({ type: 'success', text: 'Đã tải file mẫu nhập vật tư.' })
    } catch (requestError) {
      setImportDialogMessage({ type: 'error', text: requestError.message })
    } finally {
      setTemplateLoading(false)
    }
  }

  function closeImportDialog() {
    if (importing) return
    setShowImportDialog(false)
    setImportDialogMessage(null)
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
    { key: 'manufacturer', label: 'Nhà sản xuất', sortable: true, sortValue: (item) => item.manufacturer?.name, render: (item) => item.manufacturer?.name || '—' },
    { key: 'supplier', label: 'Nhà cung cấp', sortable: true, sortValue: (item) => item.supplier?.name, render: (item) => item.supplier?.name || '—' },
    { key: 'unit', label: 'Đơn vị tính', sortable: true, render: (item) => item.unit || '—' },
    { key: 'stock', label: 'Tồn kho', sortable: true, sortValue: (item) => item.stock, render: (item) => `${item.stock ?? 0} ${item.unit ?? ''}`.trim() },
    { key: 'minimum', label: 'Tồn tối thiểu', sortable: true, render: (item) => item.minimum },
    { key: 'isLow', label: 'Tình trạng', sortable: true, sortValue: (item) => Number(item.isLow), render: (item) => <span className={`status-label ${item.isLow ? 'status-label--amber' : 'status-label--green'}`}>{item.isLow ? 'Sắp hết' : 'Đủ hàng'}</span> },
    { key: 'description', label: 'Mô tả', sortable: true, render: (item) => item.description || '—' },
    { key: 'images', label: 'Hình ảnh', render: (item) => item.images?.length
      ? item.images.map((image, index) => <a href={image.url} key={image.id} rel="noreferrer" target="_blank">{index ? ', ' : ''}{image.fileName || `Ảnh ${index + 1}`}</a>)
      : '—' },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label}</p><h1>Vật tư</h1><p className="page-description">Theo dõi danh mục vật tư và số lượng tồn kho.</p></div>
        <div className="row-actions inventory-toolbar">
          <button className="button button--secondary" disabled={exporting || importing} onClick={handleExport} type="button"><Download size={15} />{exporting ? 'Đang xuất...' : 'Xuất Excel'}</button>
          {canManage && (
            <>
              <button className="button button--secondary" disabled={importing} onClick={() => { setImportDialogMessage(null); setShowImportDialog(true) }} type="button"><Upload size={15} />Nhập Excel</button>
              <button className="button button--primary" disabled={importing} onClick={() => { setShowForm((visible) => !visible); setEditingItem(null) }} type="button"><Plus size={16} /> Thêm vật tư</button>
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
            <p className="page-description">Dùng file .xlsx theo mẫu. Các ID nhà sản xuất và nhà cung cấp phải tồn tại trong kho.</p>
            <div className="inventory-import-modal__actions">
              <button className="button button--secondary" disabled={templateLoading || importing} onClick={handleDownloadTemplate} type="button"><Download size={15} />{templateLoading ? 'Đang tạo file mẫu...' : 'Tải file mẫu'}</button>
              <button className="button button--primary" disabled={importing || templateLoading} onClick={() => importInput.current?.click()} type="button"><Upload size={15} />Chọn file Excel</button>
              <input accept=".xlsx" hidden onChange={handleImportFile} ref={importInput} type="file" />
            </div>
            {importProgress && <p className="page-description" role="status">{importProgress}</p>}
            {importDialogMessage && <p className={`api-feedback api-feedback--${importDialogMessage.type}`} role={importDialogMessage.type === 'error' ? 'alert' : 'status'}>{importDialogMessage.text}</p>}
            <div className="inventory-import-modal__footer">
              <button className="button button--secondary" disabled={importing} onClick={closeImportDialog} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}
      {showForm && canManage && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Thêm vật tư</h2>
          <label>Mã vật tư<input name="code" required /></label>
          <label>Tên vật tư<input name="name" required /></label>
          <label>ID nhà sản xuất<input min="1" name="manufacturerId" required type="number" /></label>
          <label>ID nhà cung cấp<input min="1" name="supplierId" required type="number" /></label>
          <label>Đơn vị tính<input name="unit" placeholder="cái, hộp..." required /></label>
          <label>Tồn tối thiểu<input defaultValue="1" min="1" name="minimum" required type="number" /></label>
          <label className="api-form__wide">Mô tả<textarea name="description" /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang lưu...' : 'Thêm vật tư'}</button>
            <button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      {editingItem && canManage && (
        <form className="api-form" onSubmit={handleUpdate}>
          <h2>Cập nhật vật tư {editingItem.code}</h2>
          <label>Mã vật tư<input defaultValue={editingItem.code} name="code" required /></label>
          <label>Tên vật tư<input defaultValue={editingItem.name ?? ''} name="name" required /></label>
          <label>Đơn vị tính<input defaultValue={editingItem.unit ?? ''} name="unit" required /></label>
          <label>Tồn tối thiểu<input defaultValue={editingItem.minimum} min="1" name="minimum" required type="number" /></label>
          <label className="api-form__wide">Mô tả<textarea defaultValue={editingItem.description ?? ''} name="description" /></label>
          <div className="api-form__wide">
            <p className="page-description">Nhà sản xuất, nhà cung cấp và số lượng tồn kho chỉ đọc theo API cập nhật hiện có.</p>
            <p className="page-description">Nhà sản xuất: {editingItem.manufacturer?.name || '—'} · Nhà cung cấp: {editingItem.supplier?.name || '—'} · Tồn kho: {editingItem.stock ?? 0} {editingItem.unit ?? ''}</p>
          </div>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit"><Save size={14} />{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
            <button className="button button--secondary" onClick={() => setEditingItem(null)} type="button">Hủy</button>
          </div>
        </form>
      )}
      {feedback && (
        <div className={`api-feedback api-feedback--${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          <p>{feedback.text}</p>
          {feedback.errors?.length > 0 && (
            <ul>{feedback.errors.map((message) => <li key={message}>{message}</li>)}</ul>
          )}
          {feedback.remainingErrors > 0 && <p>Còn {feedback.remainingErrors} lỗi khác chưa hiển thị.</p>}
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
          <button className="button button--secondary" onClick={() => { setShowForm(false); setEditingItem(item) }} type="button">Chỉnh sửa</button>
        ) : undefined}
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
