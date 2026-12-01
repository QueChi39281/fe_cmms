import { useState } from 'react'
import { Plus } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { createWorkOrder, endWorkOrder, startWorkOrder } from '../../../services/api/workOrders.js'

const stageLabels = {
  todo: 'Chờ thực hiện',
  in_progress: 'Đang thực hiện',
  done: 'Hoàn thành',
  cancelled: 'Đã hủy',
  pass: 'Đạt',
  fail: 'Không đạt',
}

const tagLabels = {
  maintenance: 'Bảo trì',
  repair: 'Sửa chữa',
  handover_device: 'Bàn giao thiết bị',
  other: 'Khác',
}

export default function WorkOrdersPage({ role }) {
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const { data, loading, error, reload } = useApi('/tasks?page=1&limit=100')
  const rows = data?.items ?? []
  const canCreate = role.id === 'manager'
  const canUpdate = role.id === 'technician'

  async function handleCreate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    setFeedback(null)
    try {
      await createWorkOrder({
        title: String(formData.get('title')).trim(),
        content: String(formData.get('content')).trim(),
        tag: formData.get('tag'),
      })
      event.currentTarget.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã tạo lệnh công việc.' })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleTaskAction(task, action) {
    setFeedback(null)
    try {
      if (action === 'start') await startWorkOrder(task.id)
      else await endWorkOrder(task.id)
      setFeedback({ type: 'success', text: `Đã cập nhật lệnh công việc #${task.id}.` })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    }
  }

  const columns = [
    { key: 'id', label: 'Mã lệnh', render: (task) => <strong>CV-{task.id}</strong> },
    { key: 'title', label: 'Tiêu đề' },
    { key: 'tag', label: 'Loại', render: (task) => tagLabels[task.tag] ?? task.tag },
    { key: 'deviceId', label: 'Thiết bị', render: (task) => task.deviceId ? `#${task.deviceId}` : '—' },
    { key: 'stage', label: 'Trạng thái', render: (task) => <span className={`status-label ${task.stage === 'done' ? 'status-label--green' : task.stage === 'in_progress' ? 'status-label--amber' : ''}`}>{stageLabels[task.stage] ?? task.stage}</span> },
    { key: 'scheduledStartAt', label: 'Lịch bắt đầu', render: (task) => task.scheduledStartAt ? new Intl.DateTimeFormat('vi-VN').format(new Date(task.scheduledStartAt)) : '—' },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label}</p><h1>Lệnh công việc</h1><p className="page-description">Theo dõi tiến độ và cập nhật trạng thái công việc bảo trì.</p></div>
        {canCreate && <button className="button button--primary" onClick={() => setShowForm((visible) => !visible)} type="button"><Plus size={16} /> Tạo lệnh</button>}
      </div>
      {showForm && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Tạo lệnh công việc</h2>
          <label>Tiêu đề<input maxLength="160" name="title" required /></label>
          <label>Loại công việc<select defaultValue="maintenance" name="tag"><option value="maintenance">Bảo trì</option><option value="repair">Sửa chữa</option><option value="handover_device">Bàn giao thiết bị</option><option value="other">Khác</option></select></label>
          <label className="api-form__wide">Nội dung<textarea name="content" required /></label>
          <div className="api-form__actions"><button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo lệnh'}</button><button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button></div>
        </form>
      )}
      {feedback && <div className={`api-feedback api-feedback--${feedback.type}`} role="status">{feedback.text}</div>}
      <ApiTable
        actions={canUpdate ? (task) => (
          <div className="row-actions">
            {task.stage === 'todo' && <button className="button button--secondary" onClick={() => handleTaskAction(task, 'start')} type="button">Bắt đầu</button>}
            {task.stage === 'in_progress' && <button className="button button--primary" onClick={() => handleTaskAction(task, 'end')} type="button">Hoàn thành</button>}
          </div>
        ) : null}
        columns={columns}
        error={error}
        loading={loading}
        onRetry={reload}
        rows={rows}
      />
    </section>
  )
}
