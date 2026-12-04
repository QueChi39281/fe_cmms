import { useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { getEmployees } from '../../../services/api/employees.js'
import {
  cancelWorkOrder,
  createWorkOrderAssignee,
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
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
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

async function fetchAllPages(fetchPage, query, resourceName = 'Task') {
  const items = []
  let total = 0
  let page = 1

  do {
    const params = new URLSearchParams({ ...query, page: String(page), limit: '100' })
    const result = await fetchPage(`?${params}`)
    if (!Array.isArray(result?.items) || !Number.isFinite(Number(result.total))) {
      throw new Error(`Dữ liệu ${resourceName} trả về không đúng định dạng.`)
    }
    items.push(...result.items)
    total = Number(result.total)
    if (items.length >= total) break
    if (!result.items.length) throw new Error(`Không thể tải đủ danh sách ${resourceName} từ máy chủ.`)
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
  const [technicians, setTechnicians] = useState([])
  const [techniciansLoading, setTechniciansLoading] = useState(false)
  const [techniciansError, setTechniciansError] = useState(null)
  const [editingTask, setEditingTask] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [pendingTaskId, setPendingTaskId] = useState(null)
  const [draggedTaskId, setDraggedTaskId] = useState(null)
  const [dragOverStage, setDragOverStage] = useState(null)
  const employeeId = useMemo(() => getEmployeeIdFromToken(), [])
  const canCreate = role.id === 'admin' || role.id === 'manager'
  const query = useMemo(() => Object.fromEntries(
    Object.entries(appliedFilters).filter(([, value]) => value),
  ), [appliedFilters])

  useEffect(() => {
    if (!showForm || !canCreate) return undefined
    let active = true
    fetchAllPages(getEmployees, {}, 'nhân viên')
      .then((employees) => {
        if (!active) return
        const availableTechnicians = employees
          .filter((employee) => employee.user?.role?.code === 'TECHNICIAN' && employee.user.isActive)
          .sort((left, right) => (left.user.fullname || left.user.username)
            .localeCompare(right.user.fullname || right.user.username, 'vi', { sensitivity: 'base' }))
        setTechnicians(availableTechnicians)
      })
      .catch((error) => {
        if (active) {
          notifyRequestError(error)
          setTechniciansError(error)
        }
      })
      .finally(() => {
        if (active) setTechniciansLoading(false)
      })
    return () => { active = false }
  }, [canCreate, showForm])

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
      if (active) {
        notifyRequestError(error)
        setLoadError(error)
      }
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
    const assigneeId = Number(formData.get('assigneeId')) || null
    setSubmitting(true)
    try {
      const createdTask = await createWorkOrder({
        title: String(formData.get('title')).trim(),
        content: String(formData.get('content')).trim(),
        tag: formData.get('tag'),
        ...(scheduledStartAt ? { scheduledStartAt: new Date(scheduledStartAt).toISOString() } : {}),
        ...(scheduledEndAt ? { scheduledEndAt: new Date(scheduledEndAt).toISOString() } : {}),
      })
      if (assigneeId && !createdTask?.id) {
        setShowForm(false)
        notifyToast('error', 'Task đã được tạo nhưng phản hồi không có ID nên chưa thể phân công.')
        reload()
        return
      }
      if (assigneeId) {
        try {
          await createWorkOrderAssignee({ taskId: Number(createdTask.id), assigneeId })
        } catch {
          setShowForm(false)
          notifyToast('error', `Đã tạo Task #${createdTask.id} nhưng phân công thất bại.`)
          reload()
          return
        }
      }
      form.reset()
      setShowForm(false)
      const selectedTechnician = technicians.find((technician) => Number(technician.employee.id) === assigneeId)
      notifyToast(
        'success',
        assigneeId
          ? `Đã tạo Task #${createdTask.id} và phân công cho ${selectedTechnician?.user.fullname || selectedTechnician?.user.username}.`
          : `Đã tạo Task #${createdTask.id}.`,
      )
      reload()
    } catch (error) {
      notifyRequestError(error)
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
    try {
      await updateWorkOrder(editingTask.id, {
        title: String(formData.get('title')).trim(),
        content: String(formData.get('content')).trim(),
        tag: formData.get('tag'),
        ...(scheduledStartAt ? { scheduledStartAt: new Date(scheduledStartAt).toISOString() } : {}),
        ...(scheduledEndAt ? { scheduledEndAt: new Date(scheduledEndAt).toISOString() } : {}),
      })
      setEditingTask(null)
      notifyToast('success', `Đã cập nhật Task #${editingTask.id}.`)
      reload()
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(task) {
    if (pendingTaskId !== null) return
    if (!window.confirm(`Bạn có chắc chắn muốn xóa Task #${task.id} không?`)) return
    setPendingTaskId(Number(task.id))
    try {
      await deleteWorkOrder(task.id)
      notifyToast('success', `Đã xóa Task #${task.id}.`)
      reload()
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setPendingTaskId(null)
    }
  }

  async function handleTransition(task, transition) {
    if (pendingTaskId !== null) return
    setPendingTaskId(Number(task.id))
    try {
      if (transition.action === 'start') await startWorkOrder(task.id)
      else if (transition.action === 'end') await endWorkOrder(task.id)
      else if (transition.action === 'cancel') await cancelWorkOrder(task.id)
      else if (transition.action === 'reopen') await reopenWorkOrder(task.id)
      else await evaluateWorkOrder(task.id, transition.stage)
      notifyToast('success', `Đã cập nhật trạng thái Task #${task.id}.`)
      reload()
    } catch (error) {
      notifyRequestError(error)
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
            <button className="button button--primary" onClick={() => {
              const nextVisible = !showForm
              if (nextVisible) {
                setTechniciansLoading(true)
                setTechniciansError(null)
              }
              setShowForm(nextVisible)
            }} type="button">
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
          <label>Phân công kỹ thuật viên (không bắt buộc)
            <select disabled={techniciansLoading || Boolean(techniciansError)} defaultValue="" name="assigneeId">
              <option value="">
                {techniciansLoading ? 'Đang tải kỹ thuật viên...' : techniciansError ? 'Không tải được danh sách' : 'Chưa phân công'}
              </option>
              {technicians.map((technician) => (
                <option key={technician.employee.id} value={technician.employee.id}>
                  {technician.user.fullname || technician.user.username} ({technician.user.username})
                </option>
              ))}
            </select>
          </label>
          {!techniciansLoading && !techniciansError && technicians.length === 0 && (
            <p className="page-description task-schedule-note">Chưa có nhân viên kỹ thuật viên đang hoạt động để phân công.</p>
          )}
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

      {loadError && (
        <div className="api-feedback api-feedback--error task-load-error" role="alert">
          <span>Không thể tải danh sách Task.</span>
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
