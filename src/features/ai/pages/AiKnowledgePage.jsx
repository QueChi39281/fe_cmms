import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bot,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  LoaderCircle,
  Eye,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import ClearableFilter from '../../../components/forms/ClearableFilter.jsx'
import FilterPanel, { FilterPanelToggle } from '../../../components/forms/FilterPanel.jsx'
import useFilterPanel from '../../../components/forms/useFilterPanel.js'
import { useApi } from '../../../hooks/useApi.js'
import { getMaintenanceRequests } from '../../../services/api/requests.js'
import {
  confirmAiDocumentUpload,
  deleteAiDocument,
  diagnoseAiTicket,
  getAiConversations,
  getAiDocumentById,
  getAiDocumentDownloadUrl,
  reindexAiDocument,
  reindexAllAiDocuments,
  requestAiDocumentUpload,
  uploadAiDocumentFile,
} from '../../../services/api/aiDocuments.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import './AiKnowledgePage.css'

const PAGE_SIZE = 20
const DOCUMENT_STATUSES = [
  ['uploading', 'Đang tải lên'],
  ['processing', 'Đang xử lý'],
  ['ready', 'Sẵn sàng'],
  ['failed', 'Thất bại'],
]
const SUPPORTED_MIME_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
}
const LABELS = {
  title: 'Tiêu đề',
  fileName: 'Tên file',
  mimeType: 'Định dạng',
  sizeBytes: 'Dung lượng (byte)',
  status: 'Trạng thái',
  errorMessage: 'Lỗi xử lý',
  deviceType: 'Loại thiết bị',
  manufacturer: 'Nhà sản xuất',
  deviceModel: 'Model thiết bị',
  chunkCount: 'Số đoạn nội dung',
  uploadedBy: 'Người tải lên',
  createdAt: 'Ngày tạo',
  updatedAt: 'Cập nhật lần cuối',
}

function roleId(role) {
  return typeof role === 'string' ? role.toLowerCase() : role?.id?.toLowerCase?.() ?? ''
}

function displayValue(value) {
  if (value == null || value === '') return '—'
  if (typeof value === 'object') {
    return [value.code, value.name ?? value.fullname ?? value.username ?? value.title]
      .filter(Boolean)
      .join(' — ') || '—'
  }
  return String(value)
}

function displaySize(value) {
  if (!Number.isFinite(value) || value < 0) return '—'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

function statusLabel(status) {
  return DOCUMENT_STATUSES.find(([value]) => value === status)?.[1] ?? status ?? '—'
}

function documentUploadMimeType(file) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  const supportedMimeType = SUPPORTED_MIME_TYPES[extension]
  if (!supportedMimeType) throw new Error('Chỉ hỗ trợ file PDF, DOCX hoặc TXT.')
  return supportedMimeType
}

export default function AiKnowledgePage({ role }) {
  const filterPanel = useFilterPanel()
  const currentRole = roleId(role)
  const canManage = currentRole === 'admin' || currentRole === 'manager'
  const canReindexAll = currentRole === 'admin'
  const canDiagnose = currentRole === 'technician'
  const [page, setPage] = useState(1)
  const [documentSort, setDocumentSort] = useState({ key: 'createdAt', direction: 'desc' })
  const [filters, setFilters] = useState({ status: '', deviceType: '' })
  const [appliedFilters, setAppliedFilters] = useState({ status: '', deviceType: '' })
  const [selectedDocumentId, setSelectedDocumentId] = useState(null)
  const [detailReloadKey, setDetailReloadKey] = useState(0)
  const [documentDetail, setDocumentDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [activeAction, setActiveAction] = useState('')
  const [diagnosing, setDiagnosing] = useState(false)
  const [diagnosis, setDiagnosis] = useState(null)
  const [diagnosisError, setDiagnosisError] = useState(null)
  const [diagnosisTickets, setDiagnosisTickets] = useState([])
  const [diagnosisTicketsError, setDiagnosisTicketsError] = useState(null)
  const [conversationReloadKey, setConversationReloadKey] = useState(0)
  const [conversationState, setConversationState] = useState({
    data: null,
    loading: false,
    error: null,
  })

  const documentUrl = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) })
    Object.entries(appliedFilters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    return `/ai/documents?${params}`
  }, [appliedFilters, page])
  const { data: documentPage, loading, error, reload } = useApi(documentUrl)
  const documents = Array.isArray(documentPage?.items) ? documentPage.items : []
  const sortedDocuments = useMemo(() => {
    const sourceDocuments = Array.isArray(documentPage?.items) ? documentPage.items : []
    return [...sourceDocuments].sort((left, right) => {
      const leftValue = left[documentSort.key]
      const rightValue = right[documentSort.key]
      const comparison = documentSort.key === 'createdAt'
        ? new Date(leftValue ?? 0).getTime() - new Date(rightValue ?? 0).getTime()
        : String(leftValue ?? '').localeCompare(String(rightValue ?? ''), 'vi', { numeric: true, sensitivity: 'base' })
      return documentSort.direction === 'asc' ? comparison : -comparison
    })
  }, [documentPage, documentSort])
  const total = Number.isSafeInteger(documentPage?.total) ? documentPage.total : documents.length
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const conversationPage = conversationState.data
  const conversationsLoading = conversationState.loading
  const conversationsError = conversationState.error
  const conversations = Array.isArray(conversationPage?.items) ? conversationPage.items : []

  function reloadConversations() {
    setConversationState((current) => ({ ...current, loading: true, error: null }))
    setConversationReloadKey((key) => key + 1)
  }

  useEffect(() => {
    if (!canDiagnose) return undefined
    let active = true
    Promise.allSettled([
      getAiConversations(`page=1&limit=${PAGE_SIZE}`),
      getMaintenanceRequests('?page=1&limit=100'),
    ])
      .then(([conversationResult, ticketResult]) => {
        if (!active) return
        setConversationState(conversationResult.status === 'fulfilled'
          ? { data: conversationResult.value, loading: false, error: null }
          : { data: null, loading: false, error: conversationResult.reason })
        if (ticketResult.status === 'fulfilled' && Array.isArray(ticketResult.value?.items)) {
          setDiagnosisTickets(ticketResult.value.items)
          setDiagnosisTicketsError(null)
        } else {
          setDiagnosisTicketsError(ticketResult.status === 'rejected'
            ? ticketResult.reason
            : new Error('Danh sách yêu cầu sửa chữa không đúng định dạng.'))
        }
      })
    return () => { active = false }
  }, [canDiagnose, conversationReloadKey])

  useEffect(() => {
    if (selectedDocumentId == null) return undefined
    let active = true
    getAiDocumentById(selectedDocumentId)
      .then((result) => {
        if (active) setDocumentDetail(result)
      })
      .catch((requestError) => {
        if (active) {
          setDocumentDetail(null)
          setDetailError(requestError)
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false)
      })
    return () => { active = false }
  }, [selectedDocumentId, detailReloadKey])

  useEffect(() => {
    if (selectedDocumentId == null) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape') setSelectedDocumentId(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedDocumentId])

  function openDocumentDetails(id) {
    setSelectedDocumentId(id)
    setDetailLoading(true)
    setDetailError(null)
    setDocumentDetail(null)
    if (selectedDocumentId === id) setDetailReloadKey((key) => key + 1)
  }

  async function handleUpload(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const file = formData.get('file')
    if (!(file instanceof File) || file.size === 0) {
      notifyToast('error', 'Chọn file có nội dung để tải lên.')
      return
    }

    let mimeType
    try {
      mimeType = documentUploadMimeType(file)
    } catch (requestError) {
      notifyRequestError(requestError)
      return
    }

    const payload = {
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
    }
    for (const key of ['title', 'deviceType', 'manufacturer', 'deviceModel']) {
      const value = String(formData.get(key) ?? '').trim()
      if (value) payload[key] = value
    }

    setUploading(true)
    try {
      const uploadTicket = await requestAiDocumentUpload(payload)
      if (Number.isFinite(uploadTicket?.maxBytes) && file.size > uploadTicket.maxBytes) {
        throw new Error(`File vượt quá giới hạn ${displaySize(uploadTicket.maxBytes)} do máy chủ trả về.`)
      }
      const documentId = uploadTicket.documentId ?? uploadTicket.id
      if (!Number.isSafeInteger(Number(documentId)) || Number(documentId) < 1) {
        throw new Error('Máy chủ chưa trả về mã tài liệu để xác nhận tải lên.')
      }
      await uploadAiDocumentFile(uploadTicket, file)
      await confirmAiDocumentUpload(documentId)
      form.reset()
      notifyToast('success', 'Đã tải file lên và gửi tài liệu đi xử lý.')
      if (page === 1) reload()
      else setPage(1)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setUploading(false)
    }
  }

  async function handleDownload(document) {
    setActiveAction(`download-${document.id}`)
    try {
      const result = await getAiDocumentDownloadUrl(document.id, true)
      if (!result?.url) throw new Error('Không thể tạo liên kết tải file.')
      const downloadUrl = new URL(result.url, window.location.href)
      if (downloadUrl.protocol !== 'https:' && downloadUrl.protocol !== 'http:') {
        throw new Error('Liên kết tải file không hợp lệ.')
      }
      window.location.assign(downloadUrl.href)
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setActiveAction('')
    }
  }

  async function handleDelete(document) {
    if (!window.confirm(`Xóa tài liệu "${document.title || document.fileName || 'chưa có tên'}"?`)) return
    setActiveAction(`delete-${document.id}`)
    try {
      await deleteAiDocument(document.id)
      notifyToast('success', 'Đã xóa tài liệu khỏi kho AI.')
      if (selectedDocumentId === document.id) {
        setSelectedDocumentId(null)
        setDocumentDetail(null)
      }
      if (documents.length === 1 && page > 1) setPage((current) => current - 1)
      else reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setActiveAction('')
    }
  }

  async function handleReindex(document) {
    setActiveAction(`reindex-${document.id}`)
    try {
      await reindexAiDocument(document.id)
      notifyToast('success', 'Đã gửi yêu cầu cập nhật lại tài liệu.')
      reload()
      if (selectedDocumentId === document.id) {
        setDetailLoading(true)
        setDetailError(null)
        setDetailReloadKey((key) => key + 1)
      }
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setActiveAction('')
    }
  }

  async function handleReindexAll() {
    setActiveAction('reindex-all')
    try {
      const result = await reindexAllAiDocuments()
      notifyToast('success', result?.message || 'Đã gửi yêu cầu cập nhật lại toàn bộ tài liệu.')
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setActiveAction('')
    }
  }

  async function handleDiagnose(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const ticketId = Number(formData.get('ticketId'))
    if (!Number.isSafeInteger(ticketId) || ticketId < 1) {
      setDiagnosisError(new Error('Vui lòng chọn yêu cầu sửa chữa hợp lệ.'))
      return
    }
    const payload = { ticketId }
    const note = String(formData.get('note') ?? '').trim()
    const conversationIdValue = String(formData.get('conversationId') ?? '').trim()
    if (note) payload.note = note
    if (conversationIdValue) {
      const conversationId = Number(conversationIdValue)
      if (!Number.isSafeInteger(conversationId) || conversationId < 1) {
        setDiagnosisError(new Error('Vui lòng chọn cuộc trò chuyện hợp lệ.'))
        return
      }
      payload.conversationId = conversationId
    }

    setDiagnosing(true)
    setDiagnosisError(null)
    setDiagnosis(null)
    try {
      setDiagnosis(await diagnoseAiTicket(payload))
      notifyToast('success', 'Đã nhận kết quả chẩn đoán từ AI.')
      reloadConversations()
    } catch (requestError) {
      setDiagnosisError(requestError)
      notifyRequestError(requestError)
    } finally {
      setDiagnosing(false)
    }
  }

  function applyFilters(event) {
    event.preventDefault()
    setPage(1)
    setAppliedFilters(filters)
  }

  function renderDocumentActions(document) {
    const actionBusy = activeAction.endsWith(`-${document.id}`)
    return (
      <div className="ai-knowledge__row-actions">
        <button
          aria-label={`Xem chi tiết ${document.title || document.fileName || 'tài liệu'}`}
          className="button button--secondary"
          onClick={() => openDocumentDetails(document.id)}
          title="Chi tiết"
          type="button"
        >
          <Eye aria-hidden="true" size={14} />
        </button>
        <button
          aria-label={`Tải xuống ${document.title || document.fileName || 'tài liệu'}`}
          className="button button--secondary ai-knowledge__icon-button"
          disabled={actionBusy}
          onClick={() => handleDownload(document)}
          type="button"
        >
          {activeAction === `download-${document.id}` ? <LoaderCircle className="ai-knowledge__spinner" size={14} /> : <Download size={14} />}
        </button>
        {canManage && (
          <button
            className="button button--secondary"
            disabled={actionBusy || !['ready', 'failed'].includes(document.status)}
            onClick={() => handleReindex(document)}
            type="button"
          >
            {activeAction === `reindex-${document.id}` ? <LoaderCircle className="ai-knowledge__spinner" size={14} /> : <RefreshCw size={13} />}
            Cập nhật tài liệu
          </button>
        )}
        {canManage && (
          <button
            aria-label={`Xóa ${document.title || document.fileName || 'tài liệu'}`}
            className="button button--secondary ai-knowledge__icon-button ai-knowledge__danger-button"
            disabled={actionBusy}
            onClick={() => handleDelete(document)}
            type="button"
          >
            {activeAction === `delete-${document.id}` ? <LoaderCircle className="ai-knowledge__spinner" size={14} /> : <Trash2 size={14} />}
          </button>
        )}
      </div>
    )
  }

  if (!currentRole) {
    return <p className="ai-knowledge__notice ai-knowledge__notice--error">Không xác định được vai trò tài khoản.</p>
  }

  return (
    <div className="resource-page ai-knowledge-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">TRỢ LÝ AI</p>
          <h1>Kho tri thức AI</h1>
          <p className="page-description">Quản lý tài liệu tham khảo và sử dụng công cụ chẩn đoán theo quyền tài khoản.</p>
        </div>
        <div className="row-actions">
          <FilterPanelToggle panel={filterPanel} />
          {canReindexAll && (
            <button
              className="button button--secondary"
              disabled={activeAction === 'reindex-all'}
              onClick={handleReindexAll}
              type="button"
            >
              {activeAction === 'reindex-all' ? <LoaderCircle className="ai-knowledge__spinner" size={15} /> : <RefreshCw size={15} />}
              Cập nhật toàn bộ tài liệu
            </button>
          )}
        </div>
      </header>

      {canManage && (
        <form className="api-form ai-knowledge__upload-form" onSubmit={handleUpload}>
          <h2><Upload aria-hidden="true" size={17} /> Tải tài liệu lên</h2>
          <label className="ai-knowledge__file-field">
            <FieldTitle required>File tài liệu</FieldTitle>
            <input accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" name="file" required type="file" />
          </label>
          <label>
            <FieldTitle optional>Tiêu đề</FieldTitle>
            <input maxLength="200" name="title" placeholder="Để trống để dùng tên file" />
          </label>
          <label>
            <FieldTitle optional>Loại thiết bị</FieldTitle>
            <input maxLength="100" name="deviceType" />
          </label>
          <label>
            <FieldTitle optional>Nhà sản xuất</FieldTitle>
            <input maxLength="100" name="manufacturer" />
          </label>
          <label>
            <FieldTitle optional>Model thiết bị</FieldTitle>
            <input maxLength="100" name="deviceModel" />
          </label>
          <p className="ai-knowledge__upload-note">Chỉ hỗ trợ tệp PDF, DOCX và TXT.</p>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={uploading} type="submit">
              {uploading ? <LoaderCircle className="ai-knowledge__spinner" size={15} /> : <Upload size={15} />}
              {uploading ? 'Đang tải và xác nhận...' : 'Tải lên'}
            </button>
          </div>
        </form>
      )}

      <FilterPanel panel={filterPanel}>
      <form className="filter-grid ai-knowledge__filters" onSubmit={applyFilters}>
        <label>
          Trạng thái
          <ClearableFilter kind="select" label="trạng thái" onClear={() => setFilters((current) => ({ ...current, status: '' }))} value={filters.status}>
            <select onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))} value={filters.status}>
              <option value="">Tất cả</option>
              {DOCUMENT_STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </ClearableFilter>
        </label>
        <label>
          Loại thiết bị
          <ClearableFilter label="loại thiết bị" onClear={() => setFilters((current) => ({ ...current, deviceType: '' }))} value={filters.deviceType}>
            <input
              maxLength="100"
              onChange={(event) => setFilters((current) => ({ ...current, deviceType: event.target.value }))}
              value={filters.deviceType}
            />
          </ClearableFilter>
        </label>
        <div className="filter-grid__actions">
          <button className="button button--primary" type="submit"><Search size={14} /> Lọc</button>
          <button
            className="button button--secondary"
            onClick={() => {
              const empty = { status: '', deviceType: '' }
              setFilters(empty)
              setAppliedFilters(empty)
              setPage(1)
            }}
            type="button"
          >
            Xóa lọc
          </button>
        </div>
      </form>
      </FilterPanel>

      {error && (
        <div className="ai-knowledge__notice ai-knowledge__notice--error" role="alert">
          <AlertCircle aria-hidden="true" size={16} />
          <span>{error.message}</span>
          <button className="button button--secondary" onClick={reload} type="button"><RefreshCw size={14} /> Thử lại</button>
        </div>
      )}
      <section aria-busy={loading} className="panel ai-knowledge__documents">
        <div className="panel__header">
          <div>
            <h2>Tài liệu</h2>
            <p>{loading ? 'Đang tải...' : `${total} tài liệu`}</p>
          </div>
          <button aria-label="Tải lại danh sách" className="button button--secondary ai-knowledge__icon-button" disabled={loading} onClick={reload} type="button">
            <RefreshCw className={loading ? 'ai-knowledge__spinner' : ''} size={15} />
          </button>
        </div>
        <div className="api-table-scroll">
          <table className="api-table">
            <thead>
              <tr>
                {[
                  ['title', 'Tiêu đề'],
                  ['fileName', 'Tên file'],
                  ['status', 'Trạng thái'],
                  ['deviceType', 'Loại thiết bị'],
                  ['createdAt', 'Ngày tạo'],
                ].map(([key, label]) => (
                  <th key={key}>
                    <button className="table-sort" onClick={() => setDocumentSort((current) => ({
                      key,
                      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
                    }))} type="button">
                      {label}
                      {documentSort.key !== key ? <ArrowUpDown size={12} /> : documentSort.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                    </button>
                  </th>
                ))}
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td className="ai-knowledge__table-state" colSpan="6">Đang tải danh sách tài liệu...</td></tr>
              ) : error ? (
                <tr><td className="ai-knowledge__table-state" colSpan="6">Không thể tải dữ liệu.</td></tr>
              ) : documents.length === 0 ? (
                <tr><td className="ai-knowledge__table-state" colSpan="6">Không có tài liệu phù hợp.</td></tr>
              ) : sortedDocuments.map((document) => (
                <tr key={document.id}>
                  <td><strong>{document.title || '—'}</strong></td>
                  <td>{document.fileName || '—'}</td>
                  <td><span className={`status-label ai-knowledge__status ai-knowledge__status--${String(document.status || '').toLowerCase()}`}>{statusLabel(document.status)}</span></td>
                  <td>{document.deviceType || '—'}</td>
                  <td>{document.createdAt ? new Date(document.createdAt).toLocaleString('vi-VN') : '—'}</td>
                  <td>{renderDocumentActions(document)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pagination-bar ai-knowledge__pagination">
          <span>Trang {Math.min(page, pageCount)} / {pageCount}</span>
          <div className="pagination-bar__actions">
            <button className="button button--secondary" disabled={loading || page <= 1} onClick={() => setPage((current) => current - 1)} type="button"><ChevronLeft size={14} /> Trước</button>
            <span>{total} kết quả</span>
            <button className="button button--secondary" disabled={loading || page >= pageCount} onClick={() => setPage((current) => current + 1)} type="button">Sau <ChevronRight size={14} /></button>
          </div>
        </div>
      </section>

      {selectedDocumentId != null && (
        <div
          className="ai-knowledge__detail-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedDocumentId(null)
          }}
          role="presentation"
        >
          <section aria-busy={detailLoading} aria-labelledby="ai-knowledge-detail-title" aria-modal="true" className="panel ai-knowledge__detail" role="dialog">
            <div className="panel__header">
              <div>
                <h2 id="ai-knowledge-detail-title"><FileText aria-hidden="true" size={16} /> Chi tiết tài liệu</h2>
                <p>{documentDetail?.title || documentDetail?.fileName || 'Thông tin tài liệu'}</p>
              </div>
              <div className="ai-knowledge__detail-actions">
                <button
                  aria-label="Tải lại chi tiết"
                  className="button button--secondary ai-knowledge__icon-button"
                  disabled={detailLoading}
                  onClick={() => {
                    setDetailLoading(true)
                    setDetailError(null)
                    setDetailReloadKey((key) => key + 1)
                  }}
                  type="button"
                >
                  <RefreshCw className={detailLoading ? 'ai-knowledge__spinner' : ''} size={15} />
                </button>
                <button aria-label="Đóng chi tiết tài liệu" className="button button--secondary ai-knowledge__icon-button" onClick={() => setSelectedDocumentId(null)} type="button">
                  <X aria-hidden="true" size={16} />
                </button>
              </div>
            </div>
            {detailError && <p className="ai-knowledge__detail-error" role="alert">{detailError.message}</p>}
            {detailLoading ? (
              <p className="ai-knowledge__detail-state">Đang tải chi tiết...</p>
            ) : documentDetail ? (
              <dl className="ai-knowledge__detail-grid">
                {Object.entries(documentDetail)
                  .filter(([key, value]) => key !== 'id' && !key.endsWith('Id') && !(key === 'uploadedBy' && /^\d+$/.test(String(value))))
                  .map(([key, value]) => (
                    <div className={key === 'errorMessage' && value ? 'ai-knowledge__detail-field ai-knowledge__detail-field--error' : 'ai-knowledge__detail-field'} key={key}>
                      <dt>{LABELS[key] || key}</dt>
                      <dd>{key === 'status' ? statusLabel(value) : key === 'sizeBytes' ? `${displaySize(value)} (${displayValue(value)})` : displayValue(value)}</dd>
                    </div>
                  ))}
              </dl>
            ) : null}
          </section>
        </div>
      )}

      {canDiagnose && (
        <div className="ai-knowledge__assistant-grid">
          <section className="panel ai-knowledge__diagnose">
            <div className="panel__header">
              <div><h2><Bot aria-hidden="true" size={17} /> Chẩn đoán yêu cầu</h2><p>Gửi yêu cầu phân tích tới trợ lý AI.</p></div>
            </div>
            <form className="api-form ai-knowledge__diagnose-form" onSubmit={handleDiagnose}>
              <label>
                <FieldTitle required>Yêu cầu sửa chữa</FieldTitle>
                <select disabled={Boolean(diagnosisTicketsError) || diagnosisTickets.length === 0} name="ticketId" required>
                  <option value="">{diagnosisTicketsError ? 'Không tải được danh sách' : 'Chọn yêu cầu sửa chữa'}</option>
                  {diagnosisTickets.map((ticket) => {
                    return (
                      <option key={ticket.id} value={ticket.id}>
                        {ticket.description || (ticket.createdAt ? new Date(ticket.createdAt).toLocaleString('vi-VN') : 'Yêu cầu sửa chữa')}
                      </option>
                    )
                  })}
                </select>
              </label>
              <label>
                <FieldTitle optional>Cuộc trò chuyện liên quan</FieldTitle>
                <select name="conversationId">
                  <option value="">Không chọn</option>
                  {conversations.map((conversation) => (
                    <option key={conversation.id} value={conversation.id}>
                      {conversation.title || (conversation.createdAt ? new Date(conversation.createdAt).toLocaleString('vi-VN') : 'Cuộc trò chuyện')}
                    </option>
                  ))}
                </select>
              </label>
              <label className="api-form__wide">
                <FieldTitle optional>Ghi chú bổ sung</FieldTitle>
                <textarea maxLength="2000" name="note" rows="3" />
              </label>
              {diagnosisError && <p className="ai-knowledge__diagnosis-error" role="alert">{diagnosisError.message}</p>}
              <div className="api-form__actions">
                <button className="button button--primary" disabled={diagnosing} type="submit">
                  {diagnosing ? <LoaderCircle className="ai-knowledge__spinner" size={15} /> : <Bot size={15} />}
                  {diagnosing ? 'Đang phân tích...' : 'Chẩn đoán'}
                </button>
              </div>
            </form>
            {diagnosis && (
              <div className="ai-knowledge__diagnosis-result" aria-live="polite">
                <h3>Kết quả</h3>
                {diagnosis.answer && <p className="ai-knowledge__answer">{diagnosis.answer}</p>}
                {Array.isArray(diagnosis.sources) && diagnosis.sources.length > 0 && (
                  <div className="ai-knowledge__sources">
                    <h4>Nguồn tham khảo</h4>
                    <ul>
                      {diagnosis.sources.map((source, index) => (
                        <li key={`${source.documentId ?? 'source'}-${source.index ?? index}`}>
                          <strong>{source.title || source.fileName || 'Tài liệu tham khảo'}</strong>
                          {source.page != null && <span> · Trang {source.page}</span>}
                          {source.snippet && <p>{source.snippet}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {Array.isArray(diagnosis.context?.warnings) && diagnosis.context.warnings.length > 0 && (
                  <p className="ai-knowledge__warnings">Lưu ý: {diagnosis.context.warnings.join(' · ')}</p>
                )}
                {!diagnosis.answer && <pre>{JSON.stringify(diagnosis, null, 2)}</pre>}
              </div>
            )}
          </section>

          <section className="panel ai-knowledge__conversations" aria-busy={conversationsLoading}>
            <div className="panel__header">
              <div><h2>Cuộc trò chuyện AI</h2><p>{conversationPage?.total ?? conversations.length} cuộc trò chuyện</p></div>
              <button
                aria-label="Tải lại cuộc trò chuyện"
                className="button button--secondary ai-knowledge__icon-button"
                disabled={conversationsLoading}
                onClick={reloadConversations}
                type="button"
              >
                <RefreshCw className={conversationsLoading ? 'ai-knowledge__spinner' : ''} size={15} />
              </button>
            </div>
            {conversationsError ? (
              <div className="ai-knowledge__conversation-state" role="alert">
                <span>{conversationsError.message}</span>
                <button className="button button--secondary" onClick={reloadConversations} type="button">Thử lại</button>
              </div>
            ) : conversationsLoading ? (
              <p className="ai-knowledge__conversation-state">Đang tải cuộc trò chuyện...</p>
            ) : conversations.length === 0 ? (
              <p className="ai-knowledge__conversation-state">Chưa có cuộc trò chuyện AI.</p>
            ) : (
              <ul className="ai-knowledge__conversation-list">
                {conversations.map((conversation) => (
                  <li key={conversation.id}>
                    <strong>{conversation.title || 'Cuộc trò chuyện'}</strong>
                    <span>{conversation.createdAt ? new Date(conversation.createdAt).toLocaleString('vi-VN') : '—'}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
