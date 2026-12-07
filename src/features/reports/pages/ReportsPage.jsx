import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import {
  getReportDevices,
  getReportInventory,
  getReportJobs,
  getReportUsers,
} from '../../../services/api/reports.js'
import { notifyRequestError } from '../../../services/feedback/toast.js'
import './ReportsPage.css'

const stageLabels = {
  todo: 'Chờ thực hiện',
  in_progress: 'Đang thực hiện',
  done: 'Hoàn thành',
  cancelled: 'Đã hủy',
  pass: 'Đạt',
  fail: 'Không đạt',
}

const stateLabels = {
  available: 'Sẵn sàng',
  in_use: 'Đang dùng',
  broken: 'Hỏng',
  under_maintenance: 'Đang bảo trì',
  awaiting_parts: 'Chờ linh kiện',
  testing: 'Đang nghiệm thu',
  awaiting_disposed: 'Chờ thanh lý',
  disposed: 'Đã thanh lý',
}

function formatMoney(value) {
  return new Intl.NumberFormat('vi-VN').format(value ?? 0)
}

function Entries({ data }) {
  const entries = Object.entries(data ?? {})
  if (!entries.length) return <p className="report-empty">Chưa có dữ liệu.</p>
  return (
    <ul className="report-list">
      {entries.map(([key, value]) => (
        <li key={key}><span>{stageLabels[key] ?? stateLabels[key] ?? key}</span><strong>{value}</strong></li>
      ))}
    </ul>
  )
}

export default function ReportsPage() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [snapshot, setSnapshot] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([
      getReportUsers(),
      getReportJobs(from || undefined, to || undefined),
      getReportDevices(from || undefined, to || undefined),
      getReportInventory(from || undefined, to || undefined),
    ])
      .then(([users, jobs, devices, inventory]) => {
        if (!active) return
        setSnapshot({ users, jobs, devices, inventory })
        setError(null)
      })
      .catch((requestError) => {
        if (!active) return
        notifyRequestError(requestError)
        setError(requestError)
      })
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [from, to, reloadKey])

  const { users, jobs, devices, inventory } = snapshot ?? {}

  return (
    <div className="report-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">BÁO CÁO / THỐNG KÊ</p>
          <h1>Báo cáo</h1>
          <p className="page-description">4 dòng trong sheet bản mới: người dùng, vật tư, công việc, thiết bị.</p>
        </div>
        <button className="button button--secondary" onClick={() => setReloadKey((key) => key + 1)} type="button">
          <RefreshCw size={13} /> Tải lại
        </button>
      </section>

      <section className="panel report-filter">
        <label>Từ ngày <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label>Đến ngày <input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        <p>Để trống là tính tất cả. Lọc ngày chỉ áp dụng cho công việc, thiết bị, vật tư; người dùng không lọc theo ngày.</p>
      </section>

      {error && <div className="api-feedback api-feedback--error" role="status">Không thể tải báo cáo. Vui lòng thử lại sau.</div>}
      {loading && <p className="report-state">Đang tải báo cáo...</p>}

      {snapshot && (
        <>
          <section className="panel">
            <h2>Dòng 25 — Người dùng</h2>
            <p>Tổng: <strong>{users.totalUsers}</strong> — Đang hoạt động: <strong>{users.activeUsers}</strong></p>
            <Entries data={users.usersByRole} />
          </section>

          <section className="panel">
            <h2>Dòng 27 — Công việc</h2>
            <p>Công việc được giao: <strong>{jobs.totalAssignedTasks}</strong> — Tổng yêu cầu: <strong>{jobs.totalTickets}</strong></p>
            <h3>Công việc theo trạng thái</h3>
            <Entries data={jobs.tasksByStage} />
            <h3>Yêu cầu theo mức ưu tiên</h3>
            <Entries data={jobs.ticketsByPriority} />
            <h3>Yêu cầu theo xác nhận / xử lý</h3>
            <ul className="report-list">
              <li><span>Đã xác nhận</span><strong>{jobs.ticketsByConfirmResolve.confirmed}</strong></li>
              <li><span>Chưa xác nhận</span><strong>{jobs.ticketsByConfirmResolve.unconfirmed}</strong></li>
              <li><span>Đã xử lý</span><strong>{jobs.ticketsByConfirmResolve.resolved}</strong></li>
              <li><span>Chưa xử lý</span><strong>{jobs.ticketsByConfirmResolve.unresolved}</strong></li>
            </ul>
            <p>Kỹ thuật viên đạt nhiều nhất: <strong>{jobs.topPassTechnician?.fullname ?? 'Chưa có dữ liệu'}</strong></p>
            <p>Kỹ thuật viên không đạt nhiều nhất: <strong>{jobs.topFailTechnician?.fullname ?? 'Chưa có dữ liệu'}</strong></p>
            <p>Thiết bị nhiều yêu cầu nhất: <strong>{jobs.topDeviceByTickets ? `${jobs.topDeviceByTickets.deviceCode} — ${jobs.topDeviceByTickets.ticketCount} yêu cầu` : 'Chưa có dữ liệu'}</strong></p>
          </section>

          <section className="panel">
            <h2>Dòng 28 — Thiết bị</h2>
            <p>Tổng: <strong>{devices.totalDevices}</strong> — Nhập về trong kỳ: <strong>{devices.importedDevices}</strong></p>
            <h3>Thiết bị theo trạng thái</h3>
            <Entries data={devices.devicesByState} />
            <h3>Thiết bị hỏng nhiều nhất</h3>
            {devices.topBrokenDevices.length
              ? <ul className="report-list">{devices.topBrokenDevices.map((item) => (
                <li key={item.deviceId}><span>{item.deviceCode} — {item.deviceModel}</span><strong>{item.ticketCount} yêu cầu</strong></li>
              ))}</ul>
              : <p className="report-empty">Chưa có dữ liệu.</p>}
          </section>

          <section className="panel">
            <h2>Dòng 26 — Vật tư</h2>
            <p>Tổng giá trị đã nhập: <strong>{formatMoney(inventory.totalImportedValue)} đ</strong></p>
            <p>Tổng giá trị đã dùng: <strong>{formatMoney(inventory.totalUsedValue)} đ</strong></p>
            <h3>Top theo giá trị nhập</h3>
            {inventory.topImportedItems.length
              ? <ul className="report-list">{inventory.topImportedItems.map((item) => (
                <li key={item.itemId}><span>{item.itemName} ({item.itemCode})</span><strong>{formatMoney(item.totalValue)} đ</strong></li>
              ))}</ul>
              : <p className="report-empty">Chưa có lô hàng nào.</p>}
            <h3>Top theo lượng đã dùng</h3>
            {inventory.topUsedItems.length
              ? <ul className="report-list">{inventory.topUsedItems.map((item) => (
                <li key={item.itemId}><span>{item.itemName} ({item.itemCode})</span><strong>{item.totalQuantity} — {formatMoney(item.totalValue)} đ</strong></li>
              ))}</ul>
              : <p className="report-empty">Chưa có vật tư nào được dùng.</p>}
          </section>
        </>
      )}
    </div>
  )
}