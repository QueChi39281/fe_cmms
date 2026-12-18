import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { formatDate } from '../../../utils/formatters.js'
import './AuditLogsPage.css'

const pageSize = 20

const severityLabels = {
  info: 'Thông tin',
  warning: 'Cảnh báo',
  critical: 'Nghiêm trọng',
}

const actionLabels = {
  create: 'Tạo',
  update: 'Cập nhật',
  'change role': 'Đổi vai trò',
  deactivate: 'Vô hiệu hóa',
  activate: 'Kích hoạt',
  end: 'Kết thúc công tác',
}

const roleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Người dùng thiết bị',
  TECHNICIAN: 'Kỹ thuật viên',
}

function displayChangeValue(value) {
  if (value === null || value === undefined) return 'Trống'
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  return String(value)
}

function AuditDetails({ audit, roleId, onClose }) {
  const actor = audit.actor
  const entity = audit.entity
  const changes = Array.isArray(audit.changes) ? audit.changes : []
  const moduleEntity = [audit.module, entity?.type].filter(Boolean).join('/')

  return (
    <div className="reference-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose() }} role="presentation">
      <section aria-labelledby="audit-details-title" aria-modal="true" className="reference-modal audit-details-modal" onClick={(event) => event.stopPropagation()} role="dialog">
        <div className="reference-modal__header">
          <h2 id="audit-details-title">Chi tiết lịch sử thao tác</h2>
          <button aria-label="Đóng cửa sổ" className="reference-modal__close" onClick={onClose} type="button"><X size={18} /></button>
        </div>
        <dl className="audit-details-grid">
          <div><dt>Tóm tắt</dt><dd>{audit.summary || '—'}</dd></div>
          <div><dt>Nguồn</dt><dd>{audit.source || '—'}</dd></div>
          <div><dt>Thao tác</dt><dd>{actionLabels[audit.action] ?? audit.action ?? '—'}</dd></div>
          <div><dt>Mức độ</dt><dd>{severityLabels[audit.severity] ?? audit.severity ?? '—'}</dd></div>
          <div><dt>Người thực hiện</dt><dd>{actor ? [actor.code, roleLabels[actor.role] ?? actor.role].filter(Boolean).join(' · ') : ''}</dd></div>
          <div>
            <dt>Tài khoản người dùng</dt>
            <dd>{actor?.id != null && <Link to={`/${roleId}/users/${encodeURIComponent(actor.id)}`}>ID {actor.id}</Link>}</dd>
          </div>
          <div>
            <dt>Hồ sơ nhân viên</dt>
            <dd>{actor?.employeeId != null && <Link to={`/${roleId}/workforce/employees/${encodeURIComponent(actor.employeeId)}`}>ID {actor.employeeId}</Link>}</dd>
          </div>
          <div><dt>Thời điểm</dt><dd>{formatDate(audit.occurredAt)}</dd></div>
          <div><dt>Module/Entity</dt><dd>{moduleEntity || '—'}</dd></div>
          <div><dt>ID bản ghi</dt><dd>{entity?.id ?? '—'}</dd></div>
          <div><dt>Nhãn</dt><dd>{entity?.label ?? '—'}</dd></div>
          <div className="audit-details-grid__changes">
            <dt>Thay đổi</dt>
            <dd>
              {changes.map((change, index) => (
                <div className="audit-change" key={`${change.field ?? 'field'}-${index}`}>
                  <strong>{change.field || 'Trường dữ liệu'}</strong>
                  <span>{displayChangeValue(change.old)}</span>
                  <span aria-hidden="true" className="audit-change__arrow">→</span>
                  <span>{displayChangeValue(change.new)}</span>
                </div>
              ))}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  )
}

export default function AuditLogsPage({ role }) {
  const [page, setPage] = useState(1)
  const [selectedAudit, setSelectedAudit] = useState(null)
  const query = useMemo(() => new URLSearchParams({
    page: String(page),
    limit: String(pageSize),
  }).toString(), [page])
  const { data, loading, error, reload } = useApi(`/audits?${query}`)
  const validResponse = Boolean(data && Array.isArray(data.items) && Number.isFinite(Number(data.total)))
  const responseError = data && !validResponse
    ? new Error('Dữ liệu lịch sử thao tác trả về không đúng định dạng.')
    : error
  const rows = validResponse ? data.items : []
  const total = validResponse ? Number(data.total) : 0
  const lastPage = Math.max(1, Math.ceil(total / pageSize))
  const columns = useMemo(() => [
    { key: 'summary', label: 'Tóm tắt', sticky: true, render: (audit) => audit.summary || '—' },
    { key: 'action', label: 'Thao tác', render: (audit) => actionLabels[audit.action] ?? audit.action ?? '—' },
    { key: 'source', label: 'Nguồn', render: (audit) => audit.source || '—' },
    {
      key: 'severity',
      label: 'Mức độ',
      render: (audit) => (
        <span className={`audit-severity audit-severity--${audit.severity ?? 'unknown'}`}>
          {severityLabels[audit.severity] ?? audit.severity ?? '—'}
        </span>
      ),
    },
    {
      key: 'actor',
      label: 'Người thực hiện',
      render: (audit) => audit.actor
        ? [audit.actor.code, roleLabels[audit.actor.role] ?? audit.actor.role].filter(Boolean).join(' · ')
        : '',
    },
  ], [])

  return (
    <section className="resource-page audit-logs-page">
      <div className="page-heading">
        <div><h1>Lịch sử thao tác</h1><p className="page-description">Theo dõi các thao tác đã được ghi nhận trong hệ thống.</p></div>
      </div>
      <ApiTable
        actions={(audit) => <button className="button button--secondary" onClick={() => setSelectedAudit(audit)} type="button">Xem chi tiết</button>}
        columns={columns}
        error={responseError}
        loading={loading}
        onRetry={reload}
        rows={rows}
      />
      {validResponse && !error && (
        <div className="pagination-bar">
          <span>{total} kết quả</span>
          <div className="pagination-bar__actions">
            <button className="button button--secondary" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Trước</button>
            <span>Trang {Number(data.page) || page} / {lastPage}</span>
            <button className="button button--secondary" disabled={loading || page >= lastPage} onClick={() => setPage((value) => value + 1)} type="button">Sau</button>
          </div>
        </div>
      )}
      {selectedAudit && <AuditDetails audit={selectedAudit} onClose={() => setSelectedAudit(null)} roleId={role.id} />}
    </section>
  )
}
