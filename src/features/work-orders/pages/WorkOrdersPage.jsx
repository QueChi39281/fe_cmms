import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Check, Download, ExternalLink, Eye, LayoutGrid, Play, Plus, RefreshCw, RotateCcw, Table, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import ClearableFilter from '../../../components/forms/ClearableFilter.jsx'
import FilterPanel, { FilterPanelToggle } from '../../../components/forms/FilterPanel.jsx'
import useFilterPanel from '../../../components/forms/useFilterPanel.js'
import { TaskHandoverPanel, TaskInventoryUsagePanel } from '../components/WorkOrderTaskActions.jsx'
import { getEmployeeById, getEmployees } from '../../../services/api/employees.js'
import { getEquipment, getEquipmentById } from '../../../services/api/equipment.js'
import { getMaintenanceRequestById, getMaintenanceRequests } from '../../../services/api/requests.js'
import { activateUser, getUsers } from '../../../services/api/users.js'
import {
  attachWorkOrderDevice,
  attachWorkOrderTicket,
  cancelWorkOrder,
  createWorkOrderAssignee,
  createWorkOrder,
  deleteWorkOrder,
  deleteWorkOrderAssignee,
  endWorkOrder,
  evaluateWorkOrder,
  getWorkOrderAssignees,
  getWorkOrderAssigneeById,
  getWorkOrderById,
  getWorkOrderAcceptances,
  getWorkOrders,
  reopenWorkOrder,
  startWorkOrder,
  updateWorkOrder,
} from '../../../services/api/workOrders.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { formatDate as formatDateValue } from '../../../utils/formatters.js'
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

const transitionIcons = {
  start: Play,
  end: Check,
  cancel: X,
  reopen: RotateCcw,
  pass: ThumbsUp,
  fail: ThumbsDown,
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
  return formatDateValue(value)
}

function formatDetailDate(value) {
  return formatDateValue(value)
}

function normalizeFilterText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLocaleLowerCase('vi')
    .trim()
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

function canEditTask(task) {
  return ['todo', 'cancelled'].includes(task?.stage)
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
  const filterPanel = useFilterPanel()
  const location = useLocation()
  const navigate = useNavigate()
  const requestedTicketId = Number(location.state?.prefillTicketId)
  const prefillTicketId = Number.isSafeInteger(requestedTicketId) && requestedTicketId > 0
    ? requestedTicketId
    : null
  const canFilterMine = role.id === 'admin' || role.id === 'manager'
  const initialFilters = {
    search: '',
    tag: '',
    stage: '',
    deviceId: '',
    from: '',
    to: '',
    me: canFilterMine ? 'false' : '',
  }
  const [tasks, setTasks] = useState([])
  const [viewMode, setViewMode] = useState('board')
  const [taskDeviceCodes, setTaskDeviceCodes] = useState({})
  const [taskDeviceErrors, setTaskDeviceErrors] = useState({})
  const deviceLookups = useRef(new Set())
  const [taskTicketLabels, setTaskTicketLabels] = useState({})
  const [taskTicketErrors, setTaskTicketErrors] = useState({})
  const ticketLookups = useRef(new Set())
  const [assignedTaskIds, setAssignedTaskIds] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [showForm, setShowForm] = useState(prefillTicketId !== null)
  const [technicians, setTechnicians] = useState([])
  const [techniciansLoading, setTechniciansLoading] = useState(prefillTicketId !== null)
  const [techniciansError, setTechniciansError] = useState(null)
  const [devices, setDevices] = useState([])
  const [deviceFilterOptions, setDeviceFilterOptions] = useState([])
  const [appliedDeviceFilterOptions, setAppliedDeviceFilterOptions] = useState([])
  const [deviceFilterOptionsLoading, setDeviceFilterOptionsLoading] = useState(false)
  const [deviceFilterOptionsError, setDeviceFilterOptionsError] = useState(null)
  const [deviceFilterOptionsReload, setDeviceFilterOptionsReload] = useState(0)
  const [tickets, setTickets] = useState([])
  const [attachmentsLoading, setAttachmentsLoading] = useState(prefillTicketId !== null)
  const [attachmentsError, setAttachmentsError] = useState(null)
  const [attachmentType, setAttachmentType] = useState(prefillTicketId !== null ? 'ticket' : '')
  const [attachmentId, setAttachmentId] = useState(prefillTicketId !== null ? String(prefillTicketId) : '')
  const [editingTask, setEditingTask] = useState(null)
  const [detailTaskId, setDetailTaskId] = useState(null)
  const [detailTask, setDetailTask] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(null)
  const [detailReloadKey, setDetailReloadKey] = useState(0)
  const [detailCreatorName, setDetailCreatorName] = useState(null)
  const [detailCreatorError, setDetailCreatorError] = useState(null)
  const [detailDeviceCode, setDetailDeviceCode] = useState(null)
  const [detailDeviceError, setDetailDeviceError] = useState(null)
  const [taskAssignees, setTaskAssignees] = useState([])
  const [taskAssigneesLoading, setTaskAssigneesLoading] = useState(false)
  const [taskAssigneesError, setTaskAssigneesError] = useState(null)
  const [assigneeSubmittingId, setAssigneeSubmittingId] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [pendingTaskId, setPendingTaskId] = useState(null)
  const [pendingTransition, setPendingTransition] = useState(null)
  const [acceptanceGate, setAcceptanceGate] = useState(null)
  const [draggedTaskId, setDraggedTaskId] = useState(null)
  const [dragOverStage, setDragOverStage] = useState(null)
  const employeeId = useMemo(() => getEmployeeIdFromToken(), [])
  const canCreate = role.id === 'admin' || role.id === 'manager'
  const taskCodeSearch = appliedFilters.search.match(/^TASK-(\d+)$/i)?.[1] ?? ''
  const query = useMemo(() => {
    const result = Object.fromEntries(
      Object.entries(appliedFilters).filter(([key, value]) => (
        value
        && !['tag', 'stage', 'deviceId'].includes(key)
        && !(key === 'search' && taskCodeSearch)
      )),
    )
    const tagMatch = Object.entries(tagLabels).find(([tag, label]) => (
      [tag, label].some((value) => normalizeFilterText(value) === normalizeFilterText(appliedFilters.tag))
    ))
    const stageMatch = stages.find((stage) => (
      [stage.id, stage.label].some((value) => normalizeFilterText(value) === normalizeFilterText(appliedFilters.stage))
    ))
    const deviceFilter = normalizeFilterText(appliedFilters.deviceId)
    const deviceMatch = appliedDeviceFilterOptions.find((device) => (
      normalizeFilterText(device.code) === deviceFilter || String(device.id) === appliedFilters.deviceId.trim()
    ))
    if (tagMatch) result.tag = tagMatch[0]
    if (stageMatch) result.stage = stageMatch.id
    if (deviceMatch) result.deviceId = String(deviceMatch.id)
    return result
  }, [appliedDeviceFilterOptions, appliedFilters, taskCodeSearch])
  const filteredTasks = useMemo(() => {
    const tagFilter = normalizeFilterText(appliedFilters.tag)
    const stageFilter = normalizeFilterText(appliedFilters.stage)
    const deviceFilter = normalizeFilterText(appliedFilters.deviceId)

    return tasks.filter((task) => {
      if (taskCodeSearch && Number(task.id) !== Number(taskCodeSearch)) return false
      if (tagFilter && !normalizeFilterText(`${tagLabels[task.tag] ?? ''} ${task.tag ?? ''}`).includes(tagFilter)) {
        return false
      }
      if (stageFilter && !normalizeFilterText(`${stages.find((stage) => stage.id === task.stage)?.label ?? ''} ${task.stage ?? ''}`).includes(stageFilter)) {
        return false
      }
      if (deviceFilter) {
        const deviceId = Number(task.deviceId)
        const device = appliedDeviceFilterOptions.find((item) => Number(item.id) === deviceId)
        const deviceText = task.deviceId
          ? `${taskDeviceCodes[deviceId] ?? device?.code ?? ''} ${device?.model ?? ''} ${deviceId}`
          : 'chua lien ket'
        if (!normalizeFilterText(deviceText).includes(deviceFilter)) return false
      }
      return true
    })
  }, [appliedDeviceFilterOptions, appliedFilters, taskCodeSearch, taskDeviceCodes, tasks])

  useEffect(() => {
    if (prefillTicketId === null) return
    navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, navigate, prefillTicketId])

  useEffect(() => {
    let active = true
    const search = filters.deviceId.trim()
    if (!search) {
      return () => { active = false }
    }

    const timeoutId = window.setTimeout(() => {
      setDeviceFilterOptionsLoading(true)
      setDeviceFilterOptionsError(null)
      fetchAllPages(getEquipment, { search }, 'thiết bị')
        .then((loadedDevices) => {
          if (active) {
            setDeviceFilterOptions(loadedDevices.sort((left, right) => left.code.localeCompare(
            right.code,
            'vi',
            { numeric: true, sensitivity: 'base' },
            )))
            setDeviceFilterOptionsError(null)
          }
        })
        .catch((error) => {
          if (!active) return
          setDeviceFilterOptionsError(error)
          notifyRequestError(error)
        })
        .finally(() => active && setDeviceFilterOptionsLoading(false))
    }, 300)
    return () => {
      active = false
      window.clearTimeout(timeoutId)
    }
  }, [deviceFilterOptionsReload, filters.deviceId])

  useEffect(() => {
    if (!showForm || !canCreate) return undefined
    let active = true
    Promise.all([
      fetchAllPages(getEmployees, {}, 'nhân viên'),
      fetchAllPages(getUsers, { roleCode: 'TECHNICIAN' }, 'tài khoản kỹ thuật viên'),
    ])
      .then(async ([employees, technicianUsers]) => {
        if (!active) return
        const technicianEmployees = employees
          .filter((employee) => employee.user?.roleCode === 'TECHNICIAN')
        const usersById = new Map(technicianUsers.map((user) => [Number(user.id), user]))
        if (technicianEmployees.some((employee) => !usersById.has(Number(employee.user.id)))) {
          throw new Error('Không xác định được trạng thái tài khoản của một số nhân viên kỹ thuật.')
        }
        const inactiveUsers = technicianEmployees
          .map((employee) => usersById.get(Number(employee.user.id)))
          .filter((user) => !user.isActive)
        await Promise.all(inactiveUsers.map((user) => activateUser(user.id)))
        const availableTechnicians = technicianEmployees
          .sort((left, right) => (left.user.fullName || left.user.username)
            .localeCompare(right.user.fullName || right.user.username, 'vi', { sensitivity: 'base' }))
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
    if (!showForm || !canCreate) return undefined
    let active = true
    Promise.all([
      fetchAllPages(getEquipment, {}, 'thiết bị'),
      fetchAllPages(getMaintenanceRequests, { isConfirmed: 'true', isResolved: 'false', me: 'false' }, 'yêu cầu sửa chữa'),
      fetchAllPages(getWorkOrders, { me: 'false' }, 'Task'),
    ])
      .then(([loadedDevices, loadedTickets, loadedTasks]) => {
        if (!active) return
        setDevices(loadedDevices)
        const alreadyAttachedTicketIds = new Set(loadedTasks
          .filter((task) => ['todo', 'cancelled'].includes(task.stage) && task.ticketId)
          .map((task) => Number(task.ticketId)))
        const activeTaskDeviceIds = new Set(loadedTasks
          .filter((task) => ['todo', 'in_progress', 'done'].includes(task.stage) && task.deviceId)
          .map((task) => Number(task.deviceId)))
        setTickets(loadedTickets.filter((ticket) => (
          ticket.isConfirmed
          && !ticket.isResolved
          && !alreadyAttachedTicketIds.has(Number(ticket.id))
          && !activeTaskDeviceIds.has(Number(ticket.deviceId))
        )))
      })
      .catch((error) => {
        if (!active) return
        setAttachmentsError(error)
        notifyRequestError(error)
      })
      .finally(() => active && setAttachmentsLoading(false))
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

  useEffect(() => {
    let active = true
    const deviceIds = [...new Set(tasks
      .map((task) => Number(task.deviceId))
      .filter((id) => Number.isInteger(id) && id > 0))]
      .filter((id) => !deviceLookups.current.has(id))
    if (!deviceIds.length) return undefined

    deviceIds.forEach((id) => deviceLookups.current.add(id))
    Promise.allSettled(deviceIds.map((id) => getEquipmentById(id)))
      .then((results) => {
        if (!active) return
        const codes = {}
        const errors = {}
        results.forEach((result, index) => {
          if (result.status === 'fulfilled' && result.value?.code) {
            codes[deviceIds[index]] = result.value.code
          } else {
            errors[deviceIds[index]] = result.status === 'rejected'
              ? result.reason
              : new Error('Dữ liệu thiết bị không có mã thiết bị.')
          }
        })
        setTaskDeviceCodes((current) => ({ ...current, ...codes }))
        setTaskDeviceErrors((current) => {
          const next = { ...current }
          Object.keys(codes).forEach((id) => delete next[id])
          Object.assign(next, errors)
          return next
        })
        const firstError = Object.values(errors)[0]
        if (firstError) notifyRequestError(firstError)
      })
    return () => { active = false }
  }, [tasks])

  useEffect(() => {
    let active = true
    const ticketIds = [...new Set(tasks
      .map((task) => Number(task.ticketId))
      .filter((id) => Number.isSafeInteger(id) && id > 0))]
      .filter((id) => !ticketLookups.current.has(id))
    if (!ticketIds.length) return undefined

    ticketIds.forEach((id) => ticketLookups.current.add(id))
    Promise.allSettled(ticketIds.map((id) => getMaintenanceRequestById(id)))
      .then((results) => {
        if (!active) return
        const labels = {}
        const errors = {}
        results.forEach((result, index) => {
          if (result.status !== 'fulfilled') {
            errors[ticketIds[index]] = true
            return
          }
          const ticket = result.value
          labels[ticketIds[index]] = ticket.description || 'Yêu cầu sửa chữa'
        })
        setTaskTicketLabels((current) => ({ ...current, ...labels }))
        setTaskTicketErrors((current) => ({ ...current, ...errors }))
      })
    return () => { active = false }
  }, [tasks])

  useEffect(() => {
    if (detailTaskId === null) return undefined
    let active = true
    getWorkOrderById(detailTaskId)
      .then((task) => active && setDetailTask(task))
      .catch((error) => {
        if (!active) return
        setDetailError(error)
        notifyRequestError(error)
      })
      .finally(() => active && setDetailLoading(false))
    return () => { active = false }
  }, [detailTaskId, detailReloadKey])

  const detailCreatorId = detailTask?.creatorId
  const detailDeviceId = detailTask?.deviceId

  useEffect(() => {
    if (!detailTask) return undefined
    let active = true
    Promise.allSettled([
      detailCreatorId ? getEmployeeById(detailCreatorId) : Promise.resolve(null),
      detailDeviceId ? getEquipmentById(detailDeviceId) : Promise.resolve(null),
    ]).then(([creatorResult, deviceResult]) => {
      if (!active) return
      if (creatorResult.status === 'fulfilled') {
        setDetailCreatorName(creatorResult.value?.user?.fullName || creatorResult.value?.user?.username || null)
      } else {
        setDetailCreatorError(creatorResult.reason)
        notifyRequestError(creatorResult.reason)
      }
      if (deviceResult.status === 'fulfilled') {
        const code = deviceResult.value?.code || null
        setDetailDeviceCode(code)
        if (code && detailDeviceId) {
          setTaskDeviceCodes((current) => ({ ...current, [detailDeviceId]: code }))
          setTaskDeviceErrors((current) => {
            const next = { ...current }
            delete next[detailDeviceId]
            return next
          })
        }
      } else {
        setDetailDeviceError(deviceResult.reason)
        notifyRequestError(deviceResult.reason)
      }
    })
    return () => { active = false }
  }, [detailCreatorId, detailDeviceId, detailTask])

  useEffect(() => {
    if (!canCreate || !detailTask) return undefined
    let active = true
    fetchAllPages(getWorkOrderAssignees, {
      taskId: String(detailTask.id),
      me: 'false',
    }, 'phân công')
      .then(async (assignments) => {
        const details = await Promise.allSettled(assignments.map((assignee) => getWorkOrderAssigneeById(assignee.id)))
        return Promise.all(assignments.map(async (assignee, index) => {
          if (details[index].status !== 'fulfilled') {
            return { ...assignee, details: null, detailError: details[index].reason }
          }
          const assignmentDetails = details[index].value
          try {
            const employee = await getEmployeeById(assignmentDetails.assigneeId)
            return { ...assignee, details: { ...assignmentDetails, employee }, detailError: null }
          } catch (error) {
            return { ...assignee, details: assignmentDetails, detailError: error }
          }
        }))
      })
      .then((assignments) => {
        if (active) setTaskAssignees(assignments)
      })
      .catch((error) => {
        if (!active) return
        setTaskAssigneesError(error)
        notifyRequestError(error)
      })
      .finally(() => active && setTaskAssigneesLoading(false))
    return () => { active = false }
  }, [canCreate, detailTask, reloadKey])

  function openTaskDetails(taskId) {
    setDetailTask(null)
    setDetailError(null)
    setDetailCreatorName(null)
    setDetailCreatorError(null)
    setDetailDeviceCode(null)
    setDetailDeviceError(null)
    setTaskAssignees([])
    setTaskAssigneesError(null)
    setTaskAssigneesLoading(canCreate)
    setDetailLoading(true)
    setDetailTaskId(Number(taskId))
  }

  function closeTaskDetails() {
    if (submitting && editingTask?.id === detailTaskId) return
    if (editingTask?.id === detailTaskId) setEditingTask(null)
    setDetailTaskId(null)
    setDetailTask(null)
    setDetailError(null)
    setDetailCreatorName(null)
    setDetailCreatorError(null)
    setDetailDeviceCode(null)
    setDetailDeviceError(null)
    setTaskAssignees([])
    setTaskAssigneesError(null)
  }

  function reload() {
    setLoadError(null)
    setTasks([])
    setAssignedTaskIds(new Set())
    ticketLookups.current.clear()
    setTaskTicketLabels({})
    setTaskTicketErrors({})
    setLoading(true)
    if (detailTaskId !== null) {
      setTaskAssigneesLoading(canCreate)
    }
    setReloadKey((key) => key + 1)
  }

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const scheduledStartAt = formData.get('scheduledStartAt')
    const scheduledEndAt = formData.get('scheduledEndAt')
    const assigneeId = Number(formData.get('assigneeId')) || null
    const attachmentTypeValue = String(formData.get('attachmentType') ?? '')
    const attachmentId = Number(formData.get('attachmentId')) || null
    if (Boolean(attachmentTypeValue) !== Boolean(attachmentId)) {
      notifyToast('error', 'Hãy chọn loại liên kết và mục cần liên kết.')
      return
    }
    if (scheduledStartAt && scheduledEndAt && new Date(scheduledStartAt) >= new Date(scheduledEndAt)) {
      notifyToast('error', 'Lịch kết thúc phải sau lịch bắt đầu.')
      return
    }
    setSubmitting(true)
    try {
      const createdTask = await createWorkOrder({
        title: String(formData.get('title')).trim(),
        content: String(formData.get('content')).trim(),
        tag: formData.get('tag'),
        ...(scheduledStartAt ? { scheduledStartAt: new Date(scheduledStartAt).toISOString() } : {}),
        ...(scheduledEndAt ? { scheduledEndAt: new Date(scheduledEndAt).toISOString() } : {}),
      })
      if ((assigneeId || attachmentId) && !createdTask?.id) {
        setShowForm(false)
        notifyToast('error', 'Công việc đã được tạo nhưng thiếu thông tin cần thiết để phân công hoặc liên kết.')
        reload()
        return
      }

      const postCreateErrors = []
      if (attachmentId && attachmentTypeValue) {
        try {
          if (attachmentTypeValue === 'device') await attachWorkOrderDevice(createdTask.id, attachmentId)
          else await attachWorkOrderTicket(createdTask.id, attachmentId)
        } catch (error) {
          postCreateErrors.push(`Liên kết thất bại: ${error.message}`)
        }
      }
      if (assigneeId) {
        try {
          await createWorkOrderAssignee({
            taskId: Number(createdTask.id),
            assigneeId,
          })
        } catch (error) {
          postCreateErrors.push(`Phân công thất bại: ${error.message}`)
        }
      }
      form.reset()
      setShowForm(false)
      const selectedTechnician = technicians.find((technician) => Number(technician.id) === assigneeId)
      const taskTitle = createdTask.title || String(formData.get('title')).trim() || 'công việc'
      const attachment = attachmentTypeValue === 'device'
        ? devices.find((device) => Number(device.id) === attachmentId)
        : tickets.find((ticket) => Number(ticket.id) === attachmentId)
      const attachmentLabel = attachmentTypeValue === 'device'
        ? [attachment?.code, attachment?.model].filter(Boolean).join(' — ')
        : [taskDeviceCodes[Number(attachment?.deviceId)], attachment?.description].filter(Boolean).join(' — ')
      if (postCreateErrors.length) {
        notifyToast('error', `Đã tạo công việc "${taskTitle}". ${postCreateErrors.join(' ')}`)
      } else {
        const assignedMessage = assigneeId
          ? ` và phân công cho ${selectedTechnician?.user.fullName || selectedTechnician?.user.username}`
          : ''
        const attachmentMessage = attachmentId
          ? `, đã liên kết ${attachmentLabel || (attachmentTypeValue === 'device' ? 'thiết bị' : 'yêu cầu sửa chữa')}`
          : ''
        notifyToast('success', `Đã tạo công việc "${taskTitle}"${assignedMessage}${attachmentMessage}.`)
      }
      reload()
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleUpdate(event) {
    event.preventDefault()
    const currentTask = detailTask?.id === editingTask?.id ? detailTask : editingTask
    if (!editingTask || !canEditTask(currentTask) || !canCreate || !isTaskCreator(currentTask, employeeId)) {
      notifyToast('error', 'Chỉ có thể chỉnh sửa Task ở trạng thái Cần làm hoặc Đã hủy.')
      setEditingTask(null)
      return
    }
    const formData = new FormData(event.currentTarget)
    const scheduledStartAt = formData.get('scheduledStartAt')
    const scheduledEndAt = formData.get('scheduledEndAt')
    const effectiveStartAt = scheduledStartAt || editingTask.scheduledStartAt
    const effectiveEndAt = scheduledEndAt || editingTask.scheduledEndAt
    if (
      effectiveStartAt
      && effectiveEndAt
      && new Date(effectiveEndAt).getTime() <= new Date(effectiveStartAt).getTime()
    ) {
      notifyToast('error', 'Lịch kết thúc phải sau lịch bắt đầu.')
      return
    }

    setSubmitting(true)
    try {
      const updatedTask = await updateWorkOrder(editingTask.id, {
        title: String(formData.get('title')).trim(),
        content: String(formData.get('content')).trim(),
        tag: formData.get('tag'),
        ...(scheduledStartAt ? { scheduledStartAt: new Date(scheduledStartAt).toISOString() } : {}),
        ...(scheduledEndAt ? { scheduledEndAt: new Date(scheduledEndAt).toISOString() } : {}),
      })
      if (detailTaskId === Number(editingTask.id)) setDetailTask(updatedTask)
      setEditingTask(null)
      notifyToast('success', `Đã cập nhật công việc "${updatedTask.title || editingTask.title || 'công việc'}".`)
      reload()
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleExport() {
    if (!filteredTasks.length || exporting) return
    setExporting(true)
    try {
      async function loadLookupMap(ids, fetchById, resourceName) {
        const results = await Promise.allSettled(ids.map(fetchById))
        const failure = results.find((result) => result.status === 'rejected')
        if (failure) {
          throw new Error(`Không thể tải đầy đủ thông tin ${resourceName} để xuất Excel: ${failure.reason?.message ?? 'Lỗi không xác định.'}`)
        }
        return new Map(ids.map((id, index) => [id, results[index].value]))
      }

      const uniqueIds = (field) => [...new Set(filteredTasks
        .map((task) => Number(task[field]))
        .filter((id) => Number.isSafeInteger(id) && id > 0))]
      const [creators, devicesById, ticketsById] = await Promise.all([
        loadLookupMap(uniqueIds('creatorId'), getEmployeeById, 'người tạo'),
        loadLookupMap(uniqueIds('deviceId'), getEquipmentById, 'thiết bị'),
        loadLookupMap(uniqueIds('ticketId'), getMaintenanceRequestById, 'yêu cầu sửa chữa'),
      ])
      const exportRows = filteredTasks.map((task) => {
        const creator = creators.get(Number(task.creatorId))
        const device = devicesById.get(Number(task.deviceId))
        const ticket = ticketsById.get(Number(task.ticketId))
        return {
          code: `TASK-${task.id}`,
          title: task.title ?? '',
          creator: creator?.user?.fullName || creator?.user?.username || 'Không có tên người tạo',
          creatorCode: creator?.user?.username ?? '',
          tag: tagLabels[task.tag] ?? task.tag ?? '',
          stage: stages.find((stage) => stage.id === task.stage)?.label ?? task.stage ?? '',
          device: task.deviceId ? device?.code || 'Không có mã thiết bị' : 'Chưa liên kết',
          deviceId: task.deviceId ?? '',
          ticket: task.ticketId ? ticket?.description || 'Yêu cầu sửa chữa' : 'Chưa liên kết',
          ticketId: task.ticketId ?? '',
          scheduledStartAt: task.scheduledStartAt,
          scheduledEndAt: task.scheduledEndAt,
          actualStartAt: task.actualStartAt,
          actualEndAt: task.actualEndAt,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
          content: task.content ?? '',
        }
      })
      const { downloadWorkOrdersExport } = await import('../utils/workOrderExcel.js')
      await downloadWorkOrdersExport(exportRows)
      notifyToast('success', `Đã xuất ${exportRows.length} Task ra Excel.`)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setExporting(false)
    }
  }

  async function handleDeleteTask(task) {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa công việc "${task.title || 'không có tiêu đề'}" không?`)) return
    setPendingTaskId(Number(task.id))
    try {
      await deleteWorkOrder(task.id)
      notifyToast('success', `Đã xóa công việc "${task.title || 'công việc'}".`)
      closeTaskDetails()
      reload()
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setPendingTaskId(null)
    }
  }

  async function handleDeleteAssignee(assignee) {
    if (!window.confirm('Bạn có chắc chắn muốn gỡ kỹ thuật viên khỏi công việc này không?')) return
    setAssigneeSubmittingId(assignee.id)
    try {
      await deleteWorkOrderAssignee(assignee.id)
      setTaskAssignees((current) => current.filter((item) => Number(item.id) !== Number(assignee.id)))
      notifyToast('success', 'Đã gỡ phân công.')
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setAssigneeSubmittingId(null)
    }
  }

  async function handleTransition(task, transition) {
    if (pendingTaskId !== null) return
    setPendingTaskId(Number(task.id))
    try {
      if (transition.action === 'pass' || transition.action === 'fail') {
        const acceptancePages = await Promise.all(['pending', 'pass', 'fail'].map((status) => (
          fetchAllPages(
            getWorkOrderAcceptances,
            { taskId: String(task.id), status, me: 'false' },
            'biên bản nghiệm thu',
          )
        )))
        const acceptances = acceptancePages.flat()
        const hasConfirmedAcceptance = acceptances.some((acceptance) => (
          ['pass', 'fail'].includes(acceptance.status)
          && Number(acceptance.approver_id) > 0
        ))
        if (!hasConfirmedAcceptance) {
          setAcceptanceGate({
            task,
            message: acceptances.length
              ? 'Task có biên bản nghiệm thu chưa được xác nhận, cần xác nhận để thực hiện bước tiếp theo'
              : 'Task chưa có biên bản nghiệm thu, cần tạo biên bản nghiệm thu để thực hiện bước tiếp theo',
          })
          return
        }
      }

      if (transition.action === 'start') await startWorkOrder(task.id)
      else if (transition.action === 'end') await endWorkOrder(task.id)
      else if (transition.action === 'cancel') await cancelWorkOrder(task.id)
      else if (transition.action === 'reopen') await reopenWorkOrder(task.id)
      else await evaluateWorkOrder(task.id, transition.stage)
      notifyToast('success', `Đã cập nhật trạng thái công việc "${task.title || 'công việc'}".`)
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
    setAppliedDeviceFilterOptions(deviceFilterOptions)
    setAppliedFilters({ ...filters })
  }

  function updateDeviceFilter(value) {
    setFilters((current) => ({ ...current, deviceId: value }))
    setDeviceFilterOptions([])
    setDeviceFilterOptionsError(null)
    setDeviceFilterOptionsLoading(false)
  }

  function clearFilters() {
    const empty = initialFilters
    setFilters(empty)
    updateDeviceFilter('')
    setAppliedDeviceFilterOptions([])
    setLoadError(null)
    setTasks([])
    setAssignedTaskIds(new Set())
    setLoading(true)
    setAppliedFilters(empty)
  }

  function handleDrop(event, stage) {
    event.preventDefault()
    if (pendingTaskId !== null || pendingTransition) return
    const id = Number(event.dataTransfer.getData('text/plain') || draggedTaskId)
    const task = tasks.find((item) => Number(item.id) === id)
    const transition = task && getTransitions(task, role.id, employeeId, assignedTaskIds)
      .find((item) => item.stage === stage)
    setDraggedTaskId(null)
    setDragOverStage(null)
    if (task && transition) setPendingTransition({ task, transition })
  }

  const tableColumns = [
    {
      key: 'taskCode',
      label: 'Mã công việc',
      sortable: true,
      sticky: true,
      sortValue: (task) => Number(task.id),
      render: (task) => `TASK-${task.id}`,
    },
    {
      key: 'title',
      label: 'Tiêu đề',
      sortable: true,
      render: (task) => (
        <button className="task-table__title" onClick={() => openTaskDetails(task.id)} type="button">
          {task.title}
        </button>
      ),
    },
    {
      key: 'stage',
      label: 'Trạng thái',
      sortable: true,
      sortValue: (task) => {
        const stageIndex = stages.findIndex((stage) => stage.id === task.stage)
        return stageIndex < 0 ? stages.length : stageIndex
      },
      render: (task) => (
        <span className={`status-label task-table__stage task-table__stage--${task.stage}`}>
          {stages.find((stage) => stage.id === task.stage)?.label ?? task.stage}
        </span>
      ),
    },
    {
      key: 'tag',
      label: 'Loại công việc',
      sortable: true,
      render: (task) => tagLabels[task.tag] ?? task.tag ?? '—',
    },
    {
      key: 'deviceId',
      label: 'Thiết bị',
      sortable: true,
      sortValue: (task) => taskDeviceCodes[Number(task.deviceId)] ?? '',
      render: (task) => {
        const deviceId = Number(task.deviceId)
        return task.deviceId
          ? taskDeviceCodes[deviceId] ?? (taskDeviceErrors[deviceId] ? 'Không tải được mã thiết bị' : 'Đang tải...')
          : 'Chưa liên kết'
      },
    },
    {
      key: 'ticketId',
      label: 'Yêu cầu sửa chữa',
      sortable: true,
      sortValue: (task) => taskTicketLabels[Number(task.ticketId)] ?? '',
      render: (task) => task.ticketId
        ? taskTicketErrors[Number(task.ticketId)]
          ? 'Không tải được thông tin yêu cầu'
          : taskTicketLabels[Number(task.ticketId)] || 'Đang tải thông tin yêu cầu...'
        : '—',
    },
    {
      key: 'scheduledStartAt',
      label: 'Lịch bắt đầu',
      sortable: true,
      sortValue: (task) => task.scheduledStartAt ? new Date(task.scheduledStartAt).getTime() : null,
      render: (task) => formatDate(task.scheduledStartAt),
    },
    {
      key: 'scheduledEndAt',
      label: 'Lịch kết thúc',
      sortable: true,
      sortValue: (task) => task.scheduledEndAt ? new Date(task.scheduledEndAt).getTime() : null,
      render: (task) => formatDate(task.scheduledEndAt),
    },
  ]

  const isEditingDetailTask = Boolean(
    detailTask
    && editingTask?.id === detailTask.id
    && canCreate
    && isTaskCreator(detailTask, employeeId)
    && canEditTask(detailTask),
  )

  return (
    <section className="resource-page work-orders-page">
      <div className="page-heading">
        <div>
          <h1>Task</h1>
          <p className="page-description">Theo dõi Task theo trạng thái.{viewMode === 'board' ? ' Kéo thẻ sang cột sáng để chuyển trạng thái hợp lệ.' : ''}</p>
        </div>
        <div className="task-heading-actions">
          <FilterPanelToggle panel={filterPanel} />
          <div aria-label="Kiểu hiển thị Task" className="task-view-toggle" role="group">
            <button
              aria-pressed={viewMode === 'board'}
              className={`button ${viewMode === 'board' ? 'button--primary' : 'button--secondary'}`}
              onClick={() => setViewMode('board')}
              type="button"
            ><LayoutGrid size={14} /> Board</button>
            <button
              aria-pressed={viewMode === 'table'}
              className={`button ${viewMode === 'table' ? 'button--primary' : 'button--secondary'}`}
              onClick={() => setViewMode('table')}
              type="button"
            ><Table size={14} /> Bảng</button>
          </div>
          <button className="button button--secondary" disabled={loading || exporting || !filteredTasks.length} onClick={handleExport} type="button">
            <Download size={15} />{exporting ? 'Đang xuất...' : 'Xuất Excel'}
          </button>
          {canCreate && (
            <button className="button button--primary" onClick={() => {
              const nextVisible = !showForm
              if (nextVisible) {
                setTechniciansLoading(true)
                setTechniciansError(null)
                setAttachmentsLoading(true)
                setAttachmentsError(null)
                setAttachmentType('')
                setAttachmentId('')
              }
              setShowForm(nextVisible)
            }} type="button">
            <Plus size={16} /> Tạo Task
          </button>
          )}
        </div>
      </div>

      {showForm && canCreate && (
        <form className="api-form task-create-form" onSubmit={handleCreate}>
          <h2>Tạo Task</h2>
          <label><span className="form-label-title">Tiêu đề<span aria-hidden="true" className="task-required-mark">*</span></span><input maxLength="160" name="title" required /></label>
          <label><span className="form-label-title">Loại công việc<span aria-hidden="true" className="task-required-mark">*</span></span>
            <select defaultValue="maintenance" name="tag" required>
              <option value="maintenance">Bảo trì</option>
              <option value="repair">Sửa chữa</option>
              <option value="handover_device">Bàn giao thiết bị</option>
              <option value="other">Khác</option>
            </select>
          </label>
          <label><span className="form-label-title">Lịch bắt đầu<span className="form-field-optional"></span></span><input name="scheduledStartAt" type="datetime-local" /></label>
          <label><span className="form-label-title">Lịch kết thúc<span className="form-field-optional"></span></span><input name="scheduledEndAt" type="datetime-local" /></label>
          <label><span className="form-label-title">Liên kết với<span className="form-field-optional"></span></span>
            <select name="attachmentType" onChange={(event) => {
              setAttachmentType(event.target.value)
              setAttachmentId('')
            }} value={attachmentType}>
              <option value="">Không liên kết</option>
              <option value="device">Thiết bị</option>
              <option value="ticket">Yêu cầu sửa chữa</option>
            </select>
          </label>
          {attachmentType && (
            <label><span className="form-label-title">{attachmentType === 'device' ? 'Thiết bị' : 'Yêu cầu sửa chữa'}<span aria-hidden="true" className="task-required-mark">*</span></span>
              <select disabled={attachmentsLoading || Boolean(attachmentsError)} name="attachmentId" onChange={(event) => setAttachmentId(event.target.value)} required value={attachmentId}>
                <option value="">
                  {attachmentsLoading
                    ? 'Đang tải danh sách...'
                    : attachmentsError
                      ? 'Không tải được danh sách'
                      : attachmentType === 'device'
                        ? devices.length ? 'Chọn thiết bị' : 'Chưa có thiết bị'
                        : tickets.length ? 'Chọn yêu cầu chưa xử lý' : 'Không có yêu cầu phù hợp'}
                </option>
                {(attachmentType === 'device' ? devices : tickets).map((item) => (
                  <option key={item.id} value={item.id}>
                    {attachmentType === 'device'
                      ? `${item.code}${item.model ? ` - ${item.model}` : ''}`
                      : [taskDeviceCodes[Number(item.deviceId)], item.description].filter(Boolean).join(' — ') || 'Yêu cầu sửa chữa'}
                  </option>
                ))}
              </select>
            </label>
          )}
          {attachmentsError && <p className="page-description task-schedule-note">Không tải được danh sách thiết bị/yêu cầu; bạn vẫn có thể tạo Task mà không liên kết.</p>}
          <label><span className="form-label-title">Phân công kỹ thuật viên<span className="form-field-optional"></span></span>
            <select disabled={techniciansLoading || Boolean(techniciansError)} defaultValue="" name="assigneeId">
              <option value="">
                {techniciansLoading ? 'Đang tải kỹ thuật viên...' : techniciansError ? 'Không tải được danh sách' : 'Chưa phân công'}
              </option>
              {technicians.map((technician) => (
                <option key={technician.id} value={technician.id}>
                  {technician.user.fullName || technician.user.username} ({technician.user.username})
                </option>
              ))}
            </select>
          </label>
          {!techniciansLoading && !techniciansError && technicians.length === 0 && (
            <p className="page-description task-schedule-note">Chưa có nhân viên kỹ thuật đang làm việc để phân công.</p>
          )}
          {techniciansError && <p className="page-description task-schedule-note" role="alert">{techniciansError.message}</p>}
          <label className="api-form__wide"><span className="form-label-title">Nội dung<span aria-hidden="true" className="task-required-mark">*</span></span><textarea name="content" required /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo Task'}</button>
            <button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      {editingTask && detailTaskId === null && canCreate && isTaskCreator(editingTask, employeeId) && canEditTask(editingTask) && (
        <form className="api-form task-create-form" onSubmit={handleUpdate}>
          <h2>Chỉnh sửa công việc</h2>
          <label><span className="form-label-title">Tiêu đề<span className="form-field-optional"></span></span><input defaultValue={editingTask.title} maxLength="160" name="title" /></label>
          <label><span className="form-label-title">Loại công việc<span className="form-field-optional"></span></span>
            <select defaultValue={editingTask.tag} name="tag">
              <option value="maintenance">Bảo trì</option>
              <option value="repair">Sửa chữa</option>
              <option value="handover_device">Bàn giao thiết bị</option>
              <option value="other">Khác</option>
            </select>
          </label>
          <label><span className="form-label-title">Lịch bắt đầu<span className="form-field-optional"></span></span><input defaultValue={formatDateTimeInput(editingTask.scheduledStartAt)} name="scheduledStartAt" type="datetime-local" /></label>
          <label><span className="form-label-title">Lịch kết thúc<span className="form-field-optional"></span></span><input defaultValue={formatDateTimeInput(editingTask.scheduledEndAt)} name="scheduledEndAt" type="datetime-local" /></label>
          <label className="api-form__wide"><span className="form-label-title">Nội dung<span className="form-field-optional"></span></span><textarea defaultValue={editingTask.content} name="content" /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
            <button className="button button--secondary" onClick={() => setEditingTask(null)} type="button">Hủy</button>
          </div>
        </form>
      )}

      {detailTaskId !== null && (
        <div className="task-detail-backdrop" onClick={(event) => { if (event.target === event.currentTarget) closeTaskDetails() }} role="presentation">
          <section aria-labelledby="task-detail-title" aria-modal="true" className="task-detail-modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <header className="task-detail-modal__header">
              <h2 id="task-detail-title">Chi tiết công việc</h2>
              <div className="task-detail-modal__header-actions">
                <Link
                  aria-label="Mở trang chi tiết Task"
                  className="task-detail-modal__close"
                  title="Mở trang chi tiết Task"
                  to={`/${role.id}/work-orders/${detailTaskId}`}
                ><ExternalLink size={17} /></Link>
                <button aria-label="Đóng cửa sổ" className="task-detail-modal__close" disabled={submitting} onClick={closeTaskDetails} type="button"><X size={18} /></button>
              </div>
            </header>
            {detailLoading && <p className="task-board-state">Đang tải thông tin Task...</p>}
            {detailError && (
              <div className="api-feedback api-feedback--error task-load-error" role="status">
                <span>Không thể tải thông tin Task.</span>
                <button className="button button--secondary" onClick={() => {
                  setDetailError(null)
                  setDetailTask(null)
                  setDetailLoading(true)
                  setDetailReloadKey((key) => key + 1)
                }} type="button"><RefreshCw size={14} /> Thử lại</button>
              </div>
            )}
            {detailTask && (
              <form
                className="task-detail-edit-form"
                id="task-detail-edit-form"
                onSubmit={handleUpdate}
              >
                <dl className="task-detail-grid">
                  <div>
                    <dt>Người tạo</dt>
                    <dd className={isEditingDetailTask ? 'task-detail-field-readonly' : undefined}>
                      {detailCreatorError ? 'Không tải được tên người tạo' : detailCreatorName || (detailTask.creatorId ? 'Đang tải...' : '—')}
                    </dd>
                  </div>
                  <div>
                    <dt>Tiêu đề</dt>
                    <dd>
                      {isEditingDetailTask
                        ? <input aria-label="Tiêu đề" className="task-detail-edit-control" defaultValue={editingTask.title} maxLength="160" name="title" />
                        : detailTask.title || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Loại công việc</dt>
                    <dd>
                      {isEditingDetailTask
                        ? (
                          <select aria-label="Loại công việc" className="task-detail-edit-control" defaultValue={editingTask.tag} name="tag">
                            <option value="maintenance">Bảo trì</option>
                            <option value="repair">Sửa chữa</option>
                            <option value="handover_device">Bàn giao thiết bị</option>
                            <option value="other">Khác</option>
                          </select>
                        )
                        : tagLabels[detailTask.tag] ?? detailTask.tag ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Trạng thái</dt>
                    <dd className={isEditingDetailTask ? 'task-detail-field-readonly' : undefined}>
                      {stages.find((stage) => stage.id === detailTask.stage)?.label ?? detailTask.stage ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Thiết bị</dt>
                    <dd className={isEditingDetailTask ? 'task-detail-field-readonly' : undefined}>
                      {detailDeviceError ? 'Không tải được mã thiết bị' : detailDeviceCode || (detailTask.deviceId ? 'Đang tải...' : 'Chưa liên kết')}
                    </dd>
                  </div>
                  <div>
                    <dt>Yêu cầu sửa chữa</dt>
                    <dd className={isEditingDetailTask ? 'task-detail-field-readonly' : undefined}>
                      {detailTask.ticketId
                        ? taskTicketErrors[Number(detailTask.ticketId)]
                          ? 'Không tải được thông tin yêu cầu'
                          : taskTicketLabels[Number(detailTask.ticketId)] || 'Đang tải thông tin yêu cầu...'
                        : 'Chưa liên kết'}
                    </dd>
                  </div>
                  <div>
                    <dt>Lịch bắt đầu</dt>
                    <dd>
                      {isEditingDetailTask
                        ? <input aria-label="Lịch bắt đầu" className="task-detail-edit-control" defaultValue={formatDateTimeInput(editingTask.scheduledStartAt)} name="scheduledStartAt" type="datetime-local" />
                        : formatDetailDate(detailTask.scheduledStartAt)}
                    </dd>
                  </div>
                  <div>
                    <dt>Lịch kết thúc</dt>
                    <dd>
                      {isEditingDetailTask
                        ? <input aria-label="Lịch kết thúc" className="task-detail-edit-control" defaultValue={formatDateTimeInput(editingTask.scheduledEndAt)} name="scheduledEndAt" type="datetime-local" />
                        : formatDetailDate(detailTask.scheduledEndAt)}
                    </dd>
                  </div>
                  <div>
                    <dt>Bắt đầu thực tế</dt>
                    <dd className={isEditingDetailTask ? 'task-detail-field-readonly' : undefined}>{formatDetailDate(detailTask.actualStartAt)}</dd>
                  </div>
                  <div>
                    <dt>Kết thúc thực tế</dt>
                    <dd className={isEditingDetailTask ? 'task-detail-field-readonly' : undefined}>{formatDetailDate(detailTask.actualEndAt)}</dd>
                  </div>
                  <div>
                    <dt>Ngày tạo</dt>
                    <dd className={isEditingDetailTask ? 'task-detail-field-readonly' : undefined}>{formatDetailDate(detailTask.createdAt)}</dd>
                  </div>
                  <div>
                    <dt>Cập nhật lần cuối</dt>
                    <dd className={isEditingDetailTask ? 'task-detail-field-readonly' : undefined}>{formatDetailDate(detailTask.updatedAt)}</dd>
                  </div>
                  <div className="task-detail-grid__content">
                    <dt>Nội dung</dt>
                    <dd>
                      {isEditingDetailTask
                        ? <textarea aria-label="Nội dung" className="task-detail-edit-control task-detail-edit-control--content" defaultValue={editingTask.content} name="content" />
                        : detailTask.content || '—'}
                    </dd>
                  </div>
                </dl>
              </form>
            )}
            {detailTask
              && role.id === 'technician'
              && assignedTaskIds.has(Number(detailTask.id))
              && !isEditingDetailTask
              && (
                <div className="task-detail-tools">
                  <TaskHandoverPanel employeeId={employeeId} key={detailTask.id} roleId={role.id} task={detailTask} />
                  <TaskInventoryUsagePanel enabled={detailTask.stage === 'in_progress'} key={detailTask.id} task={detailTask} />
                </div>
              )}
            {detailTask && canCreate && !isEditingDetailTask && (
              <div className="task-detail-tools">
                <TaskInventoryUsagePanel enabled={false} key={`inventory-${detailTask.id}`} readOnly task={detailTask} />
              </div>
            )}
            {detailTask && canCreate && (
              <section aria-label="Phân công Task" className="task-proposals">
                <div className="task-proposals__header">
                  <h3>Phân công</h3>
                  <p>Xem thông tin phân công và gỡ kỹ thuật viên khỏi Task khi cần.</p>
                </div>
                {taskAssigneesLoading && <p className="task-board-state">Đang tải phân công...</p>}
                {taskAssigneesError && (
                  <div className="api-feedback api-feedback--error task-load-error" role="status">
                    <span>Không thể tải danh sách phân công.</span>
                  </div>
                )}
                {!taskAssigneesLoading && !taskAssigneesError && taskAssignees.length === 0 && (
                  <p className="task-proposals__empty">Task chưa được phân công.</p>
                )}
                {taskAssignees.map((assignee) => (
                  <article className="task-proposal" key={assignee.id}>
                    <div className="task-proposal__topline">
                      <strong>Phân công kỹ thuật viên</strong>
                      <span>{assignee.detailError
                        ? 'Không tải được thông tin kỹ thuật viên'
                        : assignee.details?.employee?.user?.fullName
                          || assignee.details?.employee?.user?.username
                          || 'Kỹ thuật viên đã phân công'}</span>
                    </div>
                    <div className="task-proposal__actions">
                      <button
                        className="button button--secondary"
                        disabled={assigneeSubmittingId !== null}
                        onClick={() => handleDeleteAssignee(assignee)}
                        type="button"
                      >{assigneeSubmittingId === assignee.id ? 'Đang gỡ...' : 'Gỡ phân công'}</button>
                    </div>
                  </article>
                ))}
              </section>
            )}
            <footer className="task-detail-modal__footer">
              {isEditingDetailTask && (
                <>
                  <button className="button button--primary" disabled={submitting} form="task-detail-edit-form" type="submit">{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
                  <button className="button button--secondary" disabled={submitting} onClick={() => setEditingTask(null)} type="button">Hủy</button>
                </>
              )}
              {detailTask && canCreate && isTaskCreator(detailTask, employeeId) && canEditTask(detailTask) && !isEditingDetailTask && (
                <button className="button button--primary" onClick={() => setEditingTask(detailTask)} type="button">Chỉnh sửa</button>
              )}
              {detailTask && canCreate && (
                <button
                  className="button button--secondary"
                  disabled={pendingTaskId === Number(detailTask.id) || submitting}
                  onClick={() => handleDeleteTask(detailTask)}
                  type="button"
                >{pendingTaskId === Number(detailTask.id) ? 'Đang xóa...' : 'Xóa Task'}</button>
              )}
              <button className="button button--secondary" disabled={submitting} onClick={closeTaskDetails} type="button">Đóng</button>
            </footer>
          </section>
        </div>
      )}

      {pendingTransition && (
        <div
          className="task-transition-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget && pendingTaskId === null) setPendingTransition(null)
          }}
          role="presentation"
        >
          <section aria-labelledby="task-transition-title" aria-modal="true" className="task-transition-dialog" role="dialog">
            <header>
              <h2 id="task-transition-title">Xác nhận chuyển trạng thái</h2>
              <button
                aria-label="Đóng xác nhận"
                className="task-detail-modal__close"
                disabled={pendingTaskId !== null}
                onClick={() => setPendingTransition(null)}
                type="button"
              ><X size={18} /></button>
            </header>
            <p>
              Bạn có chắc muốn chuyển Task “{pendingTransition.task.title || 'không có tiêu đề'}” sang trạng thái
              “{stages.find((stage) => stage.id === pendingTransition.transition.stage)?.label || pendingTransition.transition.stage}” không?
            </p>
            <footer>
              <button className="button button--secondary" disabled={pendingTaskId !== null} onClick={() => setPendingTransition(null)} type="button">Hủy</button>
              <button
                className="button button--primary"
                disabled={pendingTaskId !== null}
                onClick={() => {
                  const { task, transition } = pendingTransition
                  setPendingTransition(null)
                  handleTransition(task, transition)
                }}
                type="button"
              >Xác nhận</button>
            </footer>
          </section>
        </div>
      )}

      {acceptanceGate && (
        <div className="task-transition-backdrop" role="presentation">
          <section aria-labelledby="acceptance-gate-title" aria-modal="true" className="task-transition-dialog" role="dialog">
            <header>
              <h2 id="acceptance-gate-title">Cần hoàn tất hồ sơ nghiệm thu</h2>
              <button
                aria-label="Đóng thông báo"
                className="task-detail-modal__close"
                onClick={() => setAcceptanceGate(null)}
                type="button"
              ><X size={18} /></button>
            </header>
            <p>{acceptanceGate.message}</p>
            <footer>
              <button className="button button--secondary" onClick={() => setAcceptanceGate(null)} type="button">Đóng</button>
              <button
                className="button button--primary"
                onClick={() => {
                  const taskId = acceptanceGate.task.id
                  setAcceptanceGate(null)
                  navigate(`/${role.id}/work-orders/${taskId}#maintenance-acceptance`)
                }}
                type="button"
              >Mở hồ sơ nghiệm thu</button>
            </footer>
          </section>
        </div>
      )}

      <FilterPanel panel={filterPanel}>
      <form className="filter-grid task-filter-grid" onSubmit={applyFilters}>
        <label>Tìm theo tiêu đề hoặc mã công việc
          <ClearableFilter label="tiêu đề hoặc mã công việc" onClear={() => setFilters((current) => ({ ...current, search: '' }))} value={filters.search}>
            <input onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} value={filters.search} />
          </ClearableFilter>
        </label>
        <label>Loại công việc
          <ClearableFilter label="loại công việc" onClear={() => setFilters((current) => ({ ...current, tag: '' }))} value={filters.tag}>
            <input list="task-tag-options" onChange={(event) => setFilters((current) => ({ ...current, tag: event.target.value }))} placeholder="Tất cả" value={filters.tag} />
          </ClearableFilter>
          <datalist id="task-tag-options">
            {Object.entries(tagLabels).map(([tag, label]) => <option key={tag} value={label} />)}
          </datalist>
        </label>
        <label>Trạng thái
          <ClearableFilter label="trạng thái" onClear={() => setFilters((current) => ({ ...current, stage: '' }))} value={filters.stage}>
            <input list="task-stage-options" onChange={(event) => setFilters((current) => ({ ...current, stage: event.target.value }))} placeholder="Tất cả" value={filters.stage} />
          </ClearableFilter>
          <datalist id="task-stage-options">
            {stages.map((stage) => <option key={stage.id} value={stage.label} />)}
          </datalist>
        </label>
        <label>Thiết bị
          <ClearableFilter label="thiết bị" onClear={() => updateDeviceFilter('')} value={filters.deviceId}>
            <input
              list="task-device-options"
              onChange={(event) => updateDeviceFilter(event.target.value)}
              value={filters.deviceId}
              placeholder={deviceFilterOptionsLoading ? 'Nhập để tìm thiết bị...' : 'Mã hoặc model thiết bị'}
            />
          </ClearableFilter>
          <datalist id="task-device-options">
            {deviceFilterOptions.map((device) => (
              <option key={device.id} value={device.code}>{device.model || 'Không rõ model'}</option>
            ))}
          </datalist>
        </label>
        {deviceFilterOptionsError && (
          <div className="api-feedback api-feedback--error" role="alert">
            <span>Không tải được danh sách thiết bị.</span>
            <button
              className="button button--secondary"
              onClick={() => {
                setDeviceFilterOptionsError(null)
                setDeviceFilterOptionsLoading(true)
                setDeviceFilterOptionsReload((key) => key + 1)
              }}
              type="button"
            >Thử lại</button>
          </div>
        )}
        {canFilterMine && (
          <label>Phạm vi
            <ClearableFilter kind="select" label="phạm vi" onClear={() => setFilters((current) => ({ ...current, me: 'false' }))} value={filters.me === 'true' ? filters.me : ''}>
              <select onChange={(event) => setFilters((current) => ({ ...current, me: event.target.value }))} value={filters.me}>
                <option value="false">Tất cả</option>
                <option value="true">Của tôi</option>
              </select>
            </ClearableFilter>
          </label>
        )}
        <label>Từ ngày
          <ClearableFilter kind="date" label="từ ngày" onClear={() => setFilters((current) => ({ ...current, from: '' }))} value={filters.from}>
            <input onChange={(event) => setFilters((current) => ({ ...current, from: event.target.value }))} type="date" value={filters.from} />
          </ClearableFilter>
        </label>
        <label>Đến ngày
          <ClearableFilter kind="date" label="đến ngày" onClear={() => setFilters((current) => ({ ...current, to: '' }))} value={filters.to}>
            <input onChange={(event) => setFilters((current) => ({ ...current, to: event.target.value }))} type="date" value={filters.to} />
          </ClearableFilter>
        </label>
        <div className="filter-grid__actions">
          <button className="button button--primary" type="submit">Lọc</button>
          <button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button>
        </div>
      </form>
      </FilterPanel>

      {loadError && viewMode === 'board' && (
        <div className="api-feedback api-feedback--error task-load-error" role="alert">
          <span>Không thể tải danh sách Task.</span>
          <button className="button button--secondary" onClick={reload} type="button"><RefreshCw size={14} /> Thử lại</button>
        </div>
      )}

      {viewMode === 'table' ? (
        <ApiTable
          actions={(task) => {
            const transitions = getTransitions(task, role.id, employeeId, assignedTaskIds)
            return (
              <div className="task-table__actions">
                <button
                  aria-label={`Chi tiết công việc ${task.title || ''}`}
                  className="button button--secondary"
                  onClick={() => openTaskDetails(task.id)}
                  title="Chi tiết công việc"
                  type="button"
                ><Eye aria-hidden="true" size={14} /></button>
                {transitions.map((transition) => {
                  const TransitionIcon = transitionIcons[transition.action]
                  const pending = pendingTaskId === Number(task.id)
                  const label = transitionLabels[transition.action]
                  return (
                    <button
                      aria-label={pending ? `Đang cập nhật: ${label}` : label}
                      className="button button--secondary task-table__icon-button"
                      disabled={pendingTaskId !== null}
                      key={transition.action}
                      onClick={() => handleTransition(task, transition)}
                      title={pending ? 'Đang cập nhật...' : label}
                      type="button"
                    ><TransitionIcon aria-hidden="true" size={14} /></button>
                  )
                })}
              </div>
            )
          }}
          columns={tableColumns}
          error={loadError}
          loading={loading}
          onRetry={reload}
          rows={filteredTasks}
        />
      ) : (
      <div className="task-board" aria-label="Bảng Task theo trạng thái" aria-busy={loading}>
          {stages.map((stage) => {
            const columnTasks = filteredTasks.filter((task) => task.stage === stage.id)
            const isValidDrop = draggedTaskId !== null && filteredTasks.some((task) =>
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
                    const deviceId = Number(task.deviceId)
                    const deviceCode = taskDeviceCodes[deviceId]
                    return (
                      <article
                        aria-label={`Mở chi tiết công việc ${task.title || ''}`}
                        className={`task-card task-card--clickable${canDrag ? ' task-card--draggable' : ''}${pendingTaskId === Number(task.id) ? ' task-card--pending' : ''}`}
                        draggable={canDrag}
                        key={task.id}
                        onClick={(event) => {
                          if (event.target.closest('button')) return
                          openTaskDetails(task.id)
                        }}
                        onDragEnd={() => { setDraggedTaskId(null); setDragOverStage(null) }}
                        onDragStart={(event) => {
                          setDraggedTaskId(Number(task.id))
                          event.dataTransfer.effectAllowed = 'move'
                          event.dataTransfer.setData('text/plain', String(task.id))
                        }}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
                          event.preventDefault()
                          openTaskDetails(task.id)
                        }}
                        tabIndex={0}
                      >
                        <div className="task-card__topline">
                          <span className="task-card__tag">{tagLabels[task.tag] ?? task.tag}</span>
                          <span className="task-card__id">TASK-{task.id}</span>
                        </div>
                        <h3>{task.title}</h3>
                        {task.content && <p className="task-card__content">{task.content}</p>}
                        <dl className="task-card__details">
                          <div><dt>Thiết bị</dt><dd>{task.deviceId
                            ? deviceCode || (taskDeviceErrors[deviceId] ? 'Không tải được mã thiết bị' : 'Đang tải mã...')
                            : 'Chưa liên kết'}</dd></div>
                          {task.ticketId && <div><dt>Yêu cầu</dt><dd>{taskTicketErrors[Number(task.ticketId)]
                            ? 'Không tải được thông tin yêu cầu'
                            : taskTicketLabels[Number(task.ticketId)] || 'Đang tải thông tin yêu cầu...'}</dd></div>}
                          <div><dt>Lịch bắt đầu</dt><dd>{formatDate(task.scheduledStartAt)}</dd></div>
                          {task.scheduledEndAt && <div><dt>Lịch kết thúc</dt><dd>{formatDate(task.scheduledEndAt)}</dd></div>}
                        </dl>
                        {transitions.length > 0 && (
                          <div className="task-card__actions" aria-label={`Chuyển trạng thái công việc ${task.title || ''}`}>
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
      )}
    </section>
  )
}
