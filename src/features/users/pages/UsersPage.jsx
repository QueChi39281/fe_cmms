import { useMemo, useRef, useState } from 'react'
import { CalendarDays, Download, Plus, Power, PowerOff, Upload, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import ClearableFilter from '../../../components/forms/ClearableFilter.jsx'
import FilterPanel, { FilterPanelToggle } from '../../../components/forms/FilterPanel.jsx'
import useFilterPanel from '../../../components/forms/useFilterPanel.js'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { activateUser, createUser, deactivateUser, getUsers, updateUserRole } from '../../../services/api/users.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { formatDate } from '../../../utils/formatters.js'
import './UsersPage.css'

const roleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Người dùng thiết bị',
  TECHNICIAN: 'Kỹ thuật viên',
}

const initialFilters = { search: '', roleCode: '' }

function formatDobInput(digits) {
  if (digits.length === 8) return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
  return digits
}

function dateToInputValue(date) {
  return getDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

function getDobBounds() {
  const today = new Date()
  const earliest = new Date(today.getFullYear() - 100, today.getMonth(), today.getDate())
  return { min: dateToInputValue(earliest), max: dateToInputValue(today) }
}

function getDateKey(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function getDobError(value) {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  if (digits.length !== 8) return 'Nhập đủ 8 chữ số ngày sinh theo định dạng DDMMYYYY.'

  const day = Number(digits.slice(0, 2))
  const month = Number(digits.slice(2, 4))
  const year = Number(digits.slice(4))
  const dob = new Date(0)
  dob.setHours(0, 0, 0, 0)
  dob.setFullYear(year, month - 1, day)

  if (dob.getFullYear() !== year || dob.getMonth() !== month - 1 || dob.getDate() !== day) {
    return 'Ngày sinh không hợp lệ.'
  }

  const now = new Date()
  const todayKey = getDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())
  const earliest = new Date(now.getFullYear() - 100, now.getMonth(), now.getDate())
  const earliestKey = getDateKey(earliest.getFullYear(), earliest.getMonth() + 1, earliest.getDate())
  const dobKey = getDateKey(year, month, day)
  if (dobKey > todayKey) return 'Ngày sinh không được ở tương lai.'
  if (dobKey < earliestKey) return 'Ngày sinh không được trước 100 năm.'
  return ''
}

function dobToIso(value) {
  const digits = value.replace(/\D/g, '')
  return `${digits.slice(4)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`
}

export default function UsersPage({ role }) {
  const filterPanel = useFilterPanel()
  const { user: currentUser } = useAuth()
  const [filters, setFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const [dobDigits, setDobDigits] = useState('')
  const [dobEditing, setDobEditing] = useState(false)
  const [phoneInput, setPhoneInput] = useState('')
  const dobTextInput = useRef(null)
  const dobPickerInput = useRef(null)
  const [submitting, setSubmitting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [templateLoading, setTemplateLoading] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [importProgress, setImportProgress] = useState('')
  const [importFile, setImportFile] = useState(null)
  const [pendingStatusChange, setPendingStatusChange] = useState(null)
  const [statusChangeSubmitting, setStatusChangeSubmitting] = useState(false)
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
    try {
      await updateUserRole(account.id, roleCode)
      notifyToast('success', `Đã cập nhật vai trò cho ${account.fullname}.`)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    }
  }

  function openStatusChangeDialog(account) {
    if (Number(account.id) === Number(currentUser?.id)) return
    setPendingStatusChange(account)
  }

  function closeStatusChangeDialog() {
    if (statusChangeSubmitting) return
    setPendingStatusChange(null)
  }

  async function confirmStatusChange() {
    if (!pendingStatusChange) return
    const account = pendingStatusChange
    const action = account.isActive ? 'khóa' : 'mở khóa'
    setStatusChangeSubmitting(true)
    try {
      if (account.isActive) await deactivateUser(account.id)
      else await activateUser(account.id)
      notifyToast('success', `Đã ${action} tài khoản ${account.username}.`)
      setPendingStatusChange(null)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setStatusChangeSubmitting(false)
    }
  }

  async function handleCreate(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const dob = String(formData.get('dob'))
    const dobError = getDobError(dob)
    const dobField = form.elements.namedItem('dob')
    dobField.setCustomValidity(dobError)
    if (dobError) {
      dobField.reportValidity()
      return
    }

    setSubmitting(true)
    try {
      await createUser({
        username: String(formData.get('username')).trim(),
        email: String(formData.get('email')).trim(),
        roleCode: formData.get('roleCode'),
        fullname: String(formData.get('fullname')).trim(),
        dob: dobToIso(dob),
        phone: String(formData.get('phone')).trim(),
      })
      form.reset()
      setDobDigits('')
      setDobEditing(false)
      setPhoneInput('')
      setShowForm(false)
      notifyToast('success', 'Đã tạo tài khoản người dùng.')
      setPage(1)
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  function handleDobInputChange(event) {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 8)
    setDobDigits(digits)
    event.target.setCustomValidity(getDobError(digits))
  }

  function handleDobPickerChange(event) {
    const [year, month, day] = event.target.value.split('-')
    const digits = year && month && day ? `${day}${month}${year}` : ''
    setDobDigits(digits)
    setDobEditing(false)
    dobTextInput.current?.setCustomValidity(getDobError(digits))
  }

  function openDobPicker() {
    const picker = dobPickerInput.current
    if (typeof picker?.showPicker === 'function') picker.showPicker()
    else picker?.click()
  }

  function handleImportFileChange(event) {
    const file = event.currentTarget.files?.[0] ?? null
    event.currentTarget.value = ''
    if (!file) return
    setImportFile(file)
  }

  async function handleImportUsers() {
    if (!importFile || importing) return
    setImporting(true)
    setImportProgress('Đang đọc file Excel...')
    try {
      const { readUserImport } = await import('../utils/userExcel.js')
      const importedRows = await readUserImport(importFile)
      let created = 0
      const failures = []

      for (let index = 0; index < importedRows.length; index += 1) {
        const row = importedRows[index]
        setImportProgress(`Đang nhập ${index + 1}/${importedRows.length} dòng...`)
        if (row.errors.length) {
          failures.push(`Dòng ${row.rowNumber} (${row.employeeCode || 'chưa có mã nhân viên'}): ${row.errors.join(', ')}.`)
          continue
        }
        try {
          await createUser(row.payload)
          created += 1
        } catch (requestError) {
          failures.push(`Dòng ${row.rowNumber} (${row.employeeCode}): ${requestError.message}`)
        }
      }

      const summary = `Đã nhập ${created}/${importedRows.length} người dùng.${failures.length ? ` Có ${failures.length} dòng không nhập được.` : ''}`
      const details = failures.length ? `\n${failures.slice(0, 5).join('\n')}` : ''
      notifyToast(failures.length ? 'error' : 'success', `${summary}${details}`)
      if (created > 0) {
        if (page === 1) reload()
        else setPage(1)
      }
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setImporting(false)
      setImportProgress('')
      setShowImportDialog(false)
      setImportFile(null)
    }
  }

  async function handleExport() {
    setExporting(true)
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
      notifyToast('success', `Đã xuất ${users.length} người dùng ra Excel.`)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setExporting(false)
    }
  }

  async function handleDownloadTemplate() {
    setTemplateLoading(true)
    try {
      const { downloadUserTemplate } = await import('../utils/userExcel.js')
      await downloadUserTemplate()
      notifyToast('success', 'Đã tải file mẫu nhập người dùng.')
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setTemplateLoading(false)
    }
  }

  function closeImportDialog() {
    if (importing) return
    setShowImportDialog(false)
    setImportFile(null)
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
    { key: 'fullname', label: 'Họ và tên', sticky: true, sortable: true, render: (account) => account.fullname === 'No name' ? 'Chưa cập nhật' : account.fullname },
    { key: 'username', label: 'Mã nhân viên', sticky: true, stickyOffset: 'var(--users-fullname-width)', sortable: true, render: (account) => <Link className="device-code-link" to={`/${role.id}/users/${account.id}`}>{account.username}</Link> },
    { key: 'email', label: 'Email', sortable: true },
    {
      key: 'role',
      label: 'Vai trò',
      sortable: true,
      sortValue: (account) => roleLabels[account.role?.code] ?? account.role?.name,
      render: (account) => role.id === 'admin'
        ? (
          <select
            aria-label={`Vai trò của ${account.fullname}`}
            className="inline-select"
            disabled={Number(account.id) === Number(currentUser?.id)}
            onChange={(event) => handleRoleChange(account, event.target.value)}
            value={account.role?.code}
          >
            {Object.entries(roleLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        )
        : roleLabels[account.role?.code] ?? account.role?.name ?? '—',
    },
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
          {role.id === 'admin' && Number(account.id) !== Number(currentUser?.id) && (
            <button
              aria-label={`${account.isActive ? 'Khóa' : 'Mở khóa'} tài khoản ${account.username}`}
              className={`user-status-action${account.isActive ? '' : ' is-activating'}`}
              onClick={() => openStatusChangeDialog(account)}
              title={`${account.isActive ? 'Khóa' : 'Mở khóa'} tài khoản`}
              type="button"
            >
              {account.isActive ? <PowerOff aria-hidden="true" size={14} /> : <Power aria-hidden="true" size={14} />}
            </button>
          )}
        </div>
      ),
    },
    { key: 'createdAt', label: 'Ngày tạo', sortable: true, sortValue: (account) => new Date(account.createdAt).getTime(), render: (account) => formatDate(account.createdAt) },
  ]
  const dobBounds = getDobBounds()
  const dobPickerValue = dobDigits.length === 8 && !getDobError(dobDigits) ? dobToIso(dobDigits) : ''

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>Người dùng</h1><p className="page-description">Quản lý tài khoản và vai trò được cấp trong hệ thống.</p></div>
        <div className="row-actions users-toolbar">
          <FilterPanelToggle panel={filterPanel} />
          <button className="button button--secondary" disabled={exporting || importing} onClick={handleExport} type="button"><Download size={15} />{exporting ? 'Đang xuất...' : 'Xuất Excel'}</button>
          {canManage && (
            <>
              <button className="button button--secondary" disabled={importing} onClick={() => setShowImportDialog(true)} type="button"><Upload size={15} />Nhập Excel</button>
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
            <p className="page-description">Mỗi lần chỉ chọn một tệp Excel. Hãy tải mẫu, điền thông tin theo hướng dẫn rồi nhấn Lưu để nhập. Tài khoản mới sẽ được cấp mật khẩu mặc định.</p>
            <div className="users-import-modal__actions">
              <button className="button button--secondary" disabled={templateLoading || importing} onClick={handleDownloadTemplate} type="button"><Download size={15} />{templateLoading ? 'Đang tạo file mẫu...' : 'Tải file mẫu'}</button>
              <button className="button button--secondary" disabled={templateLoading || importing} onClick={() => importInput.current?.click()} type="button"><Upload size={15} />Chọn file Excel</button>
              <input accept=".xlsx" hidden onChange={handleImportFileChange} ref={importInput} type="file" />
            </div>
            <p className="page-description users-import-modal__selected-file" role="status">{importFile ? `Tệp đã chọn: ${importFile.name}` : 'Chưa chọn tệp Excel.'}</p>
            {importProgress && <p className="page-description" role="status">{importProgress}</p>}
            <div className="users-import-modal__footer">
              <button className="button button--primary" disabled={!importFile || templateLoading || importing} onClick={handleImportUsers} type="button">{importing ? 'Đang nhập...' : 'Lưu'}</button>
              <button className="button button--secondary" disabled={importing} onClick={closeImportDialog} type="button">Đóng</button>
            </div>
          </section>
        </div>
      )}
      {showForm && canManage && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Tạo tài khoản</h2>
          <label><FieldTitle required>Họ và tên</FieldTitle><input autoComplete="name" name="fullname" required /></label>
          <label><FieldTitle required>Tên đăng nhập</FieldTitle><input autoComplete="username" minLength="3" maxLength="32" name="username" pattern="[A-Za-z0-9_.]+" required /></label>
          <label><FieldTitle required>Email</FieldTitle><input autoComplete="email" name="email" pattern="[^ @]+@[^ @]+[.][^ @]+" required title="Nhập email theo định dạng ten@domain.com." type="email" /></label>
          <label><FieldTitle required>Vai trò</FieldTitle><select defaultValue="EMPLOYEE" name="roleCode" required>{Object.entries(roleLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
          <label><FieldTitle required>Ngày sinh</FieldTitle>
            <span className="date-input-control">
              <input autoComplete="bday" inputMode="numeric" maxLength={dobEditing ? 8 : 10} name="dob" onBlur={() => setDobEditing(false)} onChange={handleDobInputChange} onFocus={() => setDobEditing(true)} placeholder="DDMMYYYY" ref={dobTextInput} required type="text" value={dobEditing ? dobDigits : formatDobInput(dobDigits)} />
              <button aria-label="Chọn ngày sinh từ lịch" className="date-input-control__button" onClick={openDobPicker} title="Chọn ngày sinh từ lịch" type="button"><CalendarDays aria-hidden="true" size={16} /></button>
              <input aria-hidden="true" max={dobBounds.max} min={dobBounds.min} onChange={handleDobPickerChange} ref={dobPickerInput} tabIndex={-1} type="date" value={dobPickerValue} />
            </span>
          </label>
          <label><FieldTitle required>Số điện thoại</FieldTitle><input autoComplete="tel" inputMode="numeric" name="phone" onChange={(event) => setPhoneInput(event.target.value.replace(/\D/g, ''))} pattern="[0-9]+" required value={phoneInput} /></label>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo người dùng'}</button>
            <button className="button button--secondary" onClick={() => {
              setDobDigits('')
              setDobEditing(false)
              setPhoneInput('')
              setShowForm(false)
            }} type="button">Hủy</button>
          </div>
          <p className="page-description user-create-email-notice">Mật khẩu mặc định sẽ được gửi đến email người dùng.</p>
        </form>
      )}
      <FilterPanel panel={filterPanel}>
      <form className="filter-grid users-filter-grid" onSubmit={applyFilters}>
        <label>Tìm kiếm (mã nhân viên, họ tên, email)
          <ClearableFilter label="tìm kiếm người dùng" onClear={() => setFilters((current) => ({ ...current, search: '' }))} value={filters.search}>
            <input onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} value={filters.search} />
          </ClearableFilter>
        </label>
        <label>Vai trò
          <ClearableFilter kind="select" label="vai trò" onClear={() => setFilters((current) => ({ ...current, roleCode: '' }))} value={filters.roleCode}>
            <select onChange={(event) => setFilters((current) => ({ ...current, roleCode: event.target.value }))} value={filters.roleCode}>
              <option value="">Tất cả vai trò</option>
              {Object.entries(roleLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </ClearableFilter>
        </label>
        <div className="filter-grid__actions">
          <button className="button button--primary" type="submit">Lọc</button>
          <button className="button button--secondary" onClick={clearFilters} type="button">Xóa lọc</button>
        </div>
      </form>
      </FilterPanel>
      <div className="users-table">
        <ApiTable
          columns={columns}
          error={error}
          loading={loading}
          onRetry={reload}
          rows={rows}
        />
      </div>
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
      {pendingStatusChange && (
        <div
          className="reference-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeStatusChangeDialog()
          }}
          role="presentation"
        >
          <section
            aria-labelledby="user-status-dialog-title"
            aria-modal="true"
            className="reference-modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="reference-modal__header">
              <h2 id="user-status-dialog-title">
                Xác nhận {pendingStatusChange.isActive ? 'khóa' : 'mở khóa'} tài khoản
              </h2>
              <button
                aria-label="Đóng xác nhận"
                className="reference-modal__close"
                disabled={statusChangeSubmitting}
                onClick={closeStatusChangeDialog}
                type="button"
              ><X size={18} /></button>
            </div>
            <p>
              Bạn có chắc chắn muốn {pendingStatusChange.isActive ? 'khóa' : 'mở khóa'} tài khoản {pendingStatusChange.username} không?
            </p>
            <div className="users-status-modal__footer">
              <button className="button button--secondary" disabled={statusChangeSubmitting} onClick={closeStatusChangeDialog} type="button">Hủy</button>
              <button className="button button--primary" disabled={statusChangeSubmitting} onClick={confirmStatusChange} type="button">
                {statusChangeSubmitting
                  ? 'Đang cập nhật...'
                  : pendingStatusChange.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
