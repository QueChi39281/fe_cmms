import { useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import {
  cancelWorkOrder,
  createWorkOrder,
  deleteWorkOrder,
  endWorkOrder,
  evaluateWorkOrder,
  getWorkOrderAssignees,
  getWorkOrders,
  reopenWorkOrder,
  startWorkOrder,
  updateWorkOrder,
} from '../../../services/api/workOrders.js'
import './WorkOrdersPage.css'

const stages = [
  { id: 'todo', label: 'Cần làm' },
  { id: 'in_progress', label: 'Đang thực hiện' },
  { id: 'done', label: 'Hoàn thành' },
  { id: 'cancelled', label: 'Đã hủy' },
  { id: 'pass', label: 'Đạt' },
  { id: 'fail', label: 'Không đạt' },
]

const tagLabels = {
  maintenance: 'Bảo trì',
  repair: 'Sửa chữa',
  handover_device: 'Bàn giao thiết bị',
  other: 'Khác',
}

const transitionLabels = {
  start: 'Bắt đầu',
  end: 'Hoàn thành',
  cancel: 'Hủy Task',
  reopen: 'Mở lại',
  pass: 'Đánh giá đạt',
  fail: 'Đánh giá không đạt',
}

async function fetchAllPages(fetchPage, query) {
  const items = []
  let total = 0
  let page = 1

  do {
    const params = new URLSearchParams({ ...query, page: String(page), limit: '100' })
    const result = await fetchPage(`?${params}`)
    if (!Array.isArray(result?.items) || !Number.isFinite(Number(result.total))) {
      throw new Error('Dữ liệu Task trả về không đúng định dạng.')
    }
    items.push(...result.items)
    total = Number(result.total)
    if (items.length >= total) break
    if (!result.items.length) throw new Error('Không thể tải đủ danh sách Task từ máy chủ.')
    page += 1
  } while (items.length < total)

  return items
}

function getEmployeeIdFromToken() {
  try {
    const token = localStorage.getItem('accessToken')
    const encodedPayload = token?.split('.')[1]
    if (!encodedPayload) return null
    const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')))
    const employeeId = Number(payload.employeeId)
    return Number.isInteger(employeeId) && employeeId > 0 ? employeeId : null
  } catch {
    return null
  }
}

function formatDate(value) {
  if (!value) return 'Chưa lên lịch'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Chưa lên lịch'
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatDateTimeInput(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

function isTaskCreator(task, employeeId) {
  return Boolean(employeeId) && Number(task.creatorId) === employeeId
}

function getTransitions(task, roleId, employeeId, assignedTaskIds) {
  if (roleId === 'technician' && assignedTaskIds.has(Number(task.id))) {
    if (task.stage === 'todo') return [{ stage: 'in_progress', action: 'start' }]
    if (task.stage === 'in_progress') return [{ stage: 'done', action: 'end' }]
  }

  if ((roleId === 'admin' || roleId === 'manager') && isTaskCreator(task, employeeId)) {
    if (task.stage === 'todo') return [{ stage: 'cancelled', action: 'cancel' }]
    if (task.stage === 'cancelled') return [{ stage: 'todo', action: 'reopen' }]
    if (task.stage === 'done') {
      return [
        { stage: 'pass', action: 'pass' },
        { stage: 'fail', action: 'fail' },
      ]
    }
  }

  return []
}

export default function WorkOrdersPage({ role }) {
  const [tasks, setTasks] = useState([])
  const [assignedTaskIds, setAssignedTaskIds] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [filters, setFilters] = useState({ search: '', tag: '', from: '', to: '' })
  const [appliedFilters, setAppliedFilters] = useState({ search: '', tag: '', from: '', to: '' })
  const [showForm, setShowForm] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [pendingTaskId, setPendingTaskId] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [draggedTaskId, setDraggedTaskId] = useState(null)
  const [dragOverStage, setDragOverStage] = useState(null)
  const employeeId = useMemo(() => getEmployeeIdFromToken(), [])
  const canCreate = role.id === 'admin' || role.id === 'manager'
  const query = useMemo(() => Object.fromEntries(
    Object.entries(appliedFilters).filter(([, value]) => value),
  ), [appliedFilters])

  useEffect(() => {
    let active = true
    Promise.all([
      fetchAllPages(getWorkOrders, query),
      role.id === 'technician'
        ? fetchAllPages(getWorkOrderAssignees, {})
        : Promise.resolve([]),
    ]).then(([loadedTasks, assignees]) => {
      if (!active) return
      setTasks(loadedTasks)
      setAssignedTaskIds(new Set(assignees.map((assignee) => Number(assignee.taskId))))
    }).catch((error) => {
      if (active) setLoadError(error)
    }).finally(() => {
      if (active) setLoading(false)
    })

    return () => { active = false }
  }, [query, reloadKey, role.id])

  function reload() {
    setLoadError(null)
    setTasks([])
    setAssignedTaskIds(new Set())
    setLoading(true)
    setReloadKey((key) => key + 1)
  }

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const scheduledStartAt = formData.get('scheduledStartAt')
    const scheduledEndAt = formData.get('scheduledEndAt')
    setSubmitting(true)
    setFeedback(null)
    try {
      await createWorkOrder({
        title: String(formData.get('title')).trim(),
        content: String(formData.get('content')).trim(),
        tag: formData.get('tag'),
        ...(scheduledStartAt ? { scheduledStartAt: new Date(scheduledStartAt).toISOString() } : {}),
        ...(scheduledEndAt ? { scheduledEndAt: new Date(scheduledEndAt).toISOString() } : {}),
      })
      form.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã tạo Task.' })
      reload()
    } catch (error) {
      setFeedback({ type: 'error', text: error.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleUpdate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const scheduledStartAt = formData.get('scheduledStartAt')
    const scheduledEndAt = formData.get('scheduledEndAt')
    setSubmitting(true)
    setFeedback(null)
    try {
      await updateWorkOrder(editingTask.id, {
        title: String(formData.get('title')).trim(),
        content: String(formData.get('content')).trim(),
        tag: formData.get('tag'),
        ...(scheduledStartAt ? { scheduledStartAt: new Date(scheduledStartAt).toISOString() } : {}),
        ...(scheduledEndAt ? { scheduledEndAt: new Date(scheduledEndAt).toISOString() } : {}),
      })
      setEditingTask(null)
      setFeedback({ type: 'success', text: `Đã cập nhật Task #${editingTask.id}.` })
      reload()
    } catch (error) {
      setFeedback({ type: 'error', text: error.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(task) {
    if (pendingTaskId !== null) return
    if (!window.confirm(`Bạn có chắc chắn muốn xóa Task #${task.id} không?`)) return
    setPendingTaskId(Number(task.id))
    setFeedback(null)
    try {
      await deleteWorkOrder(task.id)
      setFeedback({ type: 'success', text: `Đã xóa Task #${task.id}.` })
      reload()
    } catch (error) {
      setFeedback({ type: 'error', text: error.message })
    } finally {
      setPendingTaskId(null)
    }
  }

  async function handleTransition(task, transition) {
    if (pendingTaskId !== null) return
    setPendingTaskId(Number(task.id))
    setFeedback(null)
    try {
      if (transition.action === 'start') await startWorkOrder(task.id)
      else if (transition.action === 'end') await endWorkOrder(task.id)
      else if (transition.action === 'cancel') await cancelWorkOrder(task.id)
      else if (transition.action === 'reopen') await reopenWorkOrder(task.id)
      else await evaluateWorkOrder(task.id, transition.stage)
      setFeedback({ type: 'success', text: `Đã cập nhật trạng thái Task #${task.id}.` })
      reload()
    } catch (error) {
      setFeedback({ type: 'error', text: error.message })
    } finally {
      setPendingTaskId(null)
      setDraggedTaskId(null)
      setDragOverStage(null)
    }
  }

  function applyFilters(event) {
    event.preventDefault()
    setLoadError(null)
    setTasks([])
    setAssignedTaskIds(new Set())
    setLoading(true)
    setAppliedFilters({ ...filters })
  }

  function clearFilters() {
    const empty = { search: '', tag: '', from: '', to: '' }
    setFilters(empty)
    setLoadError(null)
    setTasks([])
    setAssignedTaskIds(new Set())
    setLoading(true)
    setAppliedFilters(empty)
  }

  function handleDrop(event, stage) {
    event.preventDefault()
    const id = Number(event.dataTransfer.getData('text/plain') || draggedTaskId)
    const task = tasks.find((item) => Number(item.id) === id)
    const transition = task && getTransitions(task, role.id, employeeId, assignedTaskIds)
      .find((item) => item.stage === stage)
    setDraggedTaskId(null)
    setDragOverStage(null)
    if (task && transition) handleTransition(task, transition)
  }

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{role.label}</p>
          <h1>Task</h1>
          <p className="page-description">Theo dõi Task theo trạng thái. Kéo thẻ sang cột sáng để chuyển trạng thái hợp lệ.</p>
        </div>
        {canCreate && (
          <button className="button button--primary" onClick={() => setShowForm((visible) => !visible)} type="button">
            <Plus size={16} /> Tạo Task
          </button>
        )}
      </div>

      {showForm && canCreate && (
        <form className="api-form task-create-form" onSubmit={handleCreate}>
          <h2>Tạo Task</h2>
          <label>Tiêu đề<input maxLength="160" name="title" required /></label>
          <label>Loại công việc
            <select defaultValue="maintenance" name="tag">
              <option value="maintenance">Bảo trì</option>
              <option value="repair">Sửa chữa</option>
              <option value="handover_device">Bàn giao thiết bị</option>
              <option value="other">Khác</option>
            </select>
          </label>
          <label>Lịch bắt đầu<input name="scheduledStartAt" type="datetime-local" /></label>
          <label>Lịch kết thúc<input name="scheduledEndAt" type="datetime-local" /></label>
          <label className="api-form__wide">Nội dung<textarea name="content" required /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo Task'}</button>
            <button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      {editingTask && (
        <form className="api-form task-create-form" onSubmit={handleUpdate}>
          <h2>Chỉnh sửa Task #{editingTask.id}</h2>
          <label>Tiêu đề<input defaultValue={editingTask.title} maxLength="160" name="title" required /></label>
          <label>Loại công việc
            <select defaultValue={editingTask.tag} name="tag">
              <option value="maintenance">Bảo trì</option>
              <option value="repair">Sửa chữa</option>
              <option value="handover_device">Bàn giao thiết bị</option>
              <option value="other">Khác</option>
            </select>
          </label>
          <label>Lịch bắt đầu<input defaultValue={formatDateTimeInput(editingTask.scheduledStartAt)} name="scheduledStartAt" type="datetime-local" /></label>
          <label>Lịch kết thúc<input defaultValue={formatDateTimeInput(editingTask.scheduledEndAt)} name="scheduledEndAt" type="datetime-local" /></label>
          <p className="page-description task-schedule-note">Để trống lịch hiện tại sẽ giữ nguyên; API chưa hỗ trợ xóa lịch đã đặt.</p>
          <label className="api-form__wide">Nội dung<textarea defaultValue={editingTask.content} name="content" required /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
            <button className="button button--secondary" onClick={() => setEditingTask(null)} type="button">Hủy</button>
          </div>
        </form>
      )}

      <form className="filter-grid task-filter-grid" onSubmit={applyFilters}>
        <label>Tìm theo tiêu đề<input onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} value={filters.search} /></label>
        <label>Loại công việc
          <select onChange={(event) => setFilters((current) => ({ ...current, tag: event.target.value }))} value={filters.tag}>
            <option value="">Tất cả loại</option>
            {Object.entries(tagLabels).map(([tag, label]) => <option key={tag} value={tag}>{label}</option>)}
          </select>
        </label>
        <label>Lịch bắt đầu từ<input onChange={(event) => setFilters((current) => ({ ...current, from: event.target.value }))} type="date" value={filters.from} /></label>
        <label>Đến ngày<input onChange={(event) => setFilters((current) => ({ ...current, to: event.target.value }))} type="date" value={filters.to} /></label>
        <div className="filter-grid__actions">
          <button className="button button--primary" type="submit">Lọc Task</button>
          <button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button>
        </div>
      </form>

      {feedback && <div className={`api-feedback api-feedback--${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.text}</div>}
      {loadError && (
        <div className="api-feedback api-feedback--error task-load-error" role="alert">
          <span>{loadError.message || 'Không thể tải danh sách Task.'}</span>
          <button className="button button--secondary" onClick={reload} type="button"><RefreshCw size={14} /> Thử lại</button>
        </div>
      )}

      <div className="task-board" aria-label="Bảng Task theo trạng thái" aria-busy={loading}>
          {stages.map((stage) => {
            const columnTasks = tasks.filter((task) => task.stage === stage.id)
            const isValidDrop = draggedTaskId !== null && tasks.some((task) =>
              Number(task.id) === Number(draggedTaskId)
              && getTransitions(task, role.id, employeeId, assignedTaskIds).some((item) => item.stage === stage.id),
            )
            const isDimmed = draggedTaskId !== null && !isValidDrop
            return (
              <section
                aria-label={`${stage.label}, ${columnTasks.length} Task`}
                className={`task-board__column${isDimmed ? ' task-board__column--dimmed' : ''}${isValidDrop ? ' task-board__column--drop-valid' : ''}${dragOverStage === stage.id ? ' task-board__column--drag-over' : ''}`}
                key={stage.id}
                onDragEnter={() => { if (isValidDrop) setDragOverStage(stage.id) }}
                onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragOverStage(null) }}
                onDragOver={(event) => { if (isValidDrop) event.preventDefault() }}
                onDrop={(event) => { if (isValidDrop) handleDrop(event, stage.id) }}
              >
                <header className={`task-board__column-header task-board__column-header--${stage.id}`}>
                  <h2><span className={`task-stage-dot task-stage-dot--${stage.id}`} />{stage.label}</h2>
                  <span className="task-board__count">{columnTasks.length}</span>
                </header>
                <div className="task-board__cards">
                  {columnTasks.map((task) => {
                    const transitions = getTransitions(task, role.id, employeeId, assignedTaskIds)
                    const canDrag = transitions.length > 0 && pendingTaskId === null
                    const canEdit = canCreate && isTaskCreator(task, employeeId)
                    const canDelete = canEdit && ['todo', 'cancelled'].includes(task.stage)
                    return (
                      <article
                        className={`task-card${canDrag ? ' task-card--draggable' : ''}${pendingTaskId === Number(task.id) ? ' task-card--pending' : ''}`}
                        draggable={canDrag}
                        key={task.id}
                        onDragEnd={() => { setDraggedTaskId(null); setDragOverStage(null) }}
                        onDragStart={(event) => {
                          setDraggedTaskId(Number(task.id))
                          event.dataTransfer.effectAllowed = 'move'
                          event.dataTransfer.setData('text/plain', String(task.id))
                        }}
                      >
                        <div className="task-card__topline">
                          <span className="task-card__id">TASK-{task.id}</span>
                          <span className="task-card__tag">{tagLabels[task.tag] ?? task.tag}</span>
                        </div>
                        <h3>{task.title}</h3>
                        {task.content && <p className="task-card__content">{task.content}</p>}
                        <dl className="task-card__details">
                          <div><dt>Thiết bị</dt><dd>{task.deviceId ? `#${task.deviceId}` : 'Chưa liên kết'}</dd></div>
                          {task.ticketId && <div><dt>Yêu cầu</dt><dd>#{task.ticketId}</dd></div>}
                          <div><dt>Lịch bắt đầu</dt><dd>{formatDate(task.scheduledStartAt)}</dd></div>
                          {task.scheduledEndAt && <div><dt>Lịch kết thúc</dt><dd>{formatDate(task.scheduledEndAt)}</dd></div>}
                        </dl>
                        {(transitions.length > 0 || canEdit || canDelete) && (
                          <div className="task-card__actions" aria-label={`Chuyển trạng thái Task ${task.id}`}>
                            {canEdit && (
                              <button className="button button--secondary" disabled={pendingTaskId !== null} onClick={() => setEditingTask(task)} type="button">Chỉnh sửa</button>
                            )}
                            {canDelete && (
                              <button className="button button--secondary task-card__delete" disabled={pendingTaskId !== null} onClick={() => handleDelete(task)} type="button">Xóa</button>
                            )}
                            {transitions.map((transition) => (
                              <button
                                className="button button--secondary"
                                disabled={pendingTaskId !== null}
                                key={transition.action}
                                onClick={() => handleTransition(task, transition)}
                                type="button"
                              >
                                {pendingTaskId === Number(task.id) ? 'Đang cập nhật...' : transitionLabels[transition.action]}
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    )
                  })}
                  {!columnTasks.length && (
                    <p className="task-board__empty">
                      {loading ? 'Đang tải Task...' : loadError ? 'Không tải được dữ liệu.' : 'Chưa có Task'}
                    </p>
                  )}
                </div>
              </section>
            )
          })}
      </div>
    </section>
  )
}
