import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Bot, CheckCircle2, RefreshCw, Send, Trash2 } from 'lucide-react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import { TaskInventoryUsagePanel, TaskRetrieveHandoverPanel } from '../components/WorkOrderTaskActions.jsx'
import { askAiAssistant, getAiConversationById } from '../../../services/api/ai.js'
import { getEmployeeById } from '../../../services/api/employees.js'
import { getEquipmentById } from '../../../services/api/equipment.js'
import { getMaintenanceRequestById } from '../../../services/api/requests.js'
import {
  createWorkOrderDamageReport,
  createWorkOrderDisposeProposal,
  createWorkOrderProposal,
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
  proposal: 'Đề xuất chỉnh sửa Task',
  damageReport: 'Báo cáo hư hỏng',
  disposeProposal: 'Yêu cầu thanh lý',
  acceptance: 'Biên bản nghiệm thu',
}

const proposalStatuses = {
  pending: 'Chờ xác nhận',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
}

function positiveIdOrNull(value) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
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
  const [taskResult, setTaskResult] = useState({ id: null, task: null, error: null, loading: true })
  const [assignmentResult, setAssignmentResult] = useState({ id: null, assigned: false, error: null })
  const [creatorResult, setCreatorResult] = useState({ id: null, name: null, error: null })
  const [deviceResult, setDeviceResult] = useState({ id: null, code: null, error: null })
  const [ticketResult, setTicketResult] = useState({ id: null, label: null, error: null })
  const [damageReportResult, setDamageReportResult] = useState({ taskId: null, reports: [], error: null })
  const [selectedAction, setSelectedAction] = useState('')
  const [editingDamageReport, setEditingDamageReport] = useState(null)
  const [editingSubmission, setEditingSubmission] = useState(null)
  const damageReportFormRef = useRef(null)
  const [aiChatResult, setAiChatResult] = useState({ taskId: null, conversationId: null, messages: [], error: null })
  const [aiQuestion, setAiQuestion] = useState('')
  const [aiSubmitting, setAiSubmitting] = useState(false)
  const [actionSubmitting, setActionSubmitting] = useState(false)
  const [reportSubmittingId, setReportSubmittingId] = useState(null)
  const [recordConfirmationSubmitting, setRecordConfirmationSubmitting] = useState(false)
  const [confirmingRecordId, setConfirmingRecordId] = useState(null)
  const [recordType, setRecordType] = useState('acceptance')
  const [recordOptionsResult, setRecordOptionsResult] = useState({
    taskId: null,
    acceptances: [],
    disposeProposals: [],
    error: null,
  })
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
  const detailCreatorId = task?.creatorId
  const detailDeviceId = task?.deviceId
  const detailTicketId = task?.ticketId
  const pendingAcceptances = (recordOptions?.acceptances ?? []).filter((record) => record.status === 'pending')
  const pendingDisposeProposals = (recordOptions?.disposeProposals ?? []).filter((record) => record.status === 'pending')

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
    if (!validTaskId || (role.id === 'technician' && !isAssigned)) return undefined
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
    if (!validTaskId || (role.id === 'technician' && !isAssigned)) return undefined
    let active = true
    const query = { taskId: String(taskId), me: 'false' }
    const acceptanceStatuses = ['pending', 'approved', 'rejected']
    Promise.all([
      Promise.all(acceptanceStatuses.map((status) => fetchAllPages(
        getWorkOrderAcceptances,
        'biên bản nghiệm thu',
        { ...query, status },
      ))),
      ['admin', 'manager'].includes(role.id)
        ? fetchAllPages(getWorkOrderDisposeProposals, 'đề xuất thanh lý', { ...query, status: 'pending' })
        : Promise.resolve([]),
    ])
      .then(([acceptancePages, disposeProposals]) => {
        if (active) setRecordOptionsResult({
          taskId,
          acceptances: acceptancePages.flat().filter((record) => Number(record.taskId) === taskId),
          disposeProposals,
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
    setReportSubmittingId(report.id)
    try {
      const confirmed = await confirmWorkOrderDamageReport(report.id)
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

  async function confirmMaintenanceRecord(recordType, record, form) {
    if (!record?.updatedAt) {
      notifyToast('error', 'Không thể xác nhận hồ sơ vì thiếu thời điểm cập nhật. Hãy tải lại trang và thử lại.')
      return
    }

    setRecordConfirmationSubmitting(true)
    setConfirmingRecordId(Number(record.id))
    try {
      const result = recordType === 'acceptance'
        ? await confirmWorkOrderAcceptance(record.id, { updatedAt: record.updatedAt, status: 'approved' })
        : await confirmWorkOrderDisposeProposal(record.id, { updatedAt: record.updatedAt, status: 'approved' })
      if (!result?.id) throw new Error('Không nhận được thông tin hồ sơ đã xác nhận.')
      notifyToast('success', 'Đã gửi xác nhận hồ sơ.')
      form?.reset()
      setRecordType('acceptance')
      setReloadKey((key) => key + 1)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setRecordConfirmationSubmitting(false)
      setConfirmingRecordId(null)
    }
  }

  async function handleConfirmMaintenanceRecord(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const recordId = positiveIdOrNull(formData.get('recordId'))
    const selectedRecordType = String(formData.get('recordType') ?? '')
    const canConfirmType = selectedRecordType === 'acceptance'
      ? ['admin', 'manager'].includes(role.id)
      : selectedRecordType === 'disposeProposal' && ['admin', 'manager'].includes(role.id)
    if (!recordId || !canConfirmType) {
      notifyToast('error', 'Hãy chọn hồ sơ hợp lệ để xác nhận.')
      return
    }
    const record = (selectedRecordType === 'acceptance'
      ? pendingAcceptances
      : pendingDisposeProposals).find((item) => Number(item.id) === recordId)
    if (!record) {
      notifyToast('error', 'Hồ sơ không còn chờ xác nhận. Hãy tải lại trang và thử lại.')
      return
    }
    await confirmMaintenanceRecord(selectedRecordType, record, form)
  }

  async function handleConfirmOwnAcceptance(record) {
    if (role.id !== 'equipment-user' || record.status !== 'pending') return
    await confirmMaintenanceRecord('acceptance', record)
  }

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

  async function handleCreateAction(event) {
    event.preventDefault()
    if (!task || role.id !== 'technician' || !isAssigned) return
    const form = event.currentTarget
    const formData = new FormData(form)
    const content = String(formData.get('content') ?? '').trim()
    const payload = { content }
    const status = String(formData.get('status') ?? '')
    if (editingSubmission && selectedAction !== 'acceptance' && status) payload.status = status
    const createAction = {
      proposal: createWorkOrderProposal,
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
          status: String(formData.get('status') ?? editingDamageReport.status),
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
              status: saved.status ?? String(formData.get('status') ?? editingDamageReport.status),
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
          review: saved.review ?? review,
          status: saved.status ?? editingSubmission?.status ?? 'pending',
          createdAt: saved.createdAt ?? editingSubmission?.createdAt,
        }
        if (selectedAction === 'acceptance') {
          setRecordOptionsResult((current) => ({
            taskId,
            acceptances: [
              submission,
              ...(current.taskId === taskId ? current.acceptances : [])
                .filter((record) => Number(record.id) !== Number(submission.id)),
            ],
            disposeProposals: current.taskId === taskId ? current.disposeProposals : [],
            error: null,
          }))
        } else {
          setSubmittedActions((current) => editingSubmission
            ? current.map((item) => Number(item.id) === Number(submission.id) ? submission : item)
            : [submission, ...current])
        }
      }
      setSelectedAction('')
      setEditingDamageReport(null)
      setEditingSubmission(null)
      form.reset()
      if (selectedAction === 'acceptance') setReloadKey((key) => key + 1)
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
      setSubmittedActions((current) => current.filter((item) => Number(item.id) !== Number(submission.id)))
      if (submission.type === 'acceptance') {
        setRecordOptionsResult((current) => ({
          ...current,
          acceptances: current.acceptances.filter((item) => Number(item.id) !== Number(submission.id)),
        }))
        setReloadKey((key) => key + 1)
      }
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
  const canCreateProposal = role.id === 'technician' && isAssigned && task.stage === 'todo'
  const canCreateDamageReport = role.id === 'technician' && isAssigned && task.stage === 'in_progress' && Boolean(task.deviceId)
  const canCreateDisposeProposal = role.id === 'technician'
    && isAssigned
    && ['in_progress', 'done'].includes(task.stage)
    && Boolean(task.deviceId)
  const canCreateAcceptance = role.id === 'technician' && isAssigned && ['in_progress', 'done'].includes(task.stage)
  const availableActions = [
    ...(canCreateProposal ? ['proposal'] : []),
    ...(canCreateDamageReport ? ['damageReport'] : []),
    ...(canCreateDisposeProposal ? ['disposeProposal'] : []),
    ...(canCreateAcceptance ? ['acceptance'] : []),
  ]
  const creatorName = creatorResult.id === Number(task.creatorId)
    ? creatorResult.error ? 'Không tải được tên người tạo' : creatorResult.name || 'Không có tên người tạo'
    : task.creatorId ? 'Đang tải...' : '—'
  const deviceCode = deviceResult.id === Number(task.deviceId)
    ? deviceResult.error ? 'Không tải được mã thiết bị' : deviceResult.code || 'Không có mã thiết bị'
    : task.deviceId ? 'Đang tải...' : 'Chưa liên kết'
  const ticketLabel = !task.ticketId
    ? 'Chưa liên kết'
    : ticketResult.id === Number(task.ticketId)
      ? ticketResult.error ? 'Không tải được thông tin yêu cầu' : ticketResult.label || 'Yêu cầu sửa chữa'
      : 'Đang tải...'
  const linkedDeviceCode = task.ticketId && task.deviceId
    ? <Link className="device-code-link" to={`/${role.id}/equipment/${task.deviceId}`}>{deviceCode}</Link>
    : deviceCode
  const taskFields = [
    ['Tiêu đề', task.title || '—'],
    ['Người tạo', creatorName],
    ['Loại công việc', taskTags[task.tag] ?? task.tag ?? '—'],
    ['Trạng thái', taskStages[task.stage] ?? task.stage ?? '—'],
    ['Thiết bị', linkedDeviceCode],
    ['Yêu cầu sửa chữa', ticketLabel],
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
          <h1>{task.title || 'Chi tiết công việc'}</h1>
          <p className="page-description">Chi tiết công việc và các thao tác dành cho vai trò của bạn.</p>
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
                    onClick={() => {
                      setEditingDamageReport(null)
                      setEditingSubmission(null)
                      setSelectedAction((current) => current === action ? '' : action)
                    }}
                    type="button"
                  >{action === 'acceptance' ? 'Tạo biên bản nghiệm thu' : actionLabels[action]}</button>
                ))}
              </div>
            )}
            {canCreateAcceptance && (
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
                  <p className="work-order-detail__notice">Task chưa có biên bản nghiệm thu. Tạo biên bản để người phụ trách có thể phê duyệt trước khi đánh giá Task.</p>
                )}
                {recordOptions?.acceptances.map((record) => (
                  <article className="work-order-detail__record" key={record.id}>
                    <header>
                      <strong>Biên bản #{record.id}</strong>
                      <span className={`work-order-detail__report-status work-order-detail__report-status--${record.status}`}>
                        {proposalStatuses[record.status] ?? record.status}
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
          <div className="work-order-detail__task-tools">
            <TaskRetrieveHandoverPanel key={task.id} task={task} />
            <TaskInventoryUsagePanel enabled={task.stage === 'in_progress'} key={task.id} task={task} />
          </div>
        )}
        {role.id !== 'technician' && (
          <section aria-label="Báo cáo hư hỏng" className="work-order-detail__damage-reports">
            <header className="work-order-detail__report-heading">
              <div><h3>Báo cáo hư hỏng</h3><p>Báo cáo liên quan đến Task này.</p></div>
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
              <div>
                <h3>Xác nhận hồ sơ bảo trì</h3>
                <p>Biên bản nghiệm thu cần được phê duyệt trước khi đánh giá Task đạt hoặc không đạt.</p>
              </div>
            </header>
            {recordOptions?.error && (
              <div className="api-feedback api-feedback--error" role="status">
                Không thể tải hồ sơ bảo trì.
                <button className="button button--secondary" onClick={retryLoad} type="button">Thử lại</button>
              </div>
            )}
            {recordOptions && !recordOptions.error && recordOptions.acceptances.length > 0 && (
              <div className="work-order-detail__record-list">
                <h4>Biên bản nghiệm thu</h4>
                {recordOptions.acceptances.map((record) => (
                  <article className="work-order-detail__record" key={record.id}>
                    <header>
                      <strong>Biên bản #{record.id}</strong>
                      <span className={`work-order-detail__report-status work-order-detail__report-status--${record.status}`}>
                        {proposalStatuses[record.status] ?? record.status}
                      </span>
                    </header>
                    <p>{record.content || 'Không có nội dung mô tả.'}</p>
                    <small>
                      Tạo lúc: {formatDate(record.createdAt)}
                      {record.approver_id ? ` · Người xác nhận: nhân viên #${record.approver_id}` : ''}
                    </small>
                    {role.id === 'equipment-user' && record.status === 'pending' && (
                      <footer>
                        <button
                          className="button button--primary"
                          disabled={recordConfirmationSubmitting}
                          onClick={() => handleConfirmOwnAcceptance(record)}
                          type="button"
                        >{confirmingRecordId === Number(record.id) ? 'Đang xác nhận...' : 'Xác nhận'}</button>
                      </footer>
                    )}
                  </article>
                ))}
              </div>
            )}
            {role.id === 'equipment-user' && recordOptions && !recordOptions.error && recordOptions.acceptances.length === 0 && (
              <p className="work-order-detail__notice">Bạn chưa tạo biên bản nghiệm thu cho Task này.</p>
            )}
            {['admin', 'manager'].includes(role.id) && (
            <form className="work-order-detail__confirmation-form" onSubmit={handleConfirmMaintenanceRecord}>
              <label><FieldTitle required>Loại hồ sơ</FieldTitle><select aria-label="Loại hồ sơ" name="recordType" onChange={(event) => setRecordType(event.target.value)} value={recordType}>
                {['admin', 'manager'].includes(role.id) && <option value="disposeProposal">Đề xuất thanh lý</option>}
                <option value="acceptance">Biên bản nghiệm thu</option>
              </select></label>
              <label><FieldTitle required>Hồ sơ</FieldTitle>
                <select
                  aria-label="Hồ sơ cần xác nhận"
                  disabled={!recordOptions || Boolean(recordOptions.error) || recordConfirmationSubmitting}
                  name="recordId"
                  required
                >
                  <option value="">
                    {!recordOptions ? 'Đang tải hồ sơ...' : recordOptions.error ? 'Không tải được hồ sơ' : 'Chọn hồ sơ'}
                  </option>
                  {(recordType === 'acceptance' ? pendingAcceptances : pendingDisposeProposals).map((record) => (
                    <option key={record.id} value={record.id}>
                      {[record.content, formatDate(record.createdAt)].filter(Boolean).join(' — ')
                        || (recordType === 'acceptance' ? 'Biên bản nghiệm thu' : 'Đề xuất thanh lý')}
                    </option>
                  ))}
                </select>
              </label>
              {!recordOptions?.error && recordOptions && !(recordType === 'acceptance' ? pendingAcceptances : pendingDisposeProposals).length && (
                <p className="work-order-detail__notice">Không có hồ sơ đang chờ xác nhận.</p>
              )}
              <div className="api-form__actions">
                <button className="button button--primary" disabled={recordConfirmationSubmitting || !recordOptions || Boolean(recordOptions.error) || !(recordType === 'acceptance' ? pendingAcceptances : pendingDisposeProposals).length} type="submit">
                  {recordConfirmationSubmitting ? 'Đang phê duyệt...' : 'Phê duyệt hồ sơ'}
                </button>
              </div>
            </form>
            )}
          </section>
        )}
        {role.id === 'technician' && isAssigned && (
          <section aria-label="Báo cáo và hỗ trợ sửa chữa" className="work-order-detail__technician" id="maintenance-acceptance">
            <div className="work-order-detail__workspace">
              <div className="work-order-detail__report-area">
                {selectedAction && (availableActions.includes(selectedAction) || editingDamageReport || editingSubmission) && (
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
                    <label className="api-form__wide"><FieldTitle optional>Nội dung</FieldTitle><textarea className="work-order-detail__content-input" defaultValue={editingDamageReport?.content ?? editingSubmission?.content ?? ''} name="content" /></label>
                    {editingDamageReport && (
                      <label><FieldTitle optional>Trạng thái báo cáo</FieldTitle>
                        <select defaultValue={editingDamageReport.status ?? 'pending'} name="status">
                          <option value="pending">Chờ xác nhận</option>
                          <option value="approved">Đã duyệt</option>
                          <option value="rejected">Từ chối</option>
                        </select>
                      </label>
                    )}
                    {editingSubmission && editingSubmission.type !== 'acceptance' && (
                      <label><FieldTitle optional>Trạng thái</FieldTitle>
                        <select defaultValue={editingSubmission.status ?? 'pending'} name="status">
                          <option value="pending">Chờ xác nhận</option>
                          <option value="approved">Đã duyệt</option>
                          <option value="rejected">Từ chối</option>
                        </select>
                      </label>
                    )}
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
                        <strong>Báo cáo hư hỏng</strong>
                        <span className={`work-order-detail__report-status work-order-detail__report-status--${report.status}`}>
                          {proposalStatuses[report.status] ?? report.status}
                        </span>
                      </header>
                      <p>{report.content || 'Không có nội dung mô tả.'}</p>
                      <footer>
                        <small>Tạo lúc: {formatDate(report.createdAt)}</small>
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
                  <label><FieldTitle required>Câu hỏi cho AI</FieldTitle>
                    <textarea
                      aria-label="Câu hỏi cho AI"
                      maxLength="2000"
                      onChange={(event) => setAiQuestion(event.target.value)}
                      placeholder="Nhập câu hỏi về tình trạng hoặc cách sửa chữa..."
                      required
                      value={aiQuestion}
                    />
                  </label>
                  <button aria-label="Gửi câu hỏi" className="button button--primary" disabled={aiSubmitting || aiHistoryLoading || !aiQuestion.trim()} type="submit">
                    <Send size={14} /> Gửi
                  </button>
                </form>
              </section>
            </div>
            {submittedActions.length > 0 && (
              <div className="work-order-detail__submissions">
                <h3>Bản ghi đã gửi trong phiên này</h3>
                {submittedActions.map((submission) => (
                  <article key={`${submission.type}-${submission.id}`}>
                    <strong>{actionLabels[submission.type]}</strong>
                    <span>{proposalStatuses[submission.status] ?? submission.status}</span>
                    <p>{submission.content || 'Không có nội dung mô tả.'}</p>
                    <small>{formatDate(submission.createdAt)}</small>
                    {['disposeProposal', 'acceptance'].includes(submission.type) && (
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
                ))}
              </div>
            )}
          </section>
        )}
      </section>
    </section>
  )
}
