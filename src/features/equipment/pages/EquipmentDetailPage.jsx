import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Save } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { changeEquipmentState, getDeviceCategories, getDeviceSources, updateEquipment } from '../../../services/api/equipment.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { equipmentStates, stateTransitions } from '../equipment.constants.js'

function formatDate(value, includeTime = false) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat('vi-VN', includeTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' }).format(parsed)
}

function displayValue(value) {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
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

export default function EquipmentDetailPage({ role }) {
  const { deviceId } = useParams()
  const [searchParams] = useSearchParams()
  const [historyPage, setHistoryPage] = useState(1)
  const [editing, setEditing] = useState(searchParams.get('edit') === '1')
  const [submitting, setSubmitting] = useState(false)
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [references, setReferences] = useState({ categories: [], manufacturers: [], suppliers: [] })
  const [referencesError, setReferencesError] = useState(null)
  const canManage = role.id === 'admin' || role.id === 'manager'
  const { data: device, loading, error, reload } = useApi(`/devices/${encodeURIComponent(deviceId)}`)
  const { data: history, loading: historyLoading, error: historyError, reload: reloadHistory } = useApi(
    `/devices/${encodeURIComponent(deviceId)}/history?page=${historyPage}&limit=20`,
  )

  useEffect(() => {
    if (!editing) return undefined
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
  }, [editing])

  function openEditor() {
    setReferencesLoading(true)
    setReferencesError(null)
    setEditing(true)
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

  const details = [
    ['Mã thiết bị', device.code],
    ['ID', device.id],
    ['Model', device.model],
    ['Số serial', device.serialNumber],
    ['Danh mục', device.category?.name],
    ['ID danh mục', device.category?.id],
    ['Nhà sản xuất', device.manufacturer?.name],
    ['ID nhà sản xuất', device.manufacturer?.id],
    ['Nhà cung cấp', device.supplier?.name],
    ['ID nhà cung cấp', device.supplier?.id],
    ['Trạng thái', equipmentStates[device.state] ?? device.state],
    ['Vị trí lắp đặt', device.installLocation],
    ['Ngày sản xuất', formatDate(device.manufactureDate)],
    ['Ngày mua', formatDate(device.purchaseDate)],
    ['Giá mua', device.purchasePrice ? `${new Intl.NumberFormat('vi-VN').format(Number(device.purchasePrice))} đ` : null],
    ['Nguyên giá', device.originalCost ? `${new Intl.NumberFormat('vi-VN').format(Number(device.originalCost))} đ` : null],
    ['Bảo trì gần nhất', formatDate(device.lastMaintenanceAt)],
    ['Ngày tạo hồ sơ', formatDate(device.createdAt, true)],
    ['Cập nhật lần cuối', formatDate(device.updatedAt, true)],
  ]
  const historyColumns = [
    { key: 'id', label: 'Mã lịch sử', render: (entry) => `#${entry.id}` },
    { key: 'oldState', label: 'Trạng thái trước', render: (entry) => equipmentStates[entry.oldState] ?? entry.oldState },
    { key: 'newState', label: 'Trạng thái mới', render: (entry) => equipmentStates[entry.newState] ?? entry.newState },
    { key: 'createdAt', label: 'Thời điểm', render: (entry) => formatDate(entry.createdAt, true) },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label} / Hồ sơ thiết bị</p><h1>{device.code}</h1><p className="page-description">Thông tin chi tiết thiết bị và nhật ký thay đổi trạng thái.</p></div>
        <div className="row-actions">
          {canManage && <button className="button button--primary" onClick={() => editing ? setEditing(false) : openEditor()} type="button">{editing ? 'Đóng chỉnh sửa' : 'Chỉnh sửa'}</button>}
          <Link className="button button--secondary" to={`/${role.id}/equipment`}>Quay lại danh sách</Link>
        </div>
      </div>
      {editing && canManage && (
        <form className="api-form" onSubmit={handleUpdate}>
          <h2>Cập nhật thông tin (chỉ các trường API hỗ trợ)</h2>
          <label><span className="form-label-title">Mã thiết bị<span aria-hidden="true" className="required-mark">*</span></span><input defaultValue={device.code} name="code" pattern="\S.*" required title="Mã thiết bị không được để trống hoặc bắt đầu bằng khoảng trắng." /></label>
          <label><span className="form-label-title">Danh mục<span aria-hidden="true" className="required-mark">*</span></span><select defaultValue={String(device.category?.id ?? '')} name="categoryId" required>{references.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label><span className="form-label-title">Nhà sản xuất<span aria-hidden="true" className="required-mark">*</span></span><select defaultValue={String(device.manufacturer?.id ?? '')} name="manufacturerId" required>{references.manufacturers.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
          <label><span className="form-label-title">Nhà cung cấp<span aria-hidden="true" className="required-mark">*</span></span><select defaultValue={String(device.supplier?.id ?? '')} name="supplierId" required>{references.suppliers.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
          <label>Model<input defaultValue={device.model ?? ''} name="model" /></label>
          <label>Số serial<input defaultValue={device.serialNumber ?? ''} name="serialNumber" /></label>
          <label>Ngày sản xuất<input defaultValue={dateForInput(device.manufactureDate)} name="manufactureDate" type="date" /></label>
          <label>Ngày mua<input defaultValue={dateForInput(device.purchaseDate)} name="purchaseDate" type="date" /></label>
          <label>Giá mua<input defaultValue={device.purchasePrice ?? ''} min="0" name="purchasePrice" step="0.01" type="number" /></label>
          <label>Nguyên giá<input defaultValue={device.originalCost ?? ''} min="0" name="originalCost" step="0.01" type="number" /></label>
          <label className="api-form__wide">Vị trí lắp đặt<input defaultValue={device.installLocation ?? ''} name="installLocation" /></label>
          <label className="api-form__wide">Thông số kỹ thuật (JSON)<textarea defaultValue={JSON.stringify(device.specifications ?? {}, null, 2)} name="specifications" /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting || referencesLoading || Boolean(referencesError)} type="submit"><Save size={14} />{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
            <button className="button button--secondary" onClick={() => setEditing(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      <section className="panel equipment-detail-panel">
        <div className="panel__header">
          <div><h2>Thông tin thiết bị</h2><p>Trường không có API cập nhật được giữ ở chế độ chỉ đọc.</p></div>
          {canManage ? (
            <select aria-label="Thay đổi trạng thái thiết bị" className="inline-select" onChange={(event) => event.target.value && handleStateChange(event.target.value)} value="">
              <option value="">{equipmentStates[device.state] ?? device.state}</option>
              {(stateTransitions[device.state] ?? []).map((state) => <option key={state} value={state}>{equipmentStates[state]}</option>)}
            </select>
          ) : <span className="status-label">{equipmentStates[device.state] ?? device.state}</span>}
        </div>
        <dl className="detail-grid">
          {details.map(([label, value]) => (
            <div className="detail-field" key={label}>
              <dt>{label}</dt>
              <dd>{displayValue(value)}</dd>
            </div>
          ))}
          <div className="detail-field detail-field--specifications">
            <dt>Thông số kỹ thuật</dt>
            <dd><pre>{displayValue(device.specifications)}</pre></dd>
          </div>
        </dl>
        {device.images?.length > 0 && (
          <div className="device-images">
            {device.images.map((image) => <a href={image.url} key={image.id} rel="noreferrer" target="_blank">{image.fileName || `Ảnh thiết bị ${image.id}`}</a>)}
          </div>
        )}
      </section>
      <section className="equipment-history-section">
        <div className="page-heading equipment-history-heading">
          <div><h2>Lịch sử trạng thái</h2><p className="page-description">Các lần chuyển trạng thái được ghi nhận bởi device-service.</p></div>
          <button className="button button--secondary" disabled={historyLoading} onClick={reloadHistory} type="button">Làm mới</button>
        </div>
        <ApiTable columns={historyColumns} error={historyError} loading={historyLoading} onRetry={reloadHistory} rows={history?.items ?? []} />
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
