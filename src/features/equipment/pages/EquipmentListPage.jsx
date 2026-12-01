import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { changeEquipmentState, createEquipment, getDeviceCategories, getDeviceSources } from '../../../services/api/equipment.js'

const equipmentStates = {
  available: 'Sẵn sàng',
  in_use: 'Đang sử dụng',
  broken: 'Bị hỏng',
  under_maintenance: 'Đang bảo trì',
  awaiting_parts: 'Chờ linh kiện',
  testing: 'Đang kiểm tra',
  awaiting_disposed: 'Chờ thanh lý',
  disposed: 'Đã thanh lý',
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : 'Không thể cập nhật thiết bị.'
}

export default function EquipmentListPage({ role }) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [referenceData, setReferenceData] = useState({ categories: [], manufacturers: [], suppliers: [] })
  const [referenceError, setReferenceError] = useState(null)
  const params = new URLSearchParams({ page: '1', limit: '100' })
  if (query) params.set('search', query)
  const { data, loading, error, reload } = useApi(`/devices?${params}`)
  const rows = data?.items ?? []
  const canManage = role.id === 'admin' || role.id === 'manager'

  useEffect(() => {
    if (!showForm) return undefined
    let active = true
    Promise.all([
      getDeviceCategories('?page=1&limit=100'),
      getDeviceSources('?page=1&limit=100&type=manufacturer'),
      getDeviceSources('?page=1&limit=100&type=supplier'),
    ])
      .then(([categories, manufacturers, suppliers]) => {
        if (!active) return
        if (![categories, manufacturers, suppliers].every((page) => Array.isArray(page?.items))) {
          throw new Error('Dữ liệu danh mục hoặc nguồn thiết bị không đúng định dạng.')
        }
        setReferenceData({
          categories: categories.items,
          manufacturers: manufacturers.items,
          suppliers: suppliers.items,
        })
        setReferenceError(null)
      })
      .catch((requestError) => active && setReferenceError(requestError))
    return () => { active = false }
  }, [showForm])

  async function handleCreate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    setFeedback(null)
    try {
      await createEquipment({
        categoryId: Number(formData.get('categoryId')),
        manufacturerId: Number(formData.get('manufacturerId')),
        supplierId: Number(formData.get('supplierId')),
        code: String(formData.get('code')).trim(),
        model: String(formData.get('model')).trim(),
        serialNumber: String(formData.get('serialNumber')).trim(),
        installLocation: String(formData.get('installLocation')).trim(),
      })
      event.currentTarget.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã thêm thiết bị.' })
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
      setFeedback({ type: 'error', text: getErrorMessage(requestError) })
    }
  }

  const columns = [
    { key: 'code', label: 'Mã thiết bị', render: (device) => <strong>{device.code}</strong> },
    { key: 'model', label: 'Model', render: (device) => device.model || '—' },
    { key: 'category', label: 'Danh mục', render: (device) => device.category?.name || '—' },
    { key: 'manufacturer', label: 'Nhà sản xuất', render: (device) => device.manufacturer?.name || '—' },
    { key: 'installLocation', label: 'Vị trí', render: (device) => device.installLocation || '—' },
    {
      key: 'state',
      label: 'Trạng thái',
      render: (device) => canManage ? (
        <select
          aria-label={`Trạng thái thiết bị ${device.code}`}
          className="inline-select"
          onChange={(event) => handleStateChange(device, event.target.value)}
          value={device.state}
        >
          {Object.entries(equipmentStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      ) : <span className="status-label">{equipmentStates[device.state] ?? device.state}</span>,
    },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label}</p><h1>{role.id === 'equipment-user' ? 'Thiết bị của tôi' : 'Thiết bị'}</h1><p className="page-description">Danh sách thiết bị từ hệ thống quản lý CMMS.</p></div>
        {canManage && <button className="button button--primary" onClick={() => setShowForm((visible) => !visible)} type="button"><Plus size={16} /> Thêm thiết bị</button>}
      </div>
      {showForm && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Thêm thiết bị</h2>
          <label>Mã thiết bị<input name="code" required /></label>
          <label>Danh mục<select defaultValue="" name="categoryId" required><option disabled value="">Chọn danh mục</option>{referenceData.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>Nhà sản xuất<select defaultValue="" name="manufacturerId" required><option disabled value="">Chọn nhà sản xuất</option>{referenceData.manufacturers.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
          <label>Nhà cung cấp<select defaultValue="" name="supplierId" required><option disabled value="">Chọn nhà cung cấp</option>{referenceData.suppliers.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
          <label>Model<input name="model" /></label>
          <label>Số serial<input name="serialNumber" /></label>
          <label className="api-form__wide">Vị trí lắp đặt<input name="installLocation" /></label>
          {referenceError && <p className="api-feedback api-feedback--error api-form__wide" role="alert">{referenceError.message}</p>}
          <div className="api-form__actions"><button className="button button--primary" disabled={submitting || Boolean(referenceError)} type="submit">{submitting ? 'Đang lưu...' : 'Thêm thiết bị'}</button><button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button></div>
        </form>
      )}
      <div className="page-toolbar">
        <form onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()) }}>
          <input aria-label="Tìm thiết bị" className="page-search" onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo mã, model..." value={search} />
          <button className="button button--secondary" type="submit">Tìm kiếm</button>
        </form>
      </div>
      {feedback && <div className={`api-feedback api-feedback--${feedback.type}`} role="status">{feedback.text}</div>}
      <ApiTable columns={columns} error={error} loading={loading} onRetry={reload} rows={rows} />
    </section>
  )
}
