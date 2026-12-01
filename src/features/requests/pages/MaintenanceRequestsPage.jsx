import { useState } from 'react'
import { Plus } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { confirmMaintenanceRequest, createMaintenanceRequest } from '../../../services/api/requests.js'

function formatRequestDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('vi-VN').format(date)
}

export default function MaintenanceRequestsPage({ role }) {
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const { data, loading, error, reload } = useApi('/tickets?page=1&limit=100')
  const rows = data?.items ?? []
  const canCreate = role.id === 'equipment-user'
  const canConfirm = role.id === 'manager'

  async function handleCreate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    setFeedback(null)
    try {
      await createMaintenanceRequest({
        deviceId: Number(formData.get('deviceId')),
        priority: formData.get('priority'),
        description: String(formData.get('description')).trim(),
      })
      event.currentTarget.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã gửi yêu cầu sửa chữa.' })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleConfirm(ticket) {
    setFeedback(null)
    try {
      await confirmMaintenanceRequest(ticket.id)
      setFeedback({ type: 'success', text: `Đã xác nhận yêu cầu #${ticket.id}.` })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    }
  }

  const columns = [
    { key: 'id', label: 'Mã yêu cầu', render: (ticket) => <strong>YC-{ticket.id}</strong> },
    { key: 'deviceId', label: 'Thiết bị', render: (ticket) => `#${ticket.deviceId}` },
    { key: 'priority', label: 'Ưu tiên', render: (ticket) => ticket.priority?.toUpperCase() ?? '—' },
    { key: 'description', label: 'Mô tả', render: (ticket) => ticket.description || '—' },
    { key: 'createdAt', label: 'Ngày tạo', render: (ticket) => formatRequestDate(ticket.createdAt) },
    {
      key: 'isConfirmed',
      label: 'Trạng thái',
      render: (ticket) => <span className={`status-label ${ticket.isConfirmed ? 'status-label--green' : 'status-label--amber'}`}>{ticket.isConfirmed ? 'Đã xác nhận' : 'Chờ xác nhận'}</span>,
    },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label}</p><h1>{canCreate ? 'Yêu cầu của tôi' : 'Yêu cầu sửa chữa'}</h1><p className="page-description">Theo dõi và xử lý các yêu cầu bảo trì từ API CMMS.</p></div>
        {canCreate && <button className="button button--primary" onClick={() => setShowForm((visible) => !visible)} type="button"><Plus size={16} /> Tạo yêu cầu</button>}
      </div>
      {showForm && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Gửi yêu cầu sửa chữa</h2>
          <label>Mã thiết bị<input min="1" name="deviceId" required type="number" /></label>
          <label>Mức độ ưu tiên<select defaultValue="medium" name="priority"><option value="low">Thấp</option><option value="medium">Trung bình</option><option value="high">Cao</option></select></label>
          <label className="api-form__wide">Mô tả tình trạng<textarea name="description" placeholder="Mô tả lỗi hoặc nhu cầu bảo trì" /></label>
          <div className="api-form__actions"><button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang gửi...' : 'Gửi yêu cầu'}</button><button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button></div>
        </form>
      )}
      {feedback && <div className={`api-feedback api-feedback--${feedback.type}`} role="status">{feedback.text}</div>}
      <ApiTable
        actions={canConfirm ? (ticket) => ticket.isConfirmed ? '—' : <button className="button button--secondary" onClick={() => handleConfirm(ticket)} type="button">Xác nhận</button> : null}
        columns={columns}
        error={error}
        loading={loading}
        onRetry={reload}
        rows={rows}
      />
    </section>
  )
}
