import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ClipboardList, Cpu, Plus, RefreshCw, TicketCheck, Users, Wrench } from 'lucide-react'
import StatCard from '../../components/data-display/StatCard.jsx'
import ReportBreakdown from '../reports/components/ReportBreakdown.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import { getMaintenanceRequests } from '../../services/api/requests.js'
import { getDeviceStats, getTaskStats, getTicketStats, getUserStats } from '../../services/api/reports.js'
import { notifyRequestError } from '../../services/feedback/toast.js'
import { equipmentStates } from '../equipment/equipment.constants.js'
import { dashboardData } from '../../config/navigation.js'
import './DashboardPage.css'

const taskStages = {
  todo: 'Chờ thực hiện',
  in_progress: 'Đang thực hiện',
  done: 'Hoàn thành',
  cancelled: 'Đã hủy',
  pass: 'Đạt',
  fail: 'Không đạt',
}
const taskStageOrder = ['todo', 'in_progress', 'done', 'pass', 'fail', 'cancelled']
const priorityLabels = { low: 'Thấp', medium: 'Trung bình', high: 'Cao' }
const userRoleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Người dùng thiết bị',
  TECHNICIAN: 'Kỹ thuật viên',
}

function getCurrentMonthQuery() {
  const now = new Date()
  return {
    timeFrame: 'month',
    timeValue: now.getMonth() + 1,
    years: now.getFullYear(),
  }
}

function validateStats(value, key) {
  if (!value || typeof value !== 'object' || !value[key] || typeof value[key] !== 'object') {
    throw new Error('Dữ liệu thống kê trả về không đúng định dạng.')
  }
  return value
}

function createStat(label, value, change, icon, tone, loading, error) {
  return {
    label,
    value: loading ? '…' : error ? '—' : value ?? 0,
    change: loading ? 'Đang tải' : error ? 'Không tải được' : change,
    icon,
    tone,
  }
}

export default function DashboardPage({ role }) {
  const template = dashboardData[role.id]
  const { user } = useAuth()
  const [result, setResult] = useState({ roleId: null, data: {}, errors: {} })
  const [reloadKey, setReloadKey] = useState(0)
  const loading = result.roleId !== role.id || result.reloadKey !== reloadKey

  useEffect(() => {
    let active = true
    const period = getCurrentMonthQuery()
    const requests = [['devices', () => getDeviceStats({ ...period, topBrokenDevice: 5 })]]
    if (['admin', 'manager', 'technician'].includes(role.id)) {
      requests.push(['tasks', () => getTaskStats({
        ...period,
        ...(role.id === 'admin' || role.id === 'manager' ? { me: false } : {}),
      })])
    }
    if (role.id === 'admin' || role.id === 'manager') {
      requests.push(['tickets', () => getTicketStats(period)])
    }
    if (role.id === 'admin') requests.push(['users', getUserStats])
    if (role.id === 'equipment-user') {
      requests.push(['requests', () => getMaintenanceRequests('?page=1&limit=1')])
    }

    Promise.allSettled(requests.map(([, request]) => request()))
      .then((settledResults) => {
        if (!active) return
        const data = {}
        const errors = {}
        settledResults.forEach((settled, index) => {
          const [key] = requests[index]
          if (settled.status === 'rejected') {
            errors[key] = settled.reason
            notifyRequestError(settled.reason)
            return
          }
          try {
            if (key === 'devices' || key === 'tasks' || key === 'tickets') {
              const validated = validateStats(settled.value, key === 'devices' ? 'device' : key === 'tasks' ? 'task' : 'ticket')
              data[key] = validated
            } else if (key === 'users') {
              if (!settled.value?.user || !settled.value?.active || !settled.value?.inactive) {
                throw new Error('Dữ liệu thống kê người dùng trả về không đúng định dạng.')
              }
              data[key] = settled.value
            } else if (key === 'requests') {
              if (!Number.isFinite(Number(settled.value?.total))) {
                throw new Error('Dữ liệu thống kê yêu cầu trả về không đúng định dạng.')
              }
              data[key] = settled.value
            }
          } catch (validationError) {
            errors[key] = validationError
            notifyRequestError(validationError)
          }
        })
        setResult({ roleId: role.id, reloadKey, data, errors })
      })
    return () => { active = false }
  }, [reloadKey, role.id])

  const data = loading ? {} : result.data
  const errors = loading ? {} : result.errors
  const deviceStats = data.devices?.device
  const taskStats = data.tasks?.task
  const ticketStats = data.tickets?.ticket
  const userStats = data.users
  const activeTaskCount = taskStats?.in_progress ?? 0
  const completedTaskCount = (taskStats?.done ?? 0) + (taskStats?.pass ?? 0)
  const cardsByRole = {
    admin: [
      createStat('Tổng người dùng', userStats?.user.total, 'Toàn hệ thống', Users, 'blue', loading, errors.users),
      createStat('Người dùng đang hoạt động', userStats?.active.total, 'Tất cả vai trò', Check, 'green', loading, errors.users),
      createStat('Tổng thiết bị', deviceStats?.total, 'Hiện có trong hệ thống', Cpu, 'violet', loading, errors.devices),
      createStat('Task trong tháng', taskStats?.total, 'Tất cả trạng thái', ClipboardList, 'amber', loading, errors.tasks),
    ],
    manager: [
      createStat('Tổng thiết bị', deviceStats?.total, 'Phạm vi toàn hệ thống', Cpu, 'blue', loading, errors.devices),
      createStat('Thiết bị hỏng', deviceStats?.broken, 'Theo tháng hiện tại', Wrench, 'amber', loading, errors.devices),
      createStat('Task trong tháng', taskStats?.total, 'Tất cả trạng thái', ClipboardList, 'violet', loading, errors.tasks),
      createStat('Yêu cầu sửa chữa', ticketStats?.total.total, 'Tạo trong tháng', TicketCheck, 'green', loading, errors.tickets),
    ],
    technician: [
      createStat('Task được giao', taskStats?.total, 'Trong tháng hiện tại', ClipboardList, 'blue', loading, errors.tasks),
      createStat('Đang thực hiện', activeTaskCount, 'Task được giao', Wrench, 'amber', loading, errors.tasks),
      createStat('Đã hoàn thành / đạt', completedTaskCount, 'Task được giao', Check, 'green', loading, errors.tasks),
      createStat('Thiết bị liên quan', deviceStats?.total, 'Theo phạm vi được cấp', Cpu, 'violet', loading, errors.devices),
    ],
    'equipment-user': [
      createStat('Thiết bị của tôi', deviceStats?.total, 'Theo phạm vi được cấp', Cpu, 'blue', loading, errors.devices),
      createStat('Thiết bị sẵn sàng', deviceStats?.available, 'Trong phạm vi của tôi', Check, 'green', loading, errors.devices),
      createStat('Thiết bị hỏng', deviceStats?.broken, 'Trong phạm vi của tôi', Wrench, 'amber', loading, errors.devices),
      createStat('Yêu cầu của tôi', data.requests?.total, 'Tổng số yêu cầu', TicketCheck, 'violet', loading, errors.requests),
    ],
  }
  const cards = cardsByRole[role.id] ?? []
  const deviceStateRows = Object.entries(equipmentStates)
    .map(([key, label]) => ({ label, value: deviceStats?.[key] ?? 0 }))
  const taskStageRows = taskStageOrder.map((key) => ({ label: taskStages[key], value: taskStats?.[key] ?? 0 }))
  const topBrokenRows = (data.devices?.topBrokenDevice ?? []).map(({ device, brokenCount }) => ({
    label: device.code,
    value: brokenCount,
    detail: 'lần ghi nhận hư hỏng',
  }))
  const ticketPriorityRows = ['high', 'medium', 'low'].map((priority) => ({
    label: priorityLabels[priority],
    value: ticketStats?.total?.[priority] ?? 0,
    detail: `Đã xác nhận: ${ticketStats?.confirmed?.[priority] ?? 0} · Đã xử lý: ${ticketStats?.resolved?.[priority] ?? 0}`,
  }))
  const roleCodes = Object.keys(userRoleLabels)
  const userRoleRows = roleCodes.map((code) => ({
    label: userRoleLabels[code],
    value: userStats?.user?.[code] ?? 0,
    detail: `Đang hoạt động: ${userStats?.active?.[code] ?? 0} · Ngừng hoạt động: ${userStats?.inactive?.[code] ?? 0}`,
  }))

  function retryDashboard() {
    setReloadKey((key) => key + 1)
  }

  return (
    <div className="dashboard-page">
      <section className="page-heading dashboard-heading">
        <div>
          <p className="eyebrow">TỔNG QUAN VẬN HÀNH</p>
          <h1>Xin chào, {user?.fullname || user?.username || ''}</h1>
          <p className="page-description">{template.description} Số liệu theo tháng hiện tại.</p>
        </div>
        <div className="dashboard-heading__actions">
          {role.id === 'equipment-user' && <Link className="button button--primary" to={`/${role.id}/requests`}><Plus size={16} /> Tạo yêu cầu</Link>}
          {role.id !== 'equipment-user' && <Link className="button button--secondary" to={`/${role.id}/reports`}>Xem báo cáo</Link>}
          <button aria-label="Tải lại tổng quan" className="button button--secondary" disabled={loading} onClick={retryDashboard} type="button"><RefreshCw size={14} /></button>
        </div>
      </section>
      <section className="stats-grid" aria-label="Chỉ số tổng quan">
        {cards.map((stat) => <StatCard key={stat.label} stat={stat} />)}
      </section>
      <section className="dashboard-grid dashboard-report-grid">
        <ReportBreakdown
          error={errors.devices?.message}
          loading={loading}
          rows={deviceStateRows}
          summary="Số lượng theo trạng thái thiết bị hiện tại"
          title="Thiết bị theo trạng thái"
        />
        {['admin', 'manager', 'technician'].includes(role.id) && (
          <ReportBreakdown
            error={errors.tasks?.message}
            loading={loading}
            rows={taskStageRows}
            summary={role.id === 'technician' ? 'Các Task được giao cho bạn trong tháng' : 'Task toàn hệ thống trong tháng'}
            title="Task theo trạng thái"
          />
        )}
        {role.id === 'admin' && (
          <ReportBreakdown
            error={errors.users?.message}
            loading={loading}
            rows={userRoleRows}
            summary={`Tổng ${userStats?.user?.total ?? 0} người dùng · Đang hoạt động ${userStats?.active?.total ?? 0} · Ngừng hoạt động ${userStats?.inactive?.total ?? 0}`}
            title="Người dùng theo vai trò"
          />
        )}
        {role.id === 'technician' && (
          <ReportBreakdown
            error={errors.devices?.message}
            loading={loading}
            rows={topBrokenRows}
            summary="Thiết bị trong phạm vi được cấp, tháng hiện tại"
            title="Thiết bị hư hỏng nhiều"
          />
        )}
        {(role.id === 'admin' || role.id === 'manager') && (
          <>
            <ReportBreakdown
              error={errors.tickets?.message}
              loading={loading}
              rows={ticketPriorityRows}
              summary={`Tổng ${ticketStats?.total?.total ?? 0} · Đã xác nhận ${ticketStats?.confirmed?.total ?? 0} · Đã xử lý ${ticketStats?.resolved?.total ?? 0}`}
              title="Yêu cầu theo mức ưu tiên"
            />
            <ReportBreakdown
              error={errors.devices?.message}
              loading={loading}
              rows={topBrokenRows}
              summary="Top thiết bị có nhiều lần ghi nhận hư hỏng"
              title="Thiết bị hư hỏng nhiều"
            />
          </>
        )}
        {role.id === 'equipment-user' && errors.requests && (
          <p className="api-feedback api-feedback--error" role="alert">Không tải được số liệu yêu cầu: {errors.requests.message}</p>
        )}
      </section>
    </div>
  )
}
