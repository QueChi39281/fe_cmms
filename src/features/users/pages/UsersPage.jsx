import { useMemo, useRef, useState } from 'react'
import { Download, Plus, PowerOff, Upload, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { createUser, deactivateUser, getUsers, updateUserRole } from '../../../services/api/users.js'

const roleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Người dùng thiết bị',
  TECHNICIAN: 'Kỹ thuật viên',
}

const initialFilters = { search: '', roleCode: '' }

function formatDate(value, includeTime = false) {
  if (!value) return '—'
  if (value === 'Missing') return 'Chưa cập nhật'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat('vi-VN', includeTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' }).format(parsed)
}

export default function UsersPage({ role }) {
  const { user: currentUser } = useAuth()
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [templateLoading, setTemplateLoading] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [importProgress, setImportProgress] = useState('')
  const [dialogFeedback, setDialogFeedback] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const importInput = useRef(null)
  const canManage = role.id === 'admin' || role.id === 'manager'

  const listUrl = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' })
    Object.entries(appliedFilters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    return `/users?${params}`
  }, [appliedFilters, page])
  const { data, loading, error, reload } = useApi(listUrl)
  const rows = data?.items ?? []

  async function handleRoleChange(account, roleCode) {
    if (Number(account.id) === Number(currentUser?.id) || account.role?.code === roleCode) return
    setFeedback(null)
    try {
      await updateUserRole(account.id, roleCode)
      setFeedback({ type: 'success', text: `Đã cập nhật vai trò cho ${account.fullname}.` })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    }
  }

  async function handleDeactivate(account) {
    if (Number(account.id) === Number(currentUser?.id)) return
    if (!window.confirm(`Bạn có chắc chắn muốn vô hiệu hóa tài khoản ${account.username} không?`)) return
    setFeedback(null)
    try {
      await deactivateUser(account.id)
      setFeedback({ type: 'success', text: `Đã vô hiệu hóa tài khoản ${account.username}.` })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    }
  }

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setSubmitting(true)
    setFeedback(null)
    try {
      await createUser({
        username: String(formData.get('username')).trim(),
        password: formData.get('password'),
        email: String(formData.get('email')).trim(),
        roleCode: formData.get('roleCode'),
        fullname: String(formData.get('fullname')).trim(),
        dob: formData.get('dob'),
        phone: String(formData.get('phone')).trim(),
      })
      form.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã tạo tài khoản người dùng.' })
      setPage(1)
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleImportFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setImporting(true)
    setImportProgress('Đang đọc file Excel...')
    setFeedback(null)
    try {
      const { readUserImport } = await import('../utils/userExcel.js')
      const importedRows = await readUserImport(file)
      let created = 0
      const failures = []

      for (let index = 0; index < importedRows.length; index += 1) {
        const row = importedRows[index]
        setImportProgress(`Đang nhập ${index + 1}/${importedRows.length} dòng...`)
        if (row.errors.length) {
          failures.push(`Dòng ${row.rowNumber} (${row.username || 'chưa có tên đăng nhập'}): ${row.errors.join(', ')}.`)
          continue
        }
        try {
          await createUser(row.payload)
          created += 1
        } catch (requestError) {
          failures.push(`Dòng ${row.rowNumber} (${row.username}): ${requestError.message}`)
        }
      }

      setFeedback({
        type: failures.length ? 'error' : 'success',
        text: `Đã nhập ${created}/${importedRows.length} người dùng.${failures.length ? ` Có ${failures.length} dòng không nhập được.` : ''}`,
        errors: failures.slice(0, 8),
        remainingErrors: Math.max(0, failures.length - 8),
      })
      if (created > 0) {
        if (page === 1) reload()
        else setPage(1)
      }
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setImporting(false)
      setImportProgress('')
      setShowImportDialog(false)
    }
  }

  async function handleExport() {
    setExporting(true)
    setFeedback(null)
    try {
      const params = new URLSearchParams({ page: '1', limit: '100' })
      Object.entries(appliedFilters).forEach(([key, value]) => {
        if (value) params.set(key, value)
      })
      const users = []
      let total = 0
      do {
        const result = await getUsers(`?${params}`)
        if (!Array.isArray(result?.items)) throw new Error('Dữ liệu người dùng trả về không đúng định dạng.')
        users.push(...result.items)
        total = result.total
        if (!result.items.length && users.length < total) {
          throw new Error('Không thể tải đủ dữ liệu người dùng để xuất Excel.')
        }
        params.set('page', String(Number(params.get('page')) + 1))
      } while (users.length < total)

      const { downloadUserExport } = await import('../utils/userExcel.js')
      await downloadUserExport(users, roleLabels)
      setFeedback({ type: 'success', text: `Đã xuất ${users.length} người dùng ra Excel.` })
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setExporting(false)
    }
  }

  async function handleDownloadTemplate() {
    setTemplateLoading(true)
    setDialogFeedback(null)
    try {
      const { downloadUserTemplate } = await import('../utils/userExcel.js')
      await downloadUserTemplate()
      setDialogFeedback({ type: 'success', text: 'Đã tải file mẫu nhập người dùng.' })
    } catch (requestError) {
      setDialogFeedback({ type: 'error', text: requestError.message })
    } finally {
      setTemplateLoading(false)
    }
  }

  function closeImportDialog() {
    if (importing) return
    setShowImportDialog(false)
    setDialogFeedback(null)
  }

  function applyFilters(event) {
    event.preventDefault()
    setPage(1)
    setAppliedFilters({ ...filters })
  }

  function clearFilters() {
    setFilters(initialFilters)
    setAppliedFilters(initialFilters)
    setPage(1)
  }

  const columns = [
    { key: 'fullname', label: 'Họ và tên', sortable: true, render: (account) => account.fullname === 'No name' ? 'Chưa cập nhật' : account.fullname },
    { key: 'username', label: 'Tên đăng nhập', sortable: true, render: (account) => <Link className="device-code-link" to={`/${role.id}/users/${account.id}`}>{account.username}</Link> },
    { key: 'email', label: 'Email', sortable: true },
    { key: 'role', label: 'Vai trò', sortable: true, sortValue: (account) => roleLabels[account.role?.code] ?? account.role?.name, render: (account) => roleLabels[account.role?.code] ?? account.role?.name ?? '—' },
    { key: 'dob', label: 'Ngày sinh', sortable: true, sortValue: (account) => new Date(account.dob).getTime(), render: (account) => formatDate(account.dob) },
    { key: 'phone', label: 'Số điện thoại', sortable: true, render: (account) => account.phone === 'Missing' ? 'Chưa cập nhật' : account.phone },
    {
      key: 'isActive',
      label: 'Trạng thái',
      sortable: true,
      sortValue: (account) => Number(account.isActive),
      render: (account) => (
        <div className="user-status-cell">
          <span className={`status-label ${account.isActive ? 'status-label--green' : ''}`}>{account.isActive ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}</span>
          {role.id === 'admin' && account.isActive && Number(account.id) !== Number(currentUser?.id) && (
            <button
              aria-label={`Vô hiệu hóa tài khoản ${account.username}`}
              className="user-status-action"
              onClick={() => handleDeactivate(account)}
              title="Vô hiệu hóa tài khoản"
              type="button"
            >
              <PowerOff aria-hidden="true" size={14} />
            </button>
          )}
        </div>
      ),
    },
    { key: 'createdAt', label: 'Ngày tạo', sortable: true, sortValue: (account) => new Date(account.createdAt).getTime(), render: (account) => formatDate(account.createdAt, true) },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label}</p><h1>Người dùng</h1><p className="page-description">Quản lý tài khoản và vai trò được cấp trong hệ thống.</p></div>
        <div className="row-actions users-toolbar">
          <button className="button button--secondary" disabled={exporting || importing} onClick={handleExport} type="button"><Download size={15} />{exporting ? 'Đang xuất...' : 'Xuất Excel'}</button>
          {canManage && (
            <>
              <button className="button button--secondary" disabled={importing} onClick={() => { setDialogFeedback(null); setShowImportDialog(true) }} type="button"><Upload size={15} />Nhập Excel</button>
              <button className="button button--primary" disabled={importing} onClick={() => setShowForm((visible) => !visible)} type="button"><Plus size={16} /> Tạo người dùng</button>
            </>
          )}
        </div>
      </div>
      {showImportDialog && canManage && (
        <div className="reference-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) closeImportDialog() }} role="presentation">
          <section aria-labelledby="user-import-title" aria-modal="true" className="reference-modal users-import-modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="reference-modal__header">
              <h2 id="user-import-title">Nhập người dùng từ Excel</h2>
              <button aria-label="Đóng cửa sổ" className="reference-modal__close" disabled={importing} onClick={closeImportDialog} type="button"><X size={18} /></button>
            </div>
            <p className="page-description">Tải file mẫu trước khi nhập. File có chứa mật khẩu người dùng, hãy lưu trữ an toàn.</p>
            <div className="users-import-modal__actions">
              <button className="button button--secondary" disabled={templateLoading || importing} onClick={handleDownloadTemplate} type="button"><Download size={15} />{templateLoading ? 'Đang tạo file mẫu...' : 'Tải file mẫu'}</button>
              <button className="button button--primary" disabled={templateLoading || importing} onClick={() => importInput.current?.click()} type="button"><Upload size={15} />Chọn file Excel</button>
              <input accept=".xlsx" hidden onChange={handleImportFile} ref={importInput} type="file" />
            </div>
            {importProgress && <p className="page-description" role="status">{importProgress}</p>}
            {dialogFeedback && <p className={`api-feedback api-feedback--${dialogFeedback.type}`} role={dialogFeedback.type === 'error' ? 'alert' : 'status'}>{dialogFeedback.text}</p>}
            <div className="users-import-modal__footer">
              <button className="button button--secondary" disabled={importing} onClick={closeImportDialog} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}
      {showForm && canManage && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Tạo tài khoản</h2>
          <label>Họ và tên<input autoComplete="name" name="fullname" required /></label>
          <label>Tên đăng nhập<input autoComplete="username" minLength="3" maxLength="32" name="username" pattern="[A-Za-z0-9_.]+" required /></label>
          <label>Email<input autoComplete="email" name="email" required type="email" /></label>
          <label>Mật khẩu<input autoComplete="new-password" minLength="8" maxLength="72" name="password" required type="password" /></label>
          <label>Vai trò<select defaultValue="EMPLOYEE" name="roleCode">{Object.entries(roleLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
          <label>Ngày sinh<input name="dob" required type="date" /></label>
          <label>Số điện thoại<input autoComplete="tel" name="phone" required /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo người dùng'}</button>
            <button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      <form className="filter-grid users-filter-grid" onSubmit={applyFilters}>
        <label>Tìm kiếm (tên đăng nhập, họ tên, email)<input onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} value={filters.search} /></label>
        <label>Vai trò<select onChange={(event) => setFilters((current) => ({ ...current, roleCode: event.target.value }))} value={filters.roleCode}><option value="">Tất cả vai trò</option>{Object.entries(roleLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
        <div className="filter-grid__actions">
          <button className="button button--primary" type="submit">Lọc người dùng</button>
          <button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button>
        </div>
      </form>
      {feedback && (
        <div className={`api-feedback api-feedback--${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          <p>{feedback.text}</p>
          {feedback.errors?.length > 0 && <ul>{feedback.errors.map((message) => <li key={message}>{message}</li>)}</ul>}
          {feedback.remainingErrors > 0 && <p>Còn {feedback.remainingErrors} lỗi khác chưa hiển thị.</p>}
        </div>
      )}
      <ApiTable
        actions={role.id === 'admin' ? (account) => (
          <div className="row-actions">
            <select
              aria-label={`Vai trò của ${account.fullname}`}
              className="inline-select"
              disabled={Number(account.id) === Number(currentUser?.id)}
              onChange={(event) => handleRoleChange(account, event.target.value)}
              value={account.role?.code}
            >
              {Object.entries(roleLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </div>
        ) : undefined}
        columns={columns}
        error={error}
        loading={loading}
        onRetry={reload}
        rows={rows}
      />
      {data && !error && (
        <div className="pagination-bar">
          <span>Hiển thị {rows.length ? (page - 1) * data.limit + 1 : 0}–{(page - 1) * data.limit + rows.length} / {data.total} người dùng</span>
          <div className="pagination-bar__actions">
            <button className="button button--secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)} type="button">Trước</button>
            <span>Trang {data.page} / {Math.max(1, Math.ceil(data.total / data.limit))}</span>
            <button className="button button--secondary" disabled={page >= Math.ceil(data.total / data.limit) || loading} onClick={() => setPage((current) => current + 1)} type="button">Sau</button>
          </div>
        </div>
      )}
    </section>
  )
}
