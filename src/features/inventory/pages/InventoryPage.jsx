import { useState } from 'react'
import { Plus } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { createInventoryItem } from '../../../services/api/inventory.js'

export default function InventoryPage({ role }) {
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const { data, loading, error, reload } = useApi('/items?page=1&limit=100')
  const rows = data?.items ?? []

  async function handleCreate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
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
      event.currentTarget.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã thêm vật tư vào kho.' })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  const columns = [
    { key: 'code', label: 'Mã vật tư', render: (item) => <strong>{item.code}</strong> },
    { key: 'name', label: 'Tên vật tư' },
    { key: 'manufacturer', label: 'Nhà sản xuất', render: (item) => item.manufacturer?.name ?? '—' },
    { key: 'supplier', label: 'Nhà cung cấp', render: (item) => item.supplier?.name ?? '—' },
    { key: 'stock', label: 'Tồn kho', render: (item) => `${item.stock ?? 0} ${item.unit ?? ''}` },
    { key: 'minimum', label: 'Tồn tối thiểu' },
    { key: 'isLow', label: 'Tình trạng', render: (item) => <span className={`status-label ${item.isLow ? 'status-label--amber' : 'status-label--green'}`}>{item.isLow ? 'Sắp hết' : 'Đủ hàng'}</span> },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label}</p><h1>Vật tư</h1><p className="page-description">Theo dõi danh mục vật tư và số lượng tồn kho.</p></div>
        <button className="button button--primary" onClick={() => setShowForm((visible) => !visible)} type="button"><Plus size={16} /> Thêm vật tư</button>
      </div>
      {showForm && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Thêm vật tư</h2>
          <label>Mã vật tư<input name="code" required /></label>
          <label>Tên vật tư<input name="name" required /></label>
          <label>ID nhà sản xuất<input min="1" name="manufacturerId" required type="number" /></label>
          <label>ID nhà cung cấp<input min="1" name="supplierId" required type="number" /></label>
          <label>Đơn vị tính<input name="unit" placeholder="cái, hộp..." required /></label>
          <label>Tồn tối thiểu<input defaultValue="1" min="1" name="minimum" required type="number" /></label>
          <label className="api-form__wide">Mô tả<textarea name="description" /></label>
          <div className="api-form__actions"><button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang lưu...' : 'Thêm vật tư'}</button><button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button></div>
        </form>
      )}
      {feedback && <div className={`api-feedback api-feedback--${feedback.type}`} role="status">{feedback.text}</div>}
      <ApiTable columns={columns} error={error} loading={loading} onRetry={reload} rows={rows} />
    </section>
  )
}
