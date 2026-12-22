import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Bot, CheckCircle2, Pencil, RefreshCw, Send, Trash2, X } from 'lucide-react'
import ClearableFilter from '../../../components/forms/ClearableFilter.jsx'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import { TaskHandoverPanel, TaskHandoverRecords, TaskInventoryUsagePanel } from '../components/WorkOrderTaskActions.jsx'
import { askAiAssistant, getAiConversationById, getAiConversations } from '../../../services/api/ai.js'
import { getEmployeeById } from '../../../services/api/employees.js'
import { getEquipmentById } from '../../../services/api/equipment.js'
import { getMaintenanceRequestById } from '../../../services/api/requests.js'
import {
  createWorkOrderDamageReport,
  createWorkOrderDisposeProposal,
  confirmWorkOrderDamageReport,
  confirmWorkOrderAcceptance,
  confirmWorkOrderDisposeProposal,
  createWorkOrderAcceptance,
  deleteWorkOrderDamageReport,
  deleteWorkOrderAcceptance,
  deleteWorkOrderDisposeProposal,
  updateWorkOrderAcceptance,
  updateWorkOrderDisposeProposal,
  endWorkOrder,
  getWorkOrderAcceptances,
  getWorkOrderAssignees,
  getWorkOrderById,
  getWorkOrderDamageReports,
  getWorkOrderDisposeProposals,
  startWorkOrder,
  updateWorkOrder,
  updateWorkOrderDamageReport,
} from '../../../services/api/workOrders.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { formatDate } from '../../../utils/formatters.js'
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
  damageReport: 'Báo cáo hư hỏng',
  disposeProposal: 'Đề xuất thanh lý',
  acceptance: 'Biên bản nghiệm thu',
}

const proposalStatuses = {
  pending: 'Chờ xác nhận',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
}

const acceptanceStatuses = {
  pending: 'Chờ xác nhận',
  pass: 'Đã xác nhận',
  fail: 'Không đạt',
}

function positiveIdOrNull(value) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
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

function formatDateTimeInput(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

function renderAiInlineMarkdown(text, keyPrefix) {
  const markdownPattern = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*]+\*|_[^_]+_)/g

  return text.split(markdownPattern).map((part, index) => {
    const key = `${keyPrefix}-${index}`
    if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) {
      return <strong key={key}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('~~') && part.endsWith('~~')) {
      return <del key={key}>{part.slice(2, -2)}</del>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={key}>{part.slice(1, -1)}</code>
    }
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
      return <em key={key}>{part.slice(1, -1)}</em>
    }
    return part
  })
}

function renderAiMarkdown(content) {
  const lines = String(content ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) {
      index += 1
      continue
    }

    if (line.trimStart().startsWith('```')) {
      const codeLines = []
      index += 1
      while (index < lines.length && !lines[index].trimStart().startsWith('```')) {
        codeLines.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push(<pre key={`code-${index}`}><code>{codeLines.join('\n')}</code></pre>)
      continue
    }

    const heading = line.match(/^\s{0,3}#{1,6}\s+(.+)$/)
    if (heading) {
      blocks.push(<h4 key={`heading-${index}`}>{renderAiInlineMarkdown(heading[1], `heading-${index}`)}</h4>)
      index += 1
      continue
    }

    const listItem = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.+)$/)
    if (listItem) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const items = []
      while (index < lines.length) {
        const item = lines[index].match(/^\s*(?:[-*+]|\d+[.)])\s+(.+)$/)
        if (!item || /^\s*\d+[.)]\s+/.test(lines[index]) !== ordered) break
        items.push(<li key={`list-${index}`}>{renderAiInlineMarkdown(item[1], `list-${index}`)}</li>)
        index += 1
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={`list-block-${index}`}>{items}</List>)
      continue
    }

    const paragraph = [line.trim()]
    index += 1
    while (index < lines.length && lines[index].trim() && !/^\s{0,3}#{1,6}\s+/.test(lines[index]) && !/^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[index]) && !lines[index].trimStart().startsWith('```')) {
      paragraph.push(lines[index].trim())
      index += 1
    }
    blocks.push(
      <p key={`paragraph-${index}`}>
        {paragraph.map((part, partIndex) => (
          <span key={`line-${partIndex}`}>
            {partIndex > 0 && <br />}
            {renderAiInlineMarkdown(part, `paragraph-${index}-${partIndex}`)}
          </span>
        ))}
      </p>,
    )
  }

  return blocks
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
  const employeeId = useMemo(() => getEmployeeIdFromToken(), [])
  const [taskResult, setTaskResult] = useState({ id: null, task: null, error: null, loading: true })
  const [assignmentResult, setAssignmentResult] = useState({ id: null, assigned: false, error: null })
  const [creatorResult, setCreatorResult] = useState({ id: null, name: null, userId: null, error: null })
  const [deviceResult, setDeviceResult] = useState({ id: null, code: null, error: null })
  const [ticketResult, setTicketResult] = useState({ id: null, label: null, error: null })
  const [damageReportResult, setDamageReportResult] = useState({ taskId: null, reports: [], error: null })
  const [selectedAction, setSelectedAction] = useState('')
  const [editingDamageReport, setEditingDamageReport] = useState(null)
  const [editingSubmission, setEditingSubmission] = useState(null)
  const damageReportFormRef = useRef(null)
  const aiConversationLoadIdRef = useRef(0)
  const [aiChatResult, setAiChatResult] = useState({ taskId: null, conversationId: null, messages: [], error: null })
  const [aiConversationsResult, setAiConversationsResult] = useState({
    taskId: null,
    requestKey: null,
    items: [],
    error: null,
  })
  const [aiQuestion, setAiQuestion] = useState('')
  const [aiSubmitting, setAiSubmitting] = useState(false)
  const [aiConversationLoading, setAiConversationLoading] = useState(false)
  const [aiHistoryReloadKey, setAiHistoryReloadKey] = useState(0)
  const [actionSubmitting, setActionSubmitting] = useState(false)
  const [reportSubmittingId, setReportSubmittingId] = useState(null)
  const [recordConfirmationSubmitting, setRecordConfirmationSubmitting] = useState(false)
  const [confirmingRecordId, setConfirmingRecordId] = useState(null)
  const [recordType, setRecordType] = useState('all')
  const [recordFilterId, setRecordFilterId] = useState('')
  const [recordOptionsResult, setRecordOptionsResult] = useState({
    taskId: null,
    acceptances: [],
    disposeProposals: [],
    error: null,
  })
  const [transitionSubmitting, setTransitionSubmitting] = useState(false)
  const [editingTask, setEditingTask] = useState(false)
  const [taskEditSubmitting, setTaskEditSubmitting] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const task = taskResult.id === taskId ? taskResult.task : null
  const canEditTask = Boolean(
    task
    && ['admin', 'manager'].includes(role.id)
    && employeeId
    && Number(task.creatorId) === employeeId
    && ['todo', 'cancelled'].includes(task.stage),
  )
  const isEditingTask = editingTask && canEditTask
  const taskError = taskResult.id === taskId ? taskResult.error : null
  const taskLoading = !validTaskId || taskResult.id !== taskId || taskResult.loading
  const assignmentLoading = role.id === 'technician' && assignmentResult.id !== taskId
  const assignmentError = assignmentResult.id === taskId ? assignmentResult.error : null
  const isAssigned = assignmentResult.id === taskId && assignmentResult.assigned
  const damageReports = damageReportResult.taskId === taskId ? damageReportResult.reports : []
  const canLoadDamageReports = role.id !== 'technician' || isAssigned
  const damageReportsLoading = canLoadDamageReports && damageReportResult.taskId !== taskId
  const damageReportsError = damageReportResult.taskId === taskId ? damageReportResult.error : null
  const recordOptions = recordOptionsResult.taskId === taskId ? recordOptionsResult : null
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
  const aiMessagesLoading = aiConversationLoading || aiHistoryLoading
  const aiConversations = aiConversationsResult.taskId === taskId ? aiConversationsResult.items : []
  const aiConversationsLoading = role.id === 'technician'
    && isAssigned
    && (aiConversationsResult.taskId !== taskId || aiConversationsResult.requestKey !== aiHistoryReloadKey)
  const aiConversationsError = aiConversationsResult.taskId === taskId
    && aiConversationsResult.requestKey === aiHistoryReloadKey
    ? aiConversationsResult.error
    : null
  const detailCreatorId = task?.creatorId
  const detailDeviceId = task?.deviceId
  const detailTicketId = task?.ticketId
  const maintenanceRecords = [
    ...(recordOptions?.acceptances ?? []).map((record) => ({ ...record, recordType: 'acceptance' })),
    ...(recordOptions?.disposeProposals ?? []).map((record) => ({ ...record, recordType: 'disposeProposal' })),
  ].sort((left, right) => new Date(right.createdAt ?? 0) - new Date(left.createdAt ?? 0))
  const typeFilteredRecords = recordType === 'all'
    ? maintenanceRecords
    : maintenanceRecords.filter((record) => record.recordType === recordType)
  const filteredMaintenanceRecords = recordFilterId
    ? typeFilteredRecords.filter((record) => `${record.recordType}:${record.id}` === recordFilterId)
    : typeFilteredRecords

  useEffect(() => {
    if (!validTaskId) return undefined
    let active = true
    getWorkOrderById(taskId)
      .then((loadedTask) => {
        if (!loadedTask?.id) throw new Error('Không nhận được thông tin công việc.')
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
    fetchAllPages(getWorkOrderAssignees, 'phân công Task', { taskId: String(taskId) })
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
    if (!validTaskId || (role.id === 'technician' && !isAssigned)) return undefined
    let active = true
    const statuses = ['pending', 'approved', 'rejected']
    Promise.all(statuses.map((status) => fetchAllPages(
      getWorkOrderDamageReports,
      'báo cáo hư hỏng',
      { taskId: String(taskId), me: 'false', status },
    )))
      .then((pages) => {
        const reports = pages.flat()
          .sort((left, right) => new Date(right.createdAt ?? 0) - new Date(left.createdAt ?? 0))
        if (active) setDamageReportResult({ taskId, reports, error: null })
      })
      .catch((error) => {
        if (active) setDamageReportResult({ taskId, reports: [], error })
      })
    return () => { active = false }
  }, [isAssigned, reloadKey, role.id, taskId, validTaskId])

  useEffect(() => {
    if (!validTaskId || (role.id === 'technician' && !isAssigned)) return undefined
    let active = true
    const query = { taskId: String(taskId), me: 'false' }
    const acceptanceStatusValues = ['pending', 'pass', 'fail']
    const disposeProposalStatusValues = ['pending', 'approved', 'rejected']
    Promise.all([
      Promise.all(acceptanceStatusValues.map((status) => fetchAllPages(
        getWorkOrderAcceptances,
        'biên bản nghiệm thu',
        { ...query, status },
      ))),
      ['admin', 'manager', 'technician'].includes(role.id)
        ? Promise.all(disposeProposalStatusValues.map((status) => fetchAllPages(
          getWorkOrderDisposeProposals,
          'đề xuất thanh lý',
          { ...query, status },
        )))
        : Promise.resolve([]),
    ])
      .then(([acceptancePages, disposeProposalPages]) => {
        if (active) setRecordOptionsResult({
          taskId,
          acceptances: acceptancePages.flat().filter((record) => Number(record.taskId) === taskId),
          disposeProposals: disposeProposalPages.flat().filter((record) => Number(record.taskId) === taskId),
          error: null,
        })
      })
      .catch((error) => {
        if (!active) return
        setRecordOptionsResult({ taskId, acceptances: [], disposeProposals: [], error })
        notifyRequestError(error)
      })
    return () => { active = false }
  }, [isAssigned, reloadKey, role.id, taskId, validTaskId])

  async function handleConfirmDamageReport(report) {
    if (!report?.updatedAt) {
      notifyToast('error', 'Không thể xác nhận báo cáo vì thiếu thời điểm cập nhật. Hãy tải lại trang và thử lại.')
      return
    }
    setReportSubmittingId(report.id)
    try {
      const confirmed = await confirmWorkOrderDamageReport(report.id, {
        updatedAt: report.updatedAt,
        status: 'approved',
      })
      if (!confirmed?.id) throw new Error('Không nhận được thông tin báo cáo hư hỏng đã xác nhận.')
      setDamageReportResult((current) => ({
        taskId,
        reports: current.reports.map((item) => Number(item.id) === Number(confirmed.id) ? confirmed : item),
        error: null,
      }))
      notifyToast('success', 'Đã xác nhận báo cáo hư hỏng.')
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setReportSubmittingId(null)
    }
  }

  async function handleDeleteDamageReport(report) {
    if (!window.confirm('Bạn có chắc chắn muốn xóa báo cáo hư hỏng này không?')) return
    setReportSubmittingId(report.id)
    try {
      await deleteWorkOrderDamageReport(report.id)
      setDamageReportResult((current) => ({
        taskId,
        reports: current.reports.filter((item) => Number(item.id) !== Number(report.id)),
        error: null,
      }))
      notifyToast('success', 'Đã xóa báo cáo hư hỏng.')
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setReportSubmittingId(null)
    }
  }

  async function confirmMaintenanceRecord(recordType, record, requestedStatus) {
    if (!record?.updatedAt) {
      notifyToast('error', 'Không thể xác nhận hồ sơ vì thiếu thời điểm cập nhật. Hãy tải lại trang và thử lại.')
      return
    }

    const status = requestedStatus ?? (recordType === 'acceptance' ? 'pass' : 'approved')
    setRecordConfirmationSubmitting(true)
    setConfirmingRecordId(Number(record.id))
    try {
      const result = recordType === 'acceptance'
        ? await confirmWorkOrderAcceptance(record.id, { updatedAt: record.updatedAt, status })
        : await confirmWorkOrderDisposeProposal(record.id, { updatedAt: record.updatedAt, status })
      if (!result?.id) throw new Error('Không nhận được thông tin hồ sơ đã xác nhận.')
      notifyToast('success', recordType === 'acceptance'
        ? status === 'fail' ? 'Đã từ chối biên bản nghiệm thu.' : 'Đã xác nhận biên bản nghiệm thu.'
        : status === 'rejected' ? 'Đã từ chối đề xuất thanh lý.' : 'Đã duyệt đề xuất thanh lý.')
      setReloadKey((key) => key + 1)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setRecordConfirmationSubmitting(false)
      setConfirmingRecordId(null)
    }
  }

  async function handleConfirmOwnAcceptance(record) {
    if (role.id !== 'equipment-user' || record.status !== 'pending') return
    await confirmMaintenanceRecord('acceptance', record)
  }

  useEffect(() => {
    if (!validTaskId || role.id !== 'technician' || !isAssigned) return undefined
    let active = true
    fetchAllPages(getAiConversations, 'lịch sử chat AI', { taskId: String(taskId) })
      .then((items) => {
        if (active) setAiConversationsResult({ taskId, requestKey: aiHistoryReloadKey, items, error: null })
      })
      .catch((error) => {
        if (active) setAiConversationsResult({ taskId, requestKey: aiHistoryReloadKey, items: [], error })
      })
    return () => { active = false }
  }, [aiHistoryReloadKey, isAssigned, role.id, taskId, validTaskId])

  useEffect(() => {
    if (!validTaskId || role.id !== 'technician' || !isAssigned) return undefined
    const storedId = Number(sessionStorage.getItem(`cmms-task-ai-conversation-${taskId}`))
    if (!Number.isInteger(storedId) || storedId < 1) return undefined
    let active = true
    const requestId = ++aiConversationLoadIdRef.current
    getAiConversationById(storedId)
      .then((conversation) => {
        if (!active || requestId !== aiConversationLoadIdRef.current) return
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
        if (!active || requestId !== aiConversationLoadIdRef.current) return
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
          name: employee?.user?.fullName || employee?.user?.username || null,
          userId: employee?.user?.id ? Number(employee.user.id) : null,
          error: null,
        }))
        .catch((error) => active && setCreatorResult({ id: Number(detailCreatorId), name: null, userId: null, error }))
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

  useEffect(() => {
    if (!detailTicketId) return undefined
    let active = true
    getMaintenanceRequestById(detailTicketId)
      .then((ticket) => {
        if (!active) return
        const label = [ticket.device?.code, ticket.description].filter(Boolean).join(' — ')
        setTicketResult({ id: Number(detailTicketId), label: label || 'Yêu cầu sửa chữa', error: null })
      })
      .catch((error) => {
        if (!active) return
        setTicketResult({ id: Number(detailTicketId), label: null, error })
        notifyRequestError(error)
      })
    return () => { active = false }
  }, [detailTicketId])

  async function handleTransition(action) {
    if (!task || !isAssigned || transitionSubmitting) return
    setTransitionSubmitting(true)
    try {
      const updatedTask = action === 'start'
        ? await startWorkOrder(task.id)
        : await endWorkOrder(task.id)
      if (!updatedTask?.id) throw new Error('Không nhận được thông tin công việc.')
      setTaskResult({ id: taskId, task: updatedTask, error: null, loading: false })
      notifyToast('success', action === 'start' ? 'Đã bắt đầu Task.' : 'Đã hoàn thành Task.')
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setTransitionSubmitting(false)
    }
  }

  async function handleUpdateTask(event) {
    event.preventDefault()
    if (!task || !canEditTask || taskEditSubmitting) return
    const formData = new FormData(event.currentTarget)
    const scheduledStartAt = String(formData.get('scheduledStartAt') ?? '')
    const scheduledEndAt = String(formData.get('scheduledEndAt') ?? '')
    if (
      scheduledStartAt
      && scheduledEndAt
      && new Date(scheduledEndAt).getTime() <= new Date(scheduledStartAt).getTime()
    ) {
      notifyToast('error', 'Lịch kết thúc phải sau lịch bắt đầu.')
      return
    }

    setTaskEditSubmitting(true)
    try {
      const updatedTask = await updateWorkOrder(task.id, {
        title: String(formData.get('title') ?? '').trim(),
        content: String(formData.get('content') ?? '').trim(),
        tag: String(formData.get('tag') ?? ''),
        ...(scheduledStartAt ? { scheduledStartAt: new Date(scheduledStartAt).toISOString() } : {}),
        ...(scheduledEndAt ? { scheduledEndAt: new Date(scheduledEndAt).toISOString() } : {}),
      })
      if (!updatedTask?.id) throw new Error('Không nhận được thông tin công việc đã cập nhật.')
      setTaskResult({ id: taskId, task: updatedTask, error: null, loading: false })
      setEditingTask(false)
      notifyToast('success', `Đã cập nhật công việc "${updatedTask.title || 'công việc'}".`)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setTaskEditSubmitting(false)
    }
  }

  async function handleCreateAction(event) {
    event.preventDefault()
    if (!task || role.id !== 'technician' || !isAssigned) return
    const form = event.currentTarget
    const formData = new FormData(form)
    const content = String(formData.get('content') ?? '').trim()
    const payload = { content }
    const createAction = {
      damageReport: createWorkOrderDamageReport,
      disposeProposal: createWorkOrderDisposeProposal,
      acceptance: createWorkOrderAcceptance,
    }[selectedAction]
    const updateAction = {
      disposeProposal: updateWorkOrderDisposeProposal,
      acceptance: updateWorkOrderAcceptance,
    }[selectedAction]
    if (!createAction) return

    setActionSubmitting(true)
    try {
      const updatingDamageReport = selectedAction === 'damageReport' && editingDamageReport
      const saved = updatingDamageReport
        ? await updateWorkOrderDamageReport(editingDamageReport.id, {
          content,
        })
        : editingSubmission
          ? await updateAction(editingSubmission.id, payload)
          : await createAction({ taskId: Number(task.id), ...payload })
      if (!saved?.id) throw new Error('Không nhận được thông tin hồ sơ.')
      if (selectedAction === 'damageReport') {
        setDamageReportResult((current) => {
          const reports = current.taskId === taskId ? current.reports : []
          const updatedReport = updatingDamageReport
            ? {
              ...editingDamageReport,
              ...saved,
              content: saved.content ?? content,
              status: saved.status ?? editingDamageReport.status,
            }
            : saved
          return {
            taskId,
            reports: [updatedReport, ...reports.filter((report) => Number(report.id) !== Number(saved.id))],
            error: null,
          }
        })
      } else {
        const submission = {
          ...saved,
          id: saved.id,
          type: selectedAction,
          content: saved.content ?? content,
          status: saved.status ?? editingSubmission?.status ?? 'pending',
          createdAt: saved.createdAt ?? editingSubmission?.createdAt,
        }
        const collection = selectedAction === 'acceptance' ? 'acceptances' : 'disposeProposals'
        setRecordOptionsResult((current) => ({
          taskId,
          acceptances: current.taskId === taskId ? current.acceptances : [],
          disposeProposals: current.taskId === taskId ? current.disposeProposals : [],
          [collection]: [
            submission,
            ...(current.taskId === taskId ? current[collection] : [])
              .filter((record) => Number(record.id) !== Number(submission.id)),
          ],
          error: null,
        }))
      }
      setSelectedAction('')
      setEditingDamageReport(null)
      setEditingSubmission(null)
      form.reset()
      notifyToast('success', updatingDamageReport
        ? 'Đã cập nhật báo cáo hư hỏng.'
        : editingSubmission
          ? `Đã cập nhật ${actionLabels[selectedAction].toLocaleLowerCase('vi')}.`
          : `Đã tạo ${actionLabels[selectedAction].toLocaleLowerCase('vi')}.`)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setActionSubmitting(false)
    }

  }

  async function handleDeleteSubmission(submission) {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa ${actionLabels[submission.type].toLocaleLowerCase('vi')} này không?`)) return
    const deleteAction = submission.type === 'acceptance' ? deleteWorkOrderAcceptance : deleteWorkOrderDisposeProposal
    setActionSubmitting(true)
    try {
      await deleteAction(submission.id)
      setRecordOptionsResult((current) => ({
        ...current,
        acceptances: submission.type === 'acceptance'
          ? current.acceptances.filter((item) => Number(item.id) !== Number(submission.id))
          : current.acceptances,
        disposeProposals: submission.type === 'disposeProposal'
          ? current.disposeProposals.filter((item) => Number(item.id) !== Number(submission.id))
          : current.disposeProposals,
      }))
      if (Number(editingSubmission?.id) === Number(submission.id)) {
        setEditingSubmission(null)
        setSelectedAction('')
      }
      notifyToast('success', `Đã xóa ${actionLabels[submission.type].toLocaleLowerCase('vi')}.`)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setActionSubmitting(false)
    }
  }

  async function openAiConversation(conversationId) {
    const requestId = ++aiConversationLoadIdRef.current
    setAiConversationLoading(true)
    try {
      const conversation = await getAiConversationById(conversationId)
      if (requestId !== aiConversationLoadIdRef.current) return
      sessionStorage.setItem(aiStorageKey, String(conversation.id))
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
      setAiQuestion('')
    } catch (error) {
      if (requestId !== aiConversationLoadIdRef.current) return
      setAiChatResult({ taskId, conversationId: null, messages: [], error })
      notifyRequestError(error)
    } finally {
      if (requestId === aiConversationLoadIdRef.current) setAiConversationLoading(false)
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
        taskId: positiveIdOrNull(task.id),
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
      setAiHistoryReloadKey((key) => key + 1)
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
    return <section className="resource-page"><div className="api-feedback api-feedback--error" role="alert">Công việc không hợp lệ.</div></section>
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
  const canCreateDamageReport = role.id === 'technician' && isAssigned && task.stage === 'in_progress' && Boolean(task.deviceId)
  const canCreateDisposeProposal = role.id === 'technician'
    && isAssigned
    && ['in_progress', 'done'].includes(task.stage)
    && Boolean(task.deviceId)
  const canCreateAcceptance = role.id === 'technician' && isAssigned && ['in_progress', 'done'].includes(task.stage)
  const availableActions = [
    ...(canCreateDamageReport ? ['damageReport'] : []),
    ...(canCreateDisposeProposal ? ['disposeProposal'] : []),
    ...(canCreateAcceptance ? ['acceptance'] : []),
  ]
  const showTechnicianActionForm = Boolean(
    selectedAction
    && (availableActions.includes(selectedAction) || editingDamageReport || editingSubmission),
  )
  const technicianPanelClassName = role.id === 'technician' && isAssigned
    ? 'work-order-detail__panel work-order-detail__panel--technician'
    : 'work-order-detail__panel'
  const creatorName = creatorResult.id === Number(task.creatorId)
    ? creatorResult.error ? 'Không tải được tên người tạo' : creatorResult.name || 'Không có tên người tạo'
    : task.creatorId ? 'Đang tải...' : '—'
  const creatorLink = creatorResult.id === Number(task.creatorId) && creatorResult.userId
    ? <Link className="device-code-link" to={`/${role.id}/users/${creatorResult.userId}`}>{creatorName}</Link>
    : creatorName
  const deviceCode = deviceResult.id === Number(task.deviceId)
    ? deviceResult.error ? 'Không tải được mã thiết bị' : deviceResult.code || 'Không có mã thiết bị'
    : task.deviceId ? 'Đang tải...' : 'Chưa liên kết'
  const ticketLabel = !task.ticketId
    ? 'Chưa liên kết'
    : ticketResult.id === Number(task.ticketId)
      ? ticketResult.error ? 'Không tải được thông tin yêu cầu' : ticketResult.label || 'Yêu cầu sửa chữa'
      : 'Đang tải...'
  const ticketLink = task.ticketId && role.id !== 'technician'
    ? (
      <Link
        className="device-code-link"
        state={{ openTicketId: Number(task.ticketId) }}
        to={`/${role.id}/requests`}
      >{ticketLabel}</Link>
    )
    : ticketLabel
  const linkedDeviceCode = task.ticketId && task.deviceId
    ? <Link className="device-code-link" to={`/${role.id}/equipment/${task.deviceId}`}>{deviceCode}</Link>
    : deviceCode
  const taskFields = [
    ['Mã công việc', `TASK-${task.id}`, ''],
    ['Tiêu đề', task.title || '—', 'title'],
    ['Người tạo', creatorLink, ''],
    ['Loại công việc', taskTags[task.tag] ?? task.tag ?? '—', 'tag'],
    ['Trạng thái', taskStages[task.stage] ?? task.stage ?? '—', ''],
    ['Thiết bị', linkedDeviceCode, ''],
    ['Yêu cầu sửa chữa', ticketLink, ''],
    ['Ngày tạo', formatDate(task.createdAt), ''],
    ['Cập nhật lần cuối', formatDate(task.updatedAt), ''],
  ]
  const scheduledFields = [
    ['Bắt đầu', formatDate(task.scheduledStartAt), 'scheduledStartAt'],
    ['Kết thúc', formatDate(task.scheduledEndAt), 'scheduledEndAt'],
  ]
  const actualFields = [
    ['Bắt đầu', formatDate(task.actualStartAt)],
    ['Kết thúc', formatDate(task.actualEndAt)],
  ]

  return (
    <section className="resource-page work-order-detail">
      <div className="page-heading">
        <div>
          <h1>{task.title || 'Chi tiết công việc'}</h1>
        </div>
        <div className="work-order-detail__header-actions">
          {canEditTask && !isEditingTask && (
            <button className="button button--primary work-order-detail__edit-toggle" onClick={() => setEditingTask(true)} type="button">
              <Pencil size={14} /> Chỉnh sửa
            </button>
          )}
          <Link className="button button--secondary" to={`/${role.id}/work-orders`}><ArrowLeft size={14} /> Về danh sách Task</Link>
        </div>
      </div>
      <section className={`panel ${technicianPanelClassName}`}>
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
              </div>
            </header>
            {(canStart || canEnd || availableActions.length > 0 || Boolean(task.deviceId)) && (
              <div className="work-order-detail__action-list">
                <div className="work-order-detail__action-row">
                  <TaskHandoverPanel key={`handover-${task.id}`} roleId={role.id} showNotice={false} task={task} />
                  {availableActions.map((action) => (
                    <button
                      className={`button ${selectedAction === action ? 'button--primary' : 'button--secondary'}`}
                      key={action}
                      onClick={() => {
                        setEditingDamageReport(null)
                        setEditingSubmission(null)
                        setSelectedAction((current) => current === action ? '' : action)
                      }}
                      type="button"
                    >{action === 'acceptance' ? 'Tạo biên bản nghiệm thu' : actionLabels[action]}</button>
                  ))}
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
                </div>
                <p className="work-order-action__notice">
                  {task.deviceId
                    ? 'Thiết bị, Task, người giao và nhân viên đang sử dụng thiết bị sẽ được điền sẵn trong Nghiệp vụ thiết bị.'
                    : 'Task chưa liên kết thiết bị để lập biên bản bàn giao.'}
                </p>
              </div>
            )}
            {task.stage === 'todo' && !task.deviceId && <p className="work-order-detail__notice">Cần liên kết thiết bị trước khi bắt đầu Task.</p>}
            {task.stage === 'in_progress' && !task.deviceId && (
              <p className="work-order-detail__notice">Báo cáo hư hỏng và đề xuất thanh lý cần Task có thiết bị liên kết.</p>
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
          <form onSubmit={handleUpdateTask}>
            <dl className="work-order-detail__grid">
              {taskFields.map(([label, value, field]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className={isEditingTask && !field ? 'work-order-detail__field-readonly' : undefined}>
                    {isEditingTask && field === 'title' ? (
                      <input aria-label="Tiêu đề" className="work-order-detail__field-input" defaultValue={task.title} maxLength="160" name="title" required />
                    ) : isEditingTask && field === 'tag' ? (
                      <select aria-label="Loại công việc" className="work-order-detail__field-input" defaultValue={task.tag} name="tag" required>
                        <option value="maintenance">Bảo trì</option>
                        <option value="repair">Sửa chữa</option>
                        <option value="handover_device">Bàn giao thiết bị</option>
                        <option value="other">Khác</option>
                      </select>
                    ) : value || '—'}
                  </dd>
                </div>
              ))}
              <div className="work-order-detail__content">
                <dt>Nội dung</dt>
                <dd>
                  {isEditingTask
                    ? <textarea aria-label="Nội dung" className="work-order-detail__field-input work-order-detail__field-input--content" defaultValue={task.content} name="content" required />
                    : task.content || '—'}
                </dd>
              </div>
            </dl>
            <section aria-label="Thời gian dự kiến" className="work-order-detail__time-group">
              <h3>Thời gian dự kiến</h3>
              <dl className="work-order-detail__grid">
                {scheduledFields.map(([label, value, field]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {isEditingTask
                        ? <input aria-label={`Lịch ${label.toLowerCase()}`} className="work-order-detail__field-input" defaultValue={formatDateTimeInput(task[field])} name={field} type="datetime-local" />
                        : value || '—'}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <section aria-label="Thời gian thực tế" className="work-order-detail__time-group">
              <h3>Thời gian thực tế</h3>
              <dl className="work-order-detail__grid">
                {actualFields.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd className={isEditingTask ? 'work-order-detail__field-readonly' : ''}>{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </section>
            {isEditingTask && (
              <div className="work-order-detail__inline-actions">
                <button className="button button--primary" disabled={taskEditSubmitting} type="submit">{taskEditSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
                <button className="button button--secondary" disabled={taskEditSubmitting} onClick={() => setEditingTask(false)} type="button">Hủy</button>
              </div>
            )}
          </form>
        </details>
        {role.id === 'technician' && isAssigned && (
          <TaskHandoverRecords key={`handover-records-${task.id}`} taskId={task.id} />
        )}
        {role.id === 'technician' && isAssigned && (
          <div className="work-order-detail__task-tools">
            <TaskInventoryUsagePanel enabled={task.stage === 'in_progress'} key={task.id} task={task} />
          </div>
        )}
        {role.id === 'technician' && isAssigned && recordOptions && !recordOptions.error && (
          <div className="work-order-detail__submissions">
            <h3>Đề xuất thanh lý</h3>
            {recordOptions.disposeProposals.length === 0 && (
              <p className="work-order-detail__notice">Task chưa có đề xuất thanh lý.</p>
            )}
            {recordOptions.disposeProposals.map((record) => {
              const submission = { ...record, type: 'disposeProposal' }
              return (
                <article key={`${submission.type}-${submission.id}`}>
                  <strong>{actionLabels[submission.type]}</strong>
                  <span>{proposalStatuses[submission.status] ?? submission.status}</span>
                  <p>{submission.content || 'Không có nội dung mô tả.'}</p>
                  <small>{formatDate(submission.createdAt)}</small>
                  {submission.status === 'pending' && (
                    <div className="task-proposal__actions">
                      <button
                        className="button button--secondary"
                        disabled={actionSubmitting}
                        onClick={() => {
                          setSelectedAction(submission.type)
                          setEditingDamageReport(null)
                          setEditingSubmission(submission)
                        }}
                        type="button"
                      >Sửa</button>
                      <button
                        className="button button--secondary"
                        disabled={actionSubmitting}
                        onClick={() => handleDeleteSubmission(submission)}
                        type="button"
                      >Xóa</button>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
        {role.id === 'technician' && isAssigned && (
          <section aria-label="Biên bản nghiệm thu đã tạo" className="work-order-detail__record-list">
            <h3>Biên bản nghiệm thu</h3>
            {recordOptions?.error && (
              <div className="api-feedback api-feedback--error" role="status">
                Không thể tải biên bản nghiệm thu.
                <button className="button button--secondary" onClick={retryLoad} type="button">Thử lại</button>
              </div>
            )}
            {!recordOptions && <p className="work-order-detail__notice">Đang tải biên bản nghiệm thu...</p>}
            {recordOptions && !recordOptions.error && recordOptions.acceptances.length === 0 && (
              <p className="work-order-detail__notice">
                {canCreateAcceptance
                  ? 'Task chưa có biên bản nghiệm thu. Tạo biên bản để người phụ trách có thể phê duyệt trước khi đánh giá Task.'
                  : 'Task chưa có biên bản nghiệm thu.'}
              </p>
            )}
            {recordOptions?.acceptances.map((record) => (
              <article className="work-order-detail__record" key={record.id}>
                <header>
                  <strong>Biên bản #{record.id}</strong>
                  <span className={`work-order-detail__report-status work-order-detail__report-status--${record.status}`}>
                    {acceptanceStatuses[record.status] ?? record.status}
                  </span>
                </header>
                <p>{record.content || 'Không có nội dung mô tả.'}</p>
                <small>
                  Tạo lúc: {formatDate(record.createdAt)}
                  {record.approver_id ? ` · Người xác nhận: nhân viên #${record.approver_id}` : ''}
                </small>
                {record.status === 'pending' && (
                  <footer>
                    <button className="button button--secondary" disabled={actionSubmitting} onClick={() => {
                      setSelectedAction('acceptance')
                      setEditingDamageReport(null)
                      setEditingSubmission({ ...record, type: 'acceptance' })
                    }} type="button">Sửa</button>
                    <button className="button button--secondary" disabled={actionSubmitting} onClick={() => handleDeleteSubmission({ ...record, type: 'acceptance' })} type="button">Xóa</button>
                  </footer>
                )}
              </article>
            ))}
          </section>
        )}
        {['admin', 'manager'].includes(role.id) && (
          <div className="work-order-detail__task-tools">
            <TaskInventoryUsagePanel enabled={false} key={`inventory-${task.id}`} readOnly task={task} />
          </div>
        )}
        {role.id !== 'technician' && (
          <section aria-label="Báo cáo hư hỏng" className="work-order-detail__damage-reports">
            <header className="work-order-detail__report-heading">
              <div><h3>Báo cáo hư hỏng</h3></div>
              <span className="work-order-detail__report-count">{damageReportsLoading ? '…' : damageReports.length}</span>
            </header>
            {damageReportsLoading && <p className="work-order-detail__notice">Đang tải báo cáo...</p>}
            {damageReportsError && (
              <div className="api-feedback api-feedback--error" role="status">
                Không thể tải báo cáo hư hỏng.
                <button className="button button--secondary" onClick={() => setReloadKey((key) => key + 1)} type="button">Thử lại</button>
              </div>
            )}
            {!damageReportsLoading && !damageReportsError && damageReports.length === 0 && (
              <p className="work-order-detail__notice">Chưa có báo cáo hư hỏng cho Task này.</p>
            )}
            {damageReports.map((report) => (
              <article className="work-order-detail__damage-report" key={report.id}>
                <header>
                  <strong>Báo cáo hư hỏng</strong>
                  <span className={`work-order-detail__report-status work-order-detail__report-status--${report.status}`}>
                    {proposalStatuses[report.status] ?? report.status}
                  </span>
                </header>
                <p>{report.content || 'Không có nội dung mô tả.'}</p>
                <footer>
                  <small>Tạo lúc: {formatDate(report.createdAt)}</small>
                  {report.status === 'pending' && (
                    <button
                      className="button button--primary"
                      disabled={reportSubmittingId !== null}
                      onClick={() => handleConfirmDamageReport(report)}
                      type="button"
                    ><CheckCircle2 size={14} />{reportSubmittingId === report.id ? 'Đang xác nhận...' : 'Xác nhận'}</button>
                  )}
                </footer>
              </article>
            ))}
          </section>
        )}
        {['admin', 'manager', 'equipment-user'].includes(role.id) && (
          <section aria-label="Xác nhận hồ sơ bảo trì" className="work-order-detail__maintenance-records" id="maintenance-acceptance">
            <header className="work-order-detail__report-heading">
              <h3>Xác nhận hồ sơ bảo trì</h3>
              {recordOptions && !recordOptions.error && (
                <span className="work-order-detail__report-count">{maintenanceRecords.length}</span>
              )}
            </header>
            {recordOptions?.error && (
              <div className="api-feedback api-feedback--error" role="status">
                Không thể tải hồ sơ bảo trì.
                <button className="button button--secondary" onClick={retryLoad} type="button">Thử lại</button>
              </div>
            )}
            {!recordOptions && <p className="work-order-detail__notice">Đang tải hồ sơ bảo trì...</p>}
            {recordOptions && !recordOptions.error && (
              <>
                <div className="filter-grid work-order-detail__record-filters">
                  <label>Loại hồ sơ
                    <ClearableFilter
                      kind="select"
                      label="loại hồ sơ"
                      onClear={() => {
                        setRecordType('all')
                        setRecordFilterId('')
                      }}
                      value={recordType === 'all' ? '' : recordType}
                    >
                      <select onChange={(event) => {
                        setRecordType(event.target.value)
                        setRecordFilterId('')
                      }} value={recordType}>
                        <option value="all">Tất cả hồ sơ</option>
                        <option value="acceptance">Biên bản nghiệm thu</option>
                        {['admin', 'manager'].includes(role.id) && <option value="disposeProposal">Đề xuất thanh lý</option>}
                      </select>
                    </ClearableFilter>
                  </label>
                  <label>Hồ sơ
                    <ClearableFilter kind="select" label="hồ sơ" onClear={() => setRecordFilterId('')} value={recordFilterId}>
                      <select
                        aria-label="Lọc theo hồ sơ"
                        disabled={!typeFilteredRecords.length}
                        onChange={(event) => setRecordFilterId(event.target.value)}
                        value={recordFilterId}
                      >
                        <option value="">Tất cả hồ sơ</option>
                        {typeFilteredRecords.map((record) => (
                          <option key={`${record.recordType}-${record.id}`} value={`${record.recordType}:${record.id}`}>
                            {record.recordType === 'acceptance' ? 'Biên bản nghiệm thu' : 'Đề xuất thanh lý'} #{record.id}
                          </option>
                        ))}
                      </select>
                    </ClearableFilter>
                  </label>
                </div>
                {filteredMaintenanceRecords.length > 0 ? (
                  <div className="work-order-detail__records-scroll">
                    <table className="work-order-detail__records-table">
                      <thead>
                        <tr>
                          <th>Loại hồ sơ</th>
                          <th>Nội dung</th>
                          <th>Trạng thái</th>
                          <th>Ngày tạo</th>
                          <th>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMaintenanceRecords.map((record) => {
                          const isAcceptance = record.recordType === 'acceptance'
                          const isConfirming = recordConfirmationSubmitting
                            && confirmingRecordId === Number(record.id)
                          const canConfirm = record.status === 'pending'
                            && (['admin', 'manager'].includes(role.id) || (role.id === 'equipment-user' && isAcceptance))
                          return (
                            <tr key={`${record.recordType}-${record.id}`}>
                              <td>{isAcceptance ? 'Biên bản nghiệm thu' : 'Đề xuất thanh lý'}</td>
                              <td>{record.content || '—'}</td>
                              <td>
                                <span className={`work-order-detail__report-status work-order-detail__report-status--${record.status}`}>
                                  {isAcceptance
                                    ? acceptanceStatuses[record.status] ?? record.status
                                    : proposalStatuses[record.status] ?? record.status}
                                </span>
                              </td>
                              <td>{formatDate(record.createdAt)}</td>
                              <td>
                                {canConfirm ? (
                                  <div className="work-order-detail__record-actions">
                                    <button
                                      aria-label={`${isAcceptance ? 'Xác nhận' : 'Phê duyệt'} hồ sơ #${record.id}`}
                                      className="work-order-detail__approve-button"
                                      disabled={recordConfirmationSubmitting}
                                      onClick={() => isAcceptance && role.id === 'equipment-user'
                                        ? handleConfirmOwnAcceptance(record)
                                        : confirmMaintenanceRecord(record.recordType, record)}
                                      title={isConfirming
                                        ? 'Đang xử lý xác nhận'
                                        : isAcceptance ? 'Xác nhận biên bản nghiệm thu' : 'Phê duyệt đề xuất thanh lý'}
                                      type="button"
                                    ><CheckCircle2 aria-hidden="true" size={17} /></button>
                                    {!isAcceptance && ['admin', 'manager'].includes(role.id) && (
                                      <button
                                        aria-label={`Từ chối đề xuất thanh lý #${record.id}`}
                                        className="work-order-detail__reject-button"
                                        disabled={recordConfirmationSubmitting}
                                        onClick={() => confirmMaintenanceRecord(record.recordType, record, 'rejected')}
                                        title="Từ chối đề xuất thanh lý"
                                        type="button"
                                      ><X aria-hidden="true" size={17} /></button>
                                    )}
                                    {isAcceptance && ['admin', 'manager'].includes(role.id) && (
                                      <button
                                        aria-label={`Từ chối biên bản nghiệm thu #${record.id}`}
                                        className="work-order-detail__reject-button"
                                        disabled={recordConfirmationSubmitting}
                                        onClick={() => confirmMaintenanceRecord(record.recordType, record, 'fail')}
                                        title="Từ chối biên bản nghiệm thu"
                                        type="button"
                                      ><X aria-hidden="true" size={17} /></button>
                                    )}
                                  </div>
                                ) : <span aria-label="Không có thao tác">—</span>}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="work-order-detail__notice">
                    {maintenanceRecords.length ? 'Không có hồ sơ phù hợp với bộ lọc.' : 'Chưa có hồ sơ bảo trì cho Task này.'}
                  </p>
                )}
              </>
            )}
          </section>
        )}
        {role.id === 'technician' && isAssigned && (
          <section aria-label="Báo cáo và hỗ trợ sửa chữa" className="work-order-detail__technician" id="maintenance-acceptance">
            <div className="work-order-detail__workspace">
              <div className="work-order-detail__report-area">
                {showTechnicianActionForm && (
                  <form
                    className="api-form work-order-detail__form"
                    key={editingDamageReport
                      ? `damage-report-${editingDamageReport.id}`
                      : editingSubmission ? `${editingSubmission.type}-${editingSubmission.id}` : `create-${selectedAction}`}
                    onSubmit={handleCreateAction}
                    ref={damageReportFormRef}
                  >
                    <h3>{editingDamageReport
                      ? 'Cập nhật báo cáo hư hỏng'
                      : editingSubmission ? `Cập nhật ${actionLabels[selectedAction].toLocaleLowerCase('vi')}` : actionLabels[selectedAction]}</h3>
                    <label className="api-form__wide"><FieldTitle optional>Nội dung</FieldTitle><textarea className="work-order-detail__content-input" defaultValue={editingDamageReport?.content ?? editingSubmission?.content ?? ''} name="content" rows={3} /></label>
                    <div className="api-form__actions">
                      <button className="button button--primary" disabled={actionSubmitting} type="submit">
                        {actionSubmitting
                          ? 'Đang lưu...'
                          : editingDamageReport || editingSubmission
                            ? 'Lưu thay đổi'
                            : selectedAction === 'acceptance' ? 'Tạo biên bản nghiệm thu' : 'Gửi yêu cầu'}
                      </button>
                      <button className="button button--secondary" disabled={actionSubmitting} onClick={() => {
                        setSelectedAction('')
                        setEditingDamageReport(null)
                        setEditingSubmission(null)
                      }} type="button">Hủy</button>
                    </div>
                  </form>
                )}
                <section aria-label="Báo cáo hư hỏng đã tạo" className="work-order-detail__damage-reports">
                  <header className="work-order-detail__report-heading">
                    <div>
                      <h3>Báo cáo hư hỏng</h3>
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
                        <strong>Báo cáo hư hỏng</strong>
                        <span className={`work-order-detail__report-status work-order-detail__report-status--${report.status}`}>
                          {proposalStatuses[report.status] ?? report.status}
                        </span>
                      </header>
                      <p>{report.content || 'Không có nội dung mô tả.'}</p>
                      <footer>
                        <small>Tạo lúc: {formatDate(report.createdAt)}</small>
                        <div className="work-order-detail__damage-report-actions">
                          <button
                            className="button button--secondary"
                            disabled={actionSubmitting || reportSubmittingId !== null}
                            onClick={() => {
                              setEditingDamageReport(report)
                              setSelectedAction('damageReport')
                            }}
                            type="button"
                          >Sửa báo cáo</button>
                          <button
                            className="button button--secondary"
                            disabled={actionSubmitting || reportSubmittingId !== null}
                            onClick={() => handleDeleteDamageReport(report)}
                            type="button"
                          >{reportSubmittingId === report.id ? <><Trash2 size={14} /> Đang xóa...</> : <><Trash2 size={14} /> Xóa</>}</button>
                        </div>
                      </footer>
                    </article>
                  ))}
                </section>
              </div>
              <section aria-label="Chatbot AI hỗ trợ sửa chữa" className="work-order-detail__ai">
                <header className="work-order-detail__ai-header">
                  <div><h3><Bot size={16} /> AI hỗ trợ sửa chữa</h3></div>
                  {(aiChat.messages.length > 0 || aiChat.error) && (
                    <button className="button button--secondary" disabled={aiSubmitting || aiMessagesLoading} onClick={startNewAiConversation} type="button">Chat mới</button>
                  )}
                </header>
                <div className="work-order-detail__ai-layout">
                  <aside aria-label="Lịch sử chat AI theo Task" className="work-order-detail__ai-history">
                    <h4>Lịch sử chat</h4>
                    <div className="work-order-detail__ai-history-list">
                      {aiConversationsLoading && <p className="work-order-detail__notice">Đang tải lịch sử...</p>}
                      {aiConversationsError && (
                        <div className="api-feedback api-feedback--error" role="alert">
                          <span>{aiConversationsError.message || 'Không thể tải lịch sử chat.'}</span>
                          <button className="button button--secondary" onClick={() => setAiHistoryReloadKey((key) => key + 1)} type="button">Thử lại</button>
                        </div>
                      )}
                      {!aiConversationsLoading && !aiConversationsError && aiConversations.length === 0 && (
                        <p className="work-order-detail__ai-history-empty">Chưa có cuộc trò chuyện cho Task này.</p>
                      )}
                      {aiConversations.map((conversation) => (
                        <button
                          aria-pressed={Number(aiChat.conversationId) === Number(conversation.id)}
                          className={`work-order-detail__ai-history-item${Number(aiChat.conversationId) === Number(conversation.id) ? ' is-active' : ''}`}
                          disabled={aiSubmitting || aiMessagesLoading}
                          key={conversation.id}
                          onClick={() => openAiConversation(conversation.id)}
                          type="button"
                        >
                          <strong>{conversation.title || `Cuộc trò chuyện #${conversation.id}`}</strong>
                          <small>{formatDate(conversation.updatedAt)}</small>
                        </button>
                      ))}
                    </div>
                  </aside>
                  <div className="work-order-detail__ai-chat">
                    <p className="work-order-detail__ai-safety">Hãy xác minh hướng dẫn và tuân thủ quy trình an toàn trước khi thao tác.</p>
                    <div aria-live="polite" className="work-order-detail__ai-messages">
                      {aiMessagesLoading && <p className="work-order-detail__notice">Đang tải cuộc trò chuyện...</p>}
                      {!aiMessagesLoading && aiChat.messages.length === 0 && (
                        <div className="work-order-detail__ai-empty">
                          <span><Bot size={20} /></span>
                          <strong>Bạn cần hỗ trợ gì?</strong>
                          <p>Mô tả tình trạng thiết bị hoặc hỏi về cách kiểm tra và sửa chữa.</p>
                        </div>
                      )}
                      {aiChat.messages.map((message, index) => (
                        <article className={`work-order-detail__ai-message work-order-detail__ai-message--${message.role}`} key={`${message.role}-${index}`}>
                          <strong>{message.role === 'assistant' ? 'AI' : 'Bạn'}</strong>
                          <div className={`work-order-detail__ai-content work-order-detail__ai-content--${message.role}`}>
                            {message.role === 'assistant' ? renderAiMarkdown(message.content) : message.content}
                          </div>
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
                      <label htmlFor="work-order-ai-question"><FieldTitle required>Câu hỏi cho AI</FieldTitle></label>
                      <textarea
                        aria-label="Câu hỏi cho AI"
                        id="work-order-ai-question"
                        maxLength="2000"
                        onChange={(event) => setAiQuestion(event.target.value)}
                        placeholder="Nhập câu hỏi về tình trạng hoặc cách sửa chữa..."
                        required
                        value={aiQuestion}
                      />
                      <button aria-label="Gửi câu hỏi" className="button button--primary" disabled={aiSubmitting || aiMessagesLoading || !aiQuestion.trim()} type="submit">
                        <Send size={14} /> Gửi
                      </button>
                    </form>
                  </div>
                </div>
              </section>
            </div>
          </section>
        )}
      </section>
    </section>
  )
}
