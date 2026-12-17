import { Link, useParams } from 'react-router-dom'
import { useApi } from '../../../hooks/useApi.js'
import { formatDate } from '../../../utils/formatters.js'

export default function EmployeeDetailPage({ role }) {
  const { employeeId } = useParams()
  const { data: employee, loading, error, reload } = useApi(`/employees/${encodeURIComponent(employeeId)}`)

  if (loading) return <section className="resource-page"><p className="api-table-state">Đang tải hồ sơ nhân viên...</p></section>
  if (error) {
    return (
      <section className="resource-page">
        <div className="api-feedback api-feedback--error" role="alert">Không thể tải hồ sơ nhân viên.</div>
        <button className="button button--secondary" onClick={reload} type="button">Thử tải lại</button>
      </section>
    )
  }
  if (!employee) return <section className="resource-page"><p className="api-table-state">Không tìm thấy hồ sơ nhân viên.</p></section>

  const details = [
    ['Mã hồ sơ nhân viên', employee.id],
    ['Mã người dùng', employee.user?.username],
    ['Họ và tên', employee.user?.fullName],
    ['Phòng ban', [employee.department?.code, employee.department?.name].filter(Boolean).join(' — ')],
    ['Chức vụ', employee.position],
    ['Ngày bắt đầu', formatDate(employee.startDate)],
    ['Ngày kết thúc', employee.endDate ? formatDate(employee.endDate) : 'Đang công tác'],
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>Hồ sơ nhân viên {employee.user?.username ? `— ${employee.user.username}` : `#${employee.id}`}</h1></div>
        <div className="row-actions">
          {employee.user?.id != null && <Link className="button button--secondary" to={`/${role.id}/users/${employee.user.id}`}>Tài khoản người dùng</Link>}
          <Link className="button button--secondary" to={`/${role.id}/audits`}>Quay lại lịch sử thao tác</Link>
        </div>
      </div>
      <section className="panel">
        <div className="panel__header"><div><h2>Thông tin hồ sơ làm việc</h2></div></div>
        <dl className="detail-grid">
          {details.map(([label, value]) => (
            <div className="detail-field" key={label}>
              <dt>{label}</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
        </dl>
      </section>
    </section>
  )
}
