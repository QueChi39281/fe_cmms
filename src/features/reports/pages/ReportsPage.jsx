import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import FilterPanel, { FilterPanelToggle } from '../../../components/forms/FilterPanel.jsx'
import useFilterPanel from '../../../components/forms/useFilterPanel.js'
import { getDeviceStats, getTaskStats, getTicketStats, getUserStats } from '../../../services/api/reports.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { equipmentStates } from '../../equipment/equipment.constants.js'
import ReportBreakdown from '../components/ReportBreakdown.jsx'
import './ReportsPage.css'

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
const timeFrames = [
  ['all', 'Toàn bộ thời gian'],
  ['day', 'Ngày gần đây'],
  ['month', 'Tháng'],
  ['quarter', 'Quý'],
  ['year', 'Năm'],
]
const CURRENT_YEAR = new Date().getFullYear()

function initialFilters() {
  const now = new Date()
  return {
    timeFrame: 'month',
    timeValue: String(now.getMonth() + 1),
    years: String(now.getFullYear()),
    from: '',
    to: '',
    scope: 'all',
  }
}

function makeTimeQuery(filters) {
  if (filters.from || filters.to) {
    return {
      ...(filters.from ? { from: filters.from } : {}),
      ...(filters.to ? { to: filters.to } : {}),
    }
  }
  if (filters.timeFrame === 'all') return {}
  return {
    timeFrame: filters.timeFrame,
    ...(filters.timeValue ? { timeValue: Number(filters.timeValue) } : {}),
    ...(filters.timeFrame !== 'day' && filters.years ? { years: Number(filters.years) } : {}),
  }
}

function validateReport(value, key) {
  if (!value || typeof value !== 'object' || !value[key] || typeof value[key] !== 'object') {
    throw new Error('Dữ liệu báo cáo trả về không đúng định dạng.')
  }
  return value
}

function getTaskScopeQuery(roleId, scope) {
  return ['admin', 'manager'].includes(roleId) && scope === 'me' ? { me: true } : {}
}

export default function ReportsPage({ role }) {
  const filterPanel = useFilterPanel()
  const canViewUsers = role.id === 'admin'
  const canViewTasks = ['admin', 'manager', 'technician'].includes(role.id)
  const canChooseScope = ['admin', 'manager'].includes(role.id)
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = JSON.stringify({ roleId: role.id, filters: appliedFilters, reloadKey })
  const [result, setResult] = useState({ key: null, data: {}, errors: {} })
  const loading = result.key !== requestKey
  const data = loading ? {} : result.data
  const errors = loading ? {} : result.errors

  useEffect(() => {
    let active = true
    const timeQuery = makeTimeQuery(appliedFilters)
    const deviceQuery = {
      ...timeQuery,
      topBrokenDevice: 10,
      ...getTaskScopeQuery(role.id, appliedFilters.scope),
    }
    const taskQuery = { ...timeQuery, ...getTaskScopeQuery(role.id, appliedFilters.scope) }
    const requests = [['devices', () => getDeviceStats(deviceQuery)]]
    if (canViewTasks) requests.push(['tasks', () => getTaskStats(taskQuery)])
    if (['admin', 'manager'].includes(role.id)) requests.push(['tickets', () => getTicketStats(timeQuery)])
    if (canViewUsers) requests.push(['users', getUserStats])

    Promise.allSettled(requests.map(([, request]) => request()))
      .then((settledResults) => {
        if (!active) return
        const nextData = {}
        const nextErrors = {}
        settledResults.forEach((settled, index) => {
          const [key] = requests[index]
          if (settled.status === 'rejected') {
            nextErrors[key] = settled.reason
            notifyRequestError(settled.reason)
            return
          }
          try {
            if (['devices', 'tasks', 'tickets'].includes(key)) {
              nextData[key] = validateReport(settled.value, key === 'devices' ? 'device' : key === 'tasks' ? 'task' : 'ticket')
            } else {
              const stats = settled.value
              if (!stats?.user || !stats?.active || !stats?.inactive) {
                throw new Error('Dữ liệu thống kê người dùng trả về không đúng định dạng.')
              }
              nextData[key] = stats
            }
          } catch (validationError) {
            nextErrors[key] = validationError
            notifyRequestError(validationError)
          }
        })
        setResult({ key: requestKey, data: nextData, errors: nextErrors })
      })
    return () => { active = false }
  }, [appliedFilters, canViewTasks, canViewUsers, reloadKey, requestKey, role.id])

  const deviceStats = data.devices?.device
  const taskStats = data.tasks?.task
  const ticketStats = data.tickets?.ticket
  const userStats = data.users
  const taskRows = taskStageOrder.map((stage) => ({ label: taskStages[stage], value: taskStats?.[stage] ?? 0 }))
  const deviceRows = Object.entries(equipmentStates).map(([state, label]) => ({
    label,
    value: deviceStats?.[state] ?? 0,
  }))
  const brokenDeviceRows = (data.devices?.topBrokenDevice ?? []).map(({ device, brokenCount }) => ({
    label: device.code,
    value: brokenCount,
    detail: 'lần ghi nhận hư hỏng',
  }))
  const ticketRows = ['high', 'medium', 'low'].map((priority) => ({
    label: priorityLabels[priority],
    value: ticketStats?.total?.[priority] ?? 0,
    detail: `Đã xác nhận: ${ticketStats?.confirmed?.[priority] ?? 0} · Đã xử lý: ${ticketStats?.resolved?.[priority] ?? 0}`,
  }))
  const userRows = Object.keys(userRoleLabels).map((code) => ({
    label: userRoleLabels[code],
    value: userStats?.user?.[code] ?? 0,
    detail: `Đang hoạt động: ${userStats?.active?.[code] ?? 0} · Ngừng hoạt động: ${userStats?.inactive?.[code] ?? 0}`,
  }))

  function applyFilters(event) {
    event.preventDefault()
    if (filters.from && filters.to && filters.from > filters.to) {
      notifyToast('error', 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.')
      return
    }
    setAppliedFilters(filters)
  }

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }))
  }

  function changeTimeFrame(timeFrame) {
    const now = new Date()
    const defaultTimeValue = timeFrame === 'day'
      ? '7'
      : timeFrame === 'month'
        ? String(now.getMonth() + 1)
        : timeFrame === 'quarter'
          ? String(Math.floor(now.getMonth() / 3) + 1)
          : ''
    setFilters((current) => ({
      ...current,
      timeFrame,
      timeValue: defaultTimeValue,
      years: String(now.getFullYear()),
    }))
  }

  function retryReports() {
    setReloadKey((key) => key + 1)
  }

  return (
    <section className="resource-page reports-page">
      <div className="page-heading">
        <div>
          <h1>Báo cáo</h1>
          <p className="page-description">Thống kê người dùng, thiết bị, Task và yêu cầu theo quyền truy cập của bạn.</p>
        </div>
        <div className="reports-page__heading-actions">
          <FilterPanelToggle panel={filterPanel} />
          <button className="button button--secondary" disabled={loading} onClick={retryReports} type="button"><RefreshCw size={14} /> Tải lại</button>
        </div>
      </div>
      <FilterPanel panel={filterPanel}>
        <form className="filter-grid reports-filter" onSubmit={applyFilters}>
          <label>Khoảng thời gian
            <select onChange={(event) => changeTimeFrame(event.target.value)} value={filters.timeFrame}>
              {timeFrames.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {filters.timeFrame !== 'all' && (
            <>
              {filters.timeFrame !== 'year' && (
                <label>{filters.timeFrame === 'day' ? 'Số ngày gần đây' : filters.timeFrame === 'month' ? 'Tháng' : 'Quý'}
                  <select onChange={(event) => updateFilter('timeValue', event.target.value)} value={filters.timeValue}>
                    {(filters.timeFrame === 'day'
                      ? Array.from({ length: 12 }, (_, index) => [String((index + 1) * 7), `${(index + 1) * 7} ngày`])
                      : filters.timeFrame === 'month'
                        ? Array.from({ length: 12 }, (_, index) => [String(index + 1), new Intl.DateTimeFormat('vi-VN', { month: 'long' }).format(new Date(2020, index, 1))])
                        : Array.from({ length: 4 }, (_, index) => [String(index + 1), `Quý ${index + 1}`])
                    ).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              )}
              {filters.timeFrame !== 'day' && (
                <label>Năm
                  <input max={CURRENT_YEAR} min="2020" onChange={(event) => updateFilter('years', event.target.value)} type="number" value={filters.years} />
                </label>
              )}
            </>
          )}
          <label>Từ ngày
            <input onChange={(event) => updateFilter('from', event.target.value)} type="date" value={filters.from} />
          </label>
          <label>Đến ngày
            <input onChange={(event) => updateFilter('to', event.target.value)} type="date" value={filters.to} />
          </label>
          {canChooseScope && canViewTasks && (
            <label>Phạm vi dữ liệu
              <select onChange={(event) => updateFilter('scope', event.target.value)} value={filters.scope}>
                <option value="all">Toàn hệ thống</option>
                <option value="me">Của tôi</option>
              </select>
            </label>
          )}
          {role.id === 'technician' && <p className="reports-filter__hint">Task và thiết bị được giới hạn theo phạm vi được phân công.</p>}
          <div className="filter-grid__actions">
            <button className="button button--primary" type="submit">Xem báo cáo</button>
          </div>
        </form>
      </FilterPanel>
      <div className="reports-grid">
        <ReportBreakdown
          error={errors.devices?.message}
          loading={loading}
          rows={deviceRows}
          summary={`Tổng ${deviceStats?.total ?? 0} thiết bị`}
          title="Thiết bị theo trạng thái"
        />
        <ReportBreakdown
          error={errors.devices?.message}
          loading={loading}
          rows={brokenDeviceRows}
          summary="Số lần chuyển sang trạng thái hỏng trong khoảng thời gian đã chọn"
          title="Top thiết bị hư hỏng"
        />
        {canViewTasks && (
          <ReportBreakdown
            error={errors.tasks?.message}
            loading={loading}
            rows={taskRows}
            summary={`Tổng ${taskStats?.total ?? 0} Task`}
            title="Task theo trạng thái"
          />
        )}
        {['admin', 'manager'].includes(role.id) && (
          <ReportBreakdown
            error={errors.tickets?.message}
            loading={loading}
            rows={ticketRows}
            summary={`Tổng ${ticketStats?.total?.total ?? 0} · Xác nhận ${ticketStats?.confirmed?.total ?? 0} · Đã xử lý ${ticketStats?.resolved?.total ?? 0}`}
            title="Yêu cầu theo mức ưu tiên"
          />
        )}
        {canViewUsers && (
          <ReportBreakdown
            error={errors.users?.message}
            loading={loading}
            rows={userRows}
            summary={`Tổng ${userStats?.user?.total ?? 0} · Đang hoạt động ${userStats?.active?.total ?? 0} · Ngừng hoạt động ${userStats?.inactive?.total ?? 0}`}
            title="Người dùng theo vai trò"
          />
        )}
      </div>
    </section>
  )
}
