import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Bot, RefreshCw, Send } from 'lucide-react'
import { askAiAssistant, getAiConversationById } from '../../../services/api/ai.js'
import { getEmployeeById } from '../../../services/api/employees.js'
import { getEquipmentById } from '../../../services/api/equipment.js'
import {
  createWorkOrderDamageReport,
  createWorkOrderDisposeProposal,
  createWorkOrderProposal,
  endWorkOrder,
  getWorkOrderAssignees,
  getWorkOrderById,
  getWorkOrderDamageReports,
  startWorkOrder,
  updateWorkOrderDamageReport,
} from '../../../services/api/workOrders.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import './WorkOrderDetailPage.css'

const taskStages = {
  todo: 'Cần làm',
  in_progress: 'Đang thực hiện',
  done: 'Hoàn thành',
  cancelled: 'Đã hủy',
  pass: 'Đạt',
  fail: 'Không đạt',
}

const taskTags = {
  maintenance: 'Bảo trì',
  repair: 'Sửa chữa',
  handover_device: 'Bàn giao thiết bị',
  other: 'Khác',
}

const actionLabels = {
  proposal: 'Đề xuất chỉnh sửa Task',
  damageReport: 'Báo cáo hư hỏng',
  disposeProposal: 'Yêu cầu thanh lý',
}

const proposalStatuses = {
  pending: 'Chờ xác nhận',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function positiveIdOrNull(value) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

async function fetchAllPages(fetchPage, resourceName, query = {}) {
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
    if (!result.items.length) throw new Error(`Không thể tải đủ danh sách ${resourceName}.`)
    page += 1
  } while (items.length < total)
  return items
}

export default function WorkOrderDetailPage({ role }) {
  const { taskId: taskIdParam } = useParams()
  const taskId = Number(taskIdParam)
  const validTaskId = Number.isInteger(taskId) && taskId > 0
  const [taskResult, setTaskResult] = useState({ id: null, task: null, error: null, loading: true })
  const [assignmentResult, setAssignmentResult] = useState({ id: null, assigned: false, error: null })
  const [creatorResult, setCreatorResult] = useState({ id: null, name: null, error: null })
  const [deviceResult, setDeviceResult] = useState({ id: null, code: null, error: null })
  const [damageReportResult, setDamageReportResult] = useState({ taskId: null, reports: [], error: null })
  const [selectedAction, setSelectedAction] = useState('')
  const [editingDamageReport, setEditingDamageReport] = useState(null)
  const damageReportFormRef = useRef(null)
  const [aiChatResult, setAiChatResult] = useState({ taskId: null, conversationId: null, messages: [], error: null })
  const [aiQuestion, setAiQuestion] = useState('')
  const [aiSubmitting, setAiSubmitting] = useState(false)
  const [actionSubmitting, setActionSubmitting] = useState(false)
  const [transitionSubmitting, setTransitionSubmitting] = useState(false)
  const [submittedActions, setSubmittedActions] = useState([])
  const [reloadKey, setReloadKey] = useState(0)

  const task = taskResult.id === taskId ? taskResult.task : null
  const taskError = taskResult.id === taskId ? taskResult.error : null
  const taskLoading = !validTaskId || taskResult.id !== taskId || taskResult.loading
  const assignmentLoading = role.id === 'technician' && assignmentResult.id !== taskId
  const assignmentError = assignmentResult.id === taskId ? assignmentResult.error : null
  const isAssigned = assignmentResult.id === taskId && assignmentResult.assigned
  const damageReports = damageReportResult.taskId === taskId ? damageReportResult.reports : []
  const damageReportsLoading = role.id === 'technician' && isAssigned && damageReportResult.taskId !== taskId
  const damageReportsError = damageReportResult.taskId === taskId ? damageReportResult.error : null
  const aiStorageKey = `cmms-task-ai-conversation-${taskId}`
  const storedAiConversationId = Number(sessionStorage.getItem(aiStorageKey))
  const hasStoredAiConversation = Number.isInteger(storedAiConversationId) && storedAiConversationId > 0
  const aiChat = aiChatResult.taskId === taskId
    ? aiChatResult
    : { taskId, conversationId: null, messages: [], error: null }
  const aiHistoryLoading = role.id === 'technician'
    && isAssigned
    && aiChatResult.taskId !== taskId
    && hasStoredAiConversation
  const detailCreatorId = task?.creatorId
  const detailDeviceId = task?.deviceId

  useEffect(() => {
    if (!validTaskId) return undefined
    let active = true
    getWorkOrderById(taskId)
      .then((loadedTask) => {
        if (!loadedTask?.id) throw new Error('Phản hồi API không có mã Task.')
        if (active) setTaskResult({ id: taskId, task: loadedTask, error: null, loading: false })
      })
      .catch((error) => {
        if (active) setTaskResult({ id: taskId, task: null, error, loading: false })
      })
    return () => { active = false }
  }, [reloadKey, taskId, validTaskId])

  useEffect(() => {
    if (!validTaskId || role.id !== 'technician') return undefined
    let active = true
    fetchAllPages(getWorkOrderAssignees, 'phân công Task')
      .then((assignees) => {
        if (active) setAssignmentResult({
          id: taskId,
          assigned: assignees.some((assignee) => Number(assignee.taskId) === taskId),
          error: null,
        })
      })
      .catch((error) => {
        if (active) setAssignmentResult({ id: taskId, assigned: false, error })
      })
    return () => { active = false }
  }, [reloadKey, role.id, taskId, validTaskId])

  useEffect(() => {
    if (!validTaskId || role.id !== 'technician' || !isAssigned) return undefined
    let active = true
    const statuses = ['pending', 'approved', 'rejected']
    Promise.all(statuses.map((status) => fetchAllPages(
      getWorkOrderDamageReports,
      'báo cáo hư hỏng',
      { status },
    )))
      .then((pages) => {
        const reports = pages.flat()
          .filter((report) => Number(report.taskId) === taskId)
          .sort((left, right) => new Date(right.createdAt ?? 0) - new Date(left.createdAt ?? 0))
        if (active) setDamageReportResult({ taskId, reports, error: null })
      })
      .catch((error) => {
        if (active) setDamageReportResult({ taskId, reports: [], error })
      })
    return () => { active = false }
  }, [isAssigned, reloadKey, role.id, taskId, validTaskId])

  useEffect(() => {
    if (!validTaskId || role.id !== 'technician' || !isAssigned) return undefined
    const storedId = Number(sessionStorage.getItem(`cmms-task-ai-conversation-${taskId}`))
    if (!Number.isInteger(storedId) || storedId < 1) return undefined
    let active = true
    getAiConversationById(storedId)
      .then((conversation) => {
        if (!active) return
        setAiChatResult({
          taskId,
          conversationId: conversation.id,
          messages: (conversation.messages ?? []).map((message) => ({
            role: message.role,
            content: message.content,
            sources: message.sources ?? [],
          })),
          error: null,
        })
      })
      .catch((error) => {
        if (!active) return
        sessionStorage.removeItem(`cmms-task-ai-conversation-${taskId}`)
        setAiChatResult({ taskId, conversationId: null, messages: [], error })
      })
    return () => { active = false }
  }, [isAssigned, role.id, taskId, validTaskId])

  useEffect(() => {
    if (editingDamageReport) {
      damageReportFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [editingDamageReport])

  useEffect(() => {
    if (!detailCreatorId && !detailDeviceId) return undefined
    let active = true
    if (detailCreatorId) {
      getEmployeeById(detailCreatorId)
        .then((employee) => active && setCreatorResult({
          id: Number(detailCreatorId),
          name: employee?.user?.fullname || employee?.user?.username || null,
          error: null,
        }))
        .catch((error) => active && setCreatorResult({ id: Number(detailCreatorId), name: null, error }))
    }
    if (detailDeviceId) {
      getEquipmentById(detailDeviceId)
        .then((device) => active && setDeviceResult({
          id: Number(detailDeviceId),
          code: device?.code || null,
          error: null,
        }))
        .catch((error) => active && setDeviceResult({ id: Number(detailDeviceId), code: null, error }))
    }
    return () => { active = false }
  }, [detailCreatorId, detailDeviceId])

  async function handleTransition(action) {
    if (!task || !isAssigned || transitionSubmitting) return
    setTransitionSubmitting(true)
    try {
      const updatedTask = action === 'start'
        ? await startWorkOrder(task.id)
        : await endWorkOrder(task.id)
      if (!updatedTask?.id) throw new Error('Phản hồi API không có mã Task.')
      setTaskResult({ id: taskId, task: updatedTask, error: null, loading: false })
      notifyToast('success', action === 'start' ? 'Đã bắt đầu Task.' : 'Đã hoàn thành Task.')
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setTransitionSubmitting(false)
    }
  }

  async function handleCreateAction(event) {
    event.preventDefault()
    if (!task || role.id !== 'technician' || !isAssigned) return
    const form = event.currentTarget
    const formData = new FormData(form)
    const content = String(formData.get('content') ?? '').trim()
    const payload = {
      taskId: Number(task.id),
      ...(content ? { content } : {}),
    }
    const createAction = {
      proposal: createWorkOrderProposal,
      damageReport: createWorkOrderDamageReport,
      disposeProposal: createWorkOrderDisposeProposal,
    }[selectedAction]
    if (!createAction) return

    setActionSubmitting(true)
    try {
      const updatingDamageReport = selectedAction === 'damageReport' && editingDamageReport
      const saved = updatingDamageReport
        ? await updateWorkOrderDamageReport(editingDamageReport.id, { content })
        : await createAction(payload)
      if (!saved?.id) throw new Error('Phản hồi API không có mã bản ghi.')
      if (selectedAction === 'damageReport') {
        setDamageReportResult((current) => {
          const reports = current.taskId === taskId ? current.reports : []
          return {
            taskId,
            reports: [saved, ...reports.filter((report) => Number(report.id) !== Number(saved.id))],
            error: null,
          }
        })
      } else {
        setSubmittedActions((current) => [{
          id: saved.id,
          type: selectedAction,
          content: saved.content ?? content,
          status: saved.status ?? 'pending',
          createdAt: saved.createdAt,
        }, ...current])
      }
      setSelectedAction('')
      setEditingDamageReport(null)
      form.reset()
      notifyToast('success', updatingDamageReport
        ? `Đã cập nhật báo cáo hư hỏng #${saved.id}.`
        : `Đã tạo ${actionLabels[selectedAction].toLocaleLowerCase('vi')} #${saved.id}.`)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setActionSubmitting(false)
    }
  }

  async function handleAiSubmit(event) {
    event.preventDefault()
    const question = aiQuestion.trim()
    if (!question || !task || role.id !== 'technician' || !isAssigned || aiSubmitting) return
    const userMessage = { role: 'user', content: question, sources: [] }
    const nextMessages = [...aiChat.messages, userMessage]
    setAiChatResult({
      taskId,
      conversationId: aiChat.conversationId,
      messages: nextMessages,
      error: null,
    })
    setAiQuestion('')
    setAiSubmitting(true)
    try {
      const response = await askAiAssistant({
        question,
        conversationId: positiveIdOrNull(aiChat.conversationId),
        deviceId: positiveIdOrNull(task.deviceId),
        ticketId: positiveIdOrNull(task.ticketId),
      })
      if (!response?.conversationId || typeof response.answer !== 'string') {
        throw new Error('Phản hồi AI không đúng định dạng.')
      }
      sessionStorage.setItem(aiStorageKey, String(response.conversationId))
      setAiChatResult({
        taskId,
        conversationId: response.conversationId,
        messages: [...nextMessages, {
          role: 'assistant',
          content: response.answer,
          sources: response.sources ?? [],
          warnings: response.context?.warnings ?? [],
        }],
        error: null,
      })
    } catch (error) {
      setAiChatResult({ taskId, conversationId: aiChat.conversationId, messages: nextMessages, error })
      notifyRequestError(error)
    } finally {
      setAiSubmitting(false)
    }
  }

  function startNewAiConversation() {
    sessionStorage.removeItem(aiStorageKey)
    setAiChatResult({ taskId, conversationId: null, messages: [], error: null })
    setAiQuestion('')
  }

  function retryLoad() {
    setTaskResult({ id: taskId, task: null, error: null, loading: true })
    setAssignmentResult({ id: null, assigned: false, error: null })
    setReloadKey((key) => key + 1)
  }

  if (!validTaskId) {
    return <section className="resource-page"><div className="api-feedback api-feedback--error" role="alert">Mã Task không hợp lệ.</div></section>
  }
  if (taskLoading) {
    return <section className="resource-page"><p className="api-table-state">Đang tải thông tin Task...</p></section>
  }
  if (taskError || !task) {
    return (
      <section className="resource-page">
        <div className="api-feedback api-feedback--error" role="status">Không thể tải thông tin Task.</div>
        <div className="work-order-detail__actions">
          <button className="button button--secondary" onClick={retryLoad} type="button"><RefreshCw size={14} /> Thử lại</button>
          <Link className="button button--secondary" to={`/${role.id}/work-orders`}><ArrowLeft size={14} /> Về danh sách Task</Link>
        </div>
      </section>
    )
  }

  const canStart = role.id === 'technician' && isAssigned && task.stage === 'todo' && Boolean(task.deviceId)
  const canEnd = role.id === 'technician' && isAssigned && task.stage === 'in_progress'
  const canCreateProposal = role.id === 'technician' && isAssigned && task.stage === 'todo'
  const canCreateDamageReport = role.id === 'technician' && isAssigned && task.stage === 'in_progress' && Boolean(task.deviceId)
  const canCreateDisposeProposal = role.id === 'technician'
    && isAssigned
    && ['in_progress', 'done'].includes(task.stage)
    && Boolean(task.deviceId)
  const availableActions = [
    ...(canCreateProposal ? ['proposal'] : []),
    ...(canCreateDamageReport ? ['damageReport'] : []),
    ...(canCreateDisposeProposal ? ['disposeProposal'] : []),
  ]
  const creatorName = creatorResult.id === Number(task.creatorId)
    ? creatorResult.error ? 'Không tải được tên người tạo' : creatorResult.name || 'Không có tên người tạo'
    : task.creatorId ? 'Đang tải...' : '—'
  const deviceCode = deviceResult.id === Number(task.deviceId)
    ? deviceResult.error ? 'Không tải được mã thiết bị' : deviceResult.code || 'Không có mã thiết bị'
    : task.deviceId ? 'Đang tải...' : 'Chưa liên kết'
  const taskFields = [
    ['Mã Task', `TASK-${task.id}`],
    ['Người tạo', creatorName],
    ['Loại công việc', taskTags[task.tag] ?? task.tag ?? '—'],
    ['Trạng thái', taskStages[task.stage] ?? task.stage ?? '—'],
    ['Thiết bị', deviceCode],
    ['Yêu cầu sửa chữa', task.ticketId ? `#${task.ticketId}` : 'Chưa liên kết'],
    ['Lịch bắt đầu', formatDate(task.scheduledStartAt)],
    ['Lịch kết thúc', formatDate(task.scheduledEndAt)],
    ['Bắt đầu thực tế', formatDate(task.actualStartAt)],
    ['Kết thúc thực tế', formatDate(task.actualEndAt)],
    ['Ngày tạo', formatDate(task.createdAt)],
    ['Cập nhật lần cuối', formatDate(task.updatedAt)],
  ]

  return (
    <section className="resource-page work-order-detail">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{role.label} / Task</p>
          <h1>{task.title || `Task #${task.id}`}</h1>
          <p className="page-description">Chi tiết công việc và các thao tác được API hỗ trợ cho vai trò của bạn.</p>
        </div>
        <Link className="button button--secondary" to={`/${role.id}/work-orders`}><ArrowLeft size={14} /> Về danh sách Task</Link>
      </div>

      <section className="panel work-order-detail__panel">
        {role.id === 'technician' && assignmentLoading && <p className="work-order-detail__notice">Đang kiểm tra phân công Task...</p>}
        {role.id === 'technician' && assignmentError && (
          <div className="api-feedback api-feedback--error" role="status">
            Không thể xác minh phân công Task. <button className="button button--secondary" onClick={retryLoad} type="button">Thử lại</button>
          </div>
        )}
        {role.id === 'technician' && !assignmentLoading && !assignmentError && !isAssigned && (
          <p className="work-order-detail__notice">Task này chưa được phân công cho tài khoản kỹ thuật viên hiện tại.</p>
        )}
        {role.id === 'technician' && isAssigned && (
          <section aria-label="Thao tác kỹ thuật viên" className="work-order-detail__top-actions">
            <header className="work-order-detail__section-heading">
              <div>
                <h2>Thao tác kỹ thuật viên</h2>
                <p>Theo dõi tiến độ, gửi đề xuất và cập nhật báo cáo cho Task này.</p>
              </div>
            </header>
            {(canStart || canEnd || availableActions.length > 0) && (
              <div className="work-order-detail__action-list">
                {(canStart || canEnd) && (
                  <button
                    className="button button--primary"
                    disabled={transitionSubmitting}
                    onClick={() => handleTransition(canStart ? 'start' : 'end')}
                    type="button"
                  >
                    {transitionSubmitting ? 'Đang cập nhật...' : canStart ? 'Bắt đầu Task' : 'Hoàn thành Task'}
                  </button>
                )}
                {availableActions.map((action) => (
                  <button
                    className={`button ${selectedAction === action ? 'button--primary' : 'button--secondary'}`}
                    key={action}
                    onClick={() => setSelectedAction((current) => current === action ? '' : action)}
                    type="button"
                  >{actionLabels[action]}</button>
                ))}
              </div>
            )}
            {task.stage === 'todo' && !task.deviceId && <p className="work-order-detail__notice">Cần liên kết thiết bị trước khi bắt đầu Task.</p>}
            {task.stage === 'in_progress' && !task.deviceId && (
              <p className="work-order-detail__notice">Báo cáo hư hỏng và yêu cầu thanh lý cần Task có thiết bị liên kết.</p>
            )}
          </section>
        )}
        <details className="work-order-detail__task-info" open={role.id !== 'technician'}>
          <summary>
            <div className="work-order-detail__task-summary">
              <strong>Thông tin Task</strong>
              <span>{taskTags[task.tag] ?? task.tag}</span>
            </div>
            <span className={`work-order-detail__task-stage work-order-detail__task-stage--${task.stage}`}>
              {taskStages[task.stage] ?? task.stage}
            </span>
          </summary>
          <dl className="work-order-detail__grid">
            {taskFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}
            <div className="work-order-detail__content"><dt>Nội dung</dt><dd>{task.content || '—'}</dd></div>
          </dl>
        </details>
        {role.id === 'technician' && isAssigned && (
          <section aria-label="Báo cáo và hỗ trợ sửa chữa" className="work-order-detail__technician">
            <div className="work-order-detail__workspace">
              <div className="work-order-detail__report-area">
                {selectedAction && (availableActions.includes(selectedAction) || editingDamageReport) && (
                  <form
                    className="api-form work-order-detail__form"
                    key={editingDamageReport ? `damage-report-${editingDamageReport.id}` : `create-${selectedAction}`}
                    onSubmit={handleCreateAction}
                    ref={damageReportFormRef}
                  >
                    <h3>{editingDamageReport ? `Cập nhật báo cáo hư hỏng #${editingDamageReport.id}` : actionLabels[selectedAction]}</h3>
                    <label className="api-form__wide">Nội dung<textarea className="work-order-detail__content-input" defaultValue={editingDamageReport?.content ?? ''} name="content" /></label>
                    <div className="api-form__actions">
                      <button className="button button--primary" disabled={actionSubmitting} type="submit">
                        {actionSubmitting ? 'Đang gửi...' : editingDamageReport ? 'Lưu thay đổi' : 'Gửi yêu cầu'}
                      </button>
                      <button className="button button--secondary" disabled={actionSubmitting} onClick={() => {
                        setSelectedAction('')
                        setEditingDamageReport(null)
                      }} type="button">Hủy</button>
                    </div>
                  </form>
                )}
                <section aria-label="Báo cáo hư hỏng đã tạo" className="work-order-detail__damage-reports">
                  <header className="work-order-detail__report-heading">
                    <div>
                      <h3>Báo cáo hư hỏng</h3>
                      <p>Các báo cáo đã gửi cho Task này, sắp xếp mới nhất trước.</p>
                    </div>
                    <span
                      aria-label={damageReportsError ? 'Lỗi tải báo cáo' : `${damageReports.length} báo cáo`}
                      className={`work-order-detail__report-count${damageReportsError ? ' work-order-detail__report-count--error' : ''}`}
                    >
                      {damageReportsLoading ? '…' : damageReportsError ? '!' : damageReports.length}
                    </span>
                  </header>
                  {damageReportsLoading && <p className="work-order-detail__notice">Đang tải báo cáo...</p>}
                  {damageReportsError && (
                    <div className="api-feedback api-feedback--error" role="status">
                      Không thể tải báo cáo hư hỏng.
                      <button className="button button--secondary" onClick={retryLoad} type="button">Thử lại</button>
                    </div>
                  )}
                  {!damageReportsLoading && !damageReportsError && damageReports.length === 0 && (
                    <p className="work-order-detail__notice">Chưa có báo cáo hư hỏng cho Task này.</p>
                  )}
                  {damageReports.map((report) => (
                    <article className="work-order-detail__damage-report" key={report.id}>
                      <header>
                        <strong>Báo cáo #{report.id}</strong>
                        <span className={`work-order-detail__report-status work-order-detail__report-status--${report.status}`}>
                          {proposalStatuses[report.status] ?? report.status}
                        </span>
                      </header>
                      <p>{report.content || 'Không có nội dung mô tả.'}</p>
                      <footer>
                        <small>Tạo lúc: {formatDate(report.createdAt)}</small>
                        <button
                          className="button button--secondary"
                          disabled={actionSubmitting}
                          onClick={() => {
                            setEditingDamageReport(report)
                            setSelectedAction('damageReport')
                          }}
                          type="button"
                        >Sửa báo cáo</button>
                      </footer>
                    </article>
                  ))}
                </section>
              </div>
              <section aria-label="Chatbot AI hỗ trợ sửa chữa" className="work-order-detail__ai">
                <header className="work-order-detail__ai-header">
                  <div><h3><Bot size={16} /> AI hỗ trợ sửa chữa</h3><p>AI tham khảo thiết bị và yêu cầu sửa chữa liên kết với Task nếu có.</p></div>
                  {(aiChat.messages.length > 0 || aiChat.error) && (
                    <button className="button button--secondary" disabled={aiSubmitting || aiHistoryLoading} onClick={startNewAiConversation} type="button">Chat mới</button>
                  )}
                </header>
                <p className="work-order-detail__ai-safety">Hãy xác minh hướng dẫn và tuân thủ quy trình an toàn trước khi thao tác.</p>
                <div aria-live="polite" className="work-order-detail__ai-messages">
                  {aiHistoryLoading && <p className="work-order-detail__notice">Đang tải cuộc trò chuyện...</p>}
                  {!aiHistoryLoading && aiChat.messages.length === 0 && (
                    <div className="work-order-detail__ai-empty">
                      <span><Bot size={20} /></span>
                      <strong>Bạn cần hỗ trợ gì?</strong>
                      <p>Mô tả tình trạng thiết bị hoặc hỏi về cách kiểm tra và sửa chữa.</p>
                    </div>
                  )}
                  {aiChat.messages.map((message, index) => (
                    <article className={`work-order-detail__ai-message work-order-detail__ai-message--${message.role}`} key={`${message.role}-${index}`}>
                      <strong>{message.role === 'assistant' ? 'AI' : 'Bạn'}</strong>
                      <p>{message.content}</p>
                      {message.warnings?.map((warning) => <small className="work-order-detail__ai-warning" key={warning}>{warning}</small>)}
                      {message.sources?.length > 0 && (
                        <div className="work-order-detail__ai-sources">
                          <strong>Nguồn tham khảo</strong>
                          {message.sources.map((source) => (
                            <small key={`${source.documentId}-${source.index}`}>
                              {source.title || source.fileName}{source.page ? ` · trang ${source.page}` : ''}
                            </small>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                  {aiSubmitting && <p className="work-order-detail__ai-pending">AI đang xử lý câu hỏi...</p>}
                  {aiChat.error && <p className="api-feedback api-feedback--error" role="alert">Không thể tiếp tục cuộc trò chuyện: {aiChat.error.message}</p>}
                </div>
                <form className="work-order-detail__ai-form" onSubmit={handleAiSubmit}>
                  <textarea
                    aria-label="Câu hỏi cho AI"
                    maxLength="2000"
                    onChange={(event) => setAiQuestion(event.target.value)}
                    placeholder="Nhập câu hỏi về tình trạng hoặc cách sửa chữa..."
                    required
                    value={aiQuestion}
                  />
                  <button aria-label="Gửi câu hỏi" className="button button--primary" disabled={aiSubmitting || aiHistoryLoading || !aiQuestion.trim()} type="submit">
                    <Send size={14} /> Gửi
                  </button>
                </form>
              </section>
            </div>
            {submittedActions.length > 0 && (
              <div className="work-order-detail__submissions">
                <h3>Đã gửi trong phiên này</h3>
                {submittedActions.map((submission) => (
                  <article key={`${submission.type}-${submission.id}`}>
                    <strong>{actionLabels[submission.type]} #{submission.id}</strong>
                    <span>{proposalStatuses[submission.status] ?? submission.status}</span>
                    <p>{submission.content || 'Không có nội dung mô tả.'}</p>
                    <small>{formatDate(submission.createdAt)}</small>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </section>
    </section>
  )
}
