import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, Plus, RefreshCw, Sparkles, Wrench } from 'lucide-react'
import StatCard from '../../components/data-display/StatCard.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import { getEquipment } from '../../services/api/equipment.js'
import { getMaintenanceRequests } from '../../services/api/requests.js'
import { getWorkOrders } from '../../services/api/workOrders.js'
import { notifyRequestError } from '../../services/feedback/toast.js'
import { formatDate } from '../../utils/formatters.js'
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

function getRows(response) {
  if (!response || !Array.isArray(response.items)) {
    throw new Error('Dữ liệu trả về từ máy chủ không đúng định dạng.')
  }
  return response.items
}

export default function DashboardPage({ role }) {
  const template = dashboardData[role.id]
  const { user } = useAuth()
  const [snapshot, setSnapshot] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    const requestParams = new URLSearchParams({ page: '1', limit: '1' })
    if (role.id === 'admin' || role.id === 'manager') requestParams.set('me', 'false')
    Promise.all([
      getEquipment('?page=1&limit=100'),
      getMaintenanceRequests(`?${requestParams}`),
      getWorkOrders('?page=1&limit=100'),
    ])
      .then(([devicesPage, requestsPage, tasksPage]) => {
        if (!active) return
        if (!Number.isSafeInteger(requestsPage?.total) || requestsPage.total < 0) {
          throw new Error('Dữ liệu yêu cầu sửa chữa trả về không đúng định dạng.')
        }
        setSnapshot({
          devices: getRows(devicesPage),
          tasks: getRows(tasksPage),
          deviceTotal: devicesPage.total,
          requestTotal: requestsPage.total,
          taskTotal: tasksPage.total,
        })
        setError(null)
      })
      .catch((requestError) => {
        if (!active) return
        notifyRequestError(requestError)
        setError(requestError)
      })
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [reloadKey, role.id])

  const tasks = snapshot?.tasks ?? []
  const devices = snapshot?.devices ?? []
  const openRequests = snapshot?.requestTotal ?? 0
  const activeTasks = tasks.filter((task) => task.stage === 'in_progress').length
  const completedTasks = tasks.filter((task) => task.stage === 'done' || task.stage === 'pass').length
  const healthyDevices = devices.filter((device) => !['broken', 'under_maintenance', 'awaiting_parts', 'awaiting_disposed', 'disposed'].includes(device.state)).length
  const healthPercent = devices.length ? Math.round((healthyDevices / devices.length) * 100) : 0
  const taskCompletionRate = tasks.length ? `${Math.round((completedTasks / tasks.length) * 100)}%` : '0%'
  const cardData = role.id === 'technician'
    ? [
      { label: 'Lệnh được giao', value: snapshot?.taskTotal ?? '—', change: 'Theo dữ liệu mới nhất' },
      { label: 'Đang thực hiện', value: activeTasks, change: 'Cập nhật từ công việc' },
      { label: 'Đã hoàn thành', value: completedTasks, change: 'Cập nhật từ công việc' },
      { label: 'Chờ thực hiện', value: tasks.filter((task) => task.stage === 'todo').length, change: 'Cập nhật từ công việc' },
    ]
    : [
      { label: 'Tổng thiết bị', value: snapshot?.deviceTotal ?? '—', change: 'Theo dữ liệu mới nhất' },
      { label: 'Yêu cầu chưa xác nhận', value: openRequests, change: 'Trong danh sách tải về' },
      { label: 'Công việc đang thực hiện', value: activeTasks, change: 'Trong danh sách tải về' },
      { label: 'Tỷ lệ hoàn thành công việc', value: taskCompletionRate, change: 'Trong danh sách tải về' },
    ]
  const stats = template.stats.map((stat, index) => ({
    ...stat,
    ...cardData[index],
    value: loading ? '…' : snapshot ? cardData[index].value : '—',
    change: loading ? 'Đang tải' : snapshot ? cardData[index].change : 'Không có dữ liệu',
  }))
  const recentTasks = [...tasks].sort((a, b) => new Date(b.createdAt ?? 0) - new Date(a.createdAt ?? 0)).slice(0, 4)

  function retryDashboard() {
    setSnapshot(null)
    setError(null)
    setLoading(true)
    setReloadKey((key) => key + 1)
  }

  return (
    <div className="dashboard-page">
      <section className="page-heading dashboard-heading">
        <div><p className="eyebrow">TỔNG QUAN VẬN HÀNH</p><h1>Xin chào, {user?.fullname || user?.username || ''}</h1><p className="page-description">{template.description}</p></div>
        {role.id === 'equipment-user' && <Link className="button button--primary" to={`/${role.id}/requests`}><Plus size={16} /> Tạo yêu cầu</Link>}
      </section>
      {error && <div className="api-feedback api-feedback--error" role="status">Không thể tải dữ liệu tổng quan. <button className="button button--secondary" onClick={retryDashboard} type="button"><RefreshCw size={13} /> Tải lại</button></div>}
      <section className="stats-grid" aria-label="Chỉ số tổng quan">
        {stats.map((stat) => <StatCard key={stat.label} stat={stat} />)}
      </section>
      <section className="dashboard-grid">
        <article className="panel task-panel">
          <div className="panel__header"><div><h2>Công việc gần đây</h2><p>Dữ liệu mới nhất từ hệ thống bảo trì</p></div><Link to={`/${role.id}/${role.id === 'equipment-user' ? 'requests' : 'work-orders'}`} className="text-link">Xem tất cả <ArrowRight size={13} /></Link></div>
          <div className="task-list">
            {loading ? <p className="dashboard-state">Đang tải công việc...</p> : recentTasks.length ? recentTasks.map((task) => {
              const device = devices.find((item) => Number(item.id) === Number(task.deviceId))
              const deviceLabel = device ? [device.code, device.name || device.model].filter(Boolean).join(' — ') : 'Thiết bị liên kết'
              return (
                <div className="task-row" key={task.id}>
                  <span className={`task-symbol task-symbol--${task.stage === 'done' ? 'green' : task.stage === 'in_progress' ? 'blue' : 'amber'}`}><Wrench size={15} /></span>
                  <div className="task-row__main"><strong>{task.title}</strong><span>{task.deviceId ? deviceLabel : task.content}</span></div>
                  <span className={`status-pill status-pill--${task.stage === 'done' ? 'green' : task.stage === 'in_progress' ? 'blue' : 'amber'}`}>{taskStages[task.stage] ?? task.stage}</span>
                  <span className="task-time">{formatDate(task.createdAt)}</span>
                </div>
              )
            }) : <p className="dashboard-state">{error ? 'Không tải được dữ liệu.' : 'Chưa có Task.'}</p>}
          </div>
        </article>
        <article className="panel health-panel">
          <div className="panel__header"><div><h2>Tình trạng thiết bị</h2><p>Tổng quan từ danh sách thiết bị</p></div></div>
          <div className="health-score">
            <div className="donut" style={{ background: `conic-gradient(#4eb88e 0 ${healthPercent}%, #edf1f5 ${healthPercent}% 100%)` }}><span>{loading || !snapshot ? '—' : healthPercent}<small>{loading || !snapshot ? '' : '%'}</small></span></div>
            <div><strong>{loading ? 'Đang tải' : !snapshot ? 'Chưa có dữ liệu' : healthPercent >= 90 ? 'Vận hành ổn định' : 'Cần theo dõi'}</strong><p>Thiết bị không ở trạng thái hỏng hoặc bảo trì</p></div>
          </div>
          <div className="health-legend">
            <span><i className="legend-dot legend-dot--green" />Sẵn sàng / sử dụng<strong>{loading || !snapshot ? '—' : healthyDevices}</strong></span>
            <span><i className="legend-dot legend-dot--amber" />Chờ xử lý<strong>{loading || !snapshot ? '—' : devices.length - healthyDevices}</strong></span>
            <span><i className="legend-dot legend-dot--red" />Yêu cầu chưa xác nhận<strong>{loading || !snapshot ? '—' : openRequests}</strong></span>
          </div>
        </article>
      </section>
      <section className="notice-bar"><span className="notice-bar__icon"><Sparkles size={16} /></span><div><strong>Task</strong><p>{loading ? 'Đang đồng bộ dữ liệu...' : snapshot ? `${snapshot.taskTotal} Task trong hệ thống, ${activeTasks} đang thực hiện.` : 'Không thể đồng bộ dữ liệu từ máy chủ.'}</p></div><Link className="text-link" to={`/${role.id}/equipment`}>Thiết bị <CalendarDays size={13} /></Link></section>
    </div>
  )
}
