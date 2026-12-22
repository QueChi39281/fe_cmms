import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Pencil, X } from 'lucide-react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import SearchableSelect from '../../../components/forms/SearchableSelect.jsx'
import {
  blockInventoryUsageList,
  createInventoryUsageList,
  createInventoryRequirement,
  getInventoryItems,
  getInventoryUsageLists,
  updateInventoryUsageList,
} from '../../../services/api/inventory.js'
import { handoverRequestsApi } from '../../../services/api/deviceOperations.js'
import { getDeviceEmployeeAssignmentById, getEquipmentById } from '../../../services/api/equipment.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import './WorkOrderTaskActions.css'

async function fetchAllPages(fetchPage, resourceName, query = {}) {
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
    if (!result.items.length) throw new Error(`Không thể tải đủ danh sách ${resourceName}.`)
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
    const id = Number(payload.employeeId)
    return Number.isSafeInteger(id) && id > 0 ? id : null
  } catch {
    return null
  }
}

function groupUsageDetails(details = []) {
  const groups = new Map()
  details.forEach((detail) => {
    const itemId = Number(detail.itemId)
    const group = groups.get(itemId) ?? {
      itemId,
      code: detail.code,
      name: detail.name,
      take: 0,
      used: 0,
    }
    group.take += Number(detail.take) || 0
    group.used += Number(detail.used) || 0
    groups.set(itemId, group)
  })
  return [...groups.values()]
}

function itemLabel(item) {
  return [item.code, item.name].filter(Boolean).join(' — ') || 'Vật tư chưa có tên'
}

export function TaskHandoverPanel({ task, employeeId, roleId, showNotice = true }) {
  const navigate = useNavigate()
  const [loadingReceiver, setLoadingReceiver] = useState(false)
  const currentEmployeeId = employeeId ?? getEmployeeIdFromToken()

  async function openHandoverForm() {
    setLoadingReceiver(true)
    try {
      const device = await getEquipmentById(task.deviceId)
      const assignmentId = Number(device?.currentUsage?.id)
      if (!Number.isSafeInteger(assignmentId) || assignmentId <= 0) {
        throw new Error('Thiết bị hiện chưa được cấp phát cho nhân viên nào.')
      }

      const assignment = await getDeviceEmployeeAssignmentById(assignmentId)
      const receiverId = Number(assignment?.employeeId)
      if (
        !assignment
        || Number(assignment.device?.id) !== Number(task.deviceId)
        || assignment.isReturned
        || !Number.isSafeInteger(receiverId)
        || receiverId <= 0
      ) {
        throw new Error('Không tìm thấy nhân viên đang sử dụng thiết bị này.')
      }

      navigate(`/${roleId}/device-operations`, {
        state: {
          createHandover: {
            deviceId: Number(task.deviceId),
            deliverId: currentEmployeeId,
            receiverId,
            type: 'maintenance',
            taskId: Number(task.id),
          },
        },
      })
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setLoadingReceiver(false)
    }
  }

  return (
    <section aria-label="Biên bản bàn giao" className="work-order-action">
      <button
        className="button button--secondary work-order-action__trigger"
        disabled={!task.deviceId || loadingReceiver}
        onClick={openHandoverForm}
        type="button"
      >{loadingReceiver ? 'Đang tải người sử dụng thiết bị...' : 'Tạo biên bản bàn giao'}</button>
      {showNotice && (task.deviceId
        ? <p className="work-order-action__notice">Thiết bị, Task, người giao và nhân viên đang sử dụng thiết bị sẽ được điền sẵn trong Nghiệp vụ thiết bị.</p>
        : <p className="work-order-action__notice">Task chưa liên kết thiết bị để lập biên bản bàn giao.</p>)}
    </section>
  )
}

export function TaskHandoverRecords({ taskId }) {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    fetchAllPages(handoverRequestsApi.list, 'biên bản bàn giao', { taskId: String(taskId) })
      .then((items) => {
        if (active) {
          setRequests(items.filter((item) => item.type === 'maintenance'))
          setError(null)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError)
      })
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [reloadKey, taskId])

  return (
    <section aria-label="Biên bản bàn giao" className="work-order-action__records">
      <h3>Biên bản bàn giao</h3>
      {loading && <p className="work-order-action__notice">Đang tải biên bản bàn giao...</p>}
      {error && (
        <div className="api-feedback api-feedback--error" role="alert">
          Không thể tải biên bản bàn giao.
          <button className="button button--secondary" onClick={() => {
            setLoading(true)
            setError(null)
            setReloadKey((key) => key + 1)
          }} type="button">Thử lại</button>
        </div>
      )}
      {!loading && !error && requests.length === 0 && (
        <p className="work-order-action__notice">Chưa có biên bản bàn giao cho Task này.</p>
      )}
      {requests.map((request) => (
        <article className="work-order-detail__record work-order-detail__handover-record" key={request.id}>
          <header>
            <strong>Biên bản bàn giao #{request.id}</strong>
            <span className={`work-order-detail__report-status work-order-detail__report-status--${request.isHandoverd ? 'approved' : 'pending'}`}>
              {request.isHandoverd ? 'Đã bàn giao' : 'Chờ xác nhận'}
            </span>
          </header>
          <p>Người nhận: {request.receiverId ? `Nhân viên #${request.receiverId}` : '—'}</p>
          {request.createdAt && <small>Tạo lúc: {new Date(request.createdAt).toLocaleString('vi-VN')}</small>}
        </article>
      ))}
    </section>
  )
}

export function TaskInventoryUsagePanel({ task, enabled, readOnly = false }) {
  const [usageLists, setUsageLists] = useState([])
  const [usageLoading, setUsageLoading] = useState(true)
  const [usageError, setUsageError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [requireFormOpen, setRequireFormOpen] = useState(false)
  const [items, setItems] = useState([])
  const [itemsLoading, setItemsLoading] = useState(false)
  const [itemsError, setItemsError] = useState(false)
  const [itemsReloadKey, setItemsReloadKey] = useState(0)
  const [draftRows, setDraftRows] = useState([{ key: 'first', itemId: '', quantity: '1', used: '0' }])
  const draftKey = useRef(1)
  const [editingRow, setEditingRow] = useState(null)
  const [usedValue, setUsedValue] = useState('0')
  const [quantityToAddValue, setQuantityToAddValue] = useState('0')
  const [submitting, setSubmitting] = useState(false)
  const [requireSubmitting, setRequireSubmitting] = useState(false)
  const [lockSubmitting, setLockSubmitting] = useState(false)
  const inventoryLocked = usageLists.some((list) => list.isBlocked)
  const hasUnlockedUsageList = usageLists.some((list) => !list.isBlocked)

  useEffect(() => {
    let active = true
    fetchAllPages(getInventoryUsageLists, 'danh sách vật tư', { taskId: String(task.id) })
      .then((lists) => {
        if (active) setUsageLists(lists)
      })
      .catch(() => {
        if (active) setUsageError(true)
      })
      .finally(() => active && setUsageLoading(false))
    return () => { active = false }
  }, [reloadKey, task.id])

  useEffect(() => {
    if (!formOpen && !requireFormOpen) return undefined
    let active = true
    fetchAllPages(getInventoryItems, 'vật tư')
      .then((loadedItems) => {
        if (active) setItems(loadedItems)
      })
      .catch(() => {
        if (active) setItemsError(true)
      })
      .finally(() => active && setItemsLoading(false))
    return () => { active = false }
  }, [formOpen, itemsReloadKey, requireFormOpen])

  function addDraftRow() {
    draftKey.current += 1
    setDraftRows((rows) => [...rows, { key: String(draftKey.current), itemId: '', quantity: '1', used: '0' }])
  }

  function retryUsageLists() {
    setUsageLoading(true)
    setUsageError(false)
    setReloadKey((key) => key + 1)
  }

  function retryInventoryItems() {
    setItemsLoading(true)
    setItemsError(false)
    setItemsReloadKey((key) => key + 1)
  }

  function toggleUsageForm() {
    if (formOpen) {
      setFormOpen(false)
      return
    }
    if (!enabled || readOnly || inventoryLocked) return
    setItemsLoading(true)
    setItemsError(false)
    setRequireFormOpen(false)
    setFormOpen(true)
  }

  function toggleRequireForm() {
    if (requireFormOpen) {
      setRequireFormOpen(false)
      return
    }
    setItemsLoading(true)
    setItemsError(false)
    setFormOpen(false)
    setRequireFormOpen(true)
  }

  function replaceUsageList(view) {
    setUsageLists((lists) => {
      const exists = lists.some((list) => Number(list.id) === Number(view.id))
      return exists
        ? lists.map((list) => Number(list.id) === Number(view.id) ? view : list)
        : [view, ...lists]
    })
  }

  function notifyAllocationIssues(result) {
    if (result.shortageItems?.length) {
      notifyToast('error', `${result.shortageItems.length} loại vật tư không đủ số lượng tồn kho yêu cầu.`)
    }
    if (result.notFoundItemIds?.length) {
      notifyToast('error', 'Một số vật tư không còn tồn tại. Vui lòng tải lại danh sách và thử lại.')
    }
  }

  async function handleCreateRequireItem(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const itemIdValue = String(formData.get('itemId') ?? '')
    const quantityValue = String(formData.get('quantity') ?? '')
    const reason = String(formData.get('reason') ?? '').trim()
    const requires = String(formData.get('requires') ?? '').trim()
    if (!itemIdValue && !requires) {
      notifyToast('error', 'Chọn vật tư hoặc mô tả vật tư cần yêu cầu.')
      return
    }

    const payload = {}
    if (itemIdValue) {
      const itemId = Number(itemIdValue)
      if (!Number.isSafeInteger(itemId) || itemId <= 0) {
        notifyToast('error', 'Vật tư được chọn không hợp lệ.')
        return
      }
      payload.itemId = itemId
    }
    if (quantityValue) {
      const quantity = Number(quantityValue)
      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        notifyToast('error', 'Số lượng yêu cầu phải là số nguyên lớn hơn 0.')
        return
      }
      payload.quantity = quantity
    }
    if (reason) payload.reason = reason
    if (requires) payload.requires = requires

    setRequireSubmitting(true)
    try {
      const result = await createInventoryRequirement(payload)
      if (!Number.isSafeInteger(Number(result?.id)) || Number(result.id) <= 0) {
        throw new Error('Không nhận được thông tin yêu cầu vật tư vừa tạo.')
      }
      setRequireFormOpen(false)
      notifyToast('success', `Đã gửi yêu cầu vật tư #${result.id}.`)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setRequireSubmitting(false)
    }
  }

  async function handleBlockMaterials() {
    const unlockedLists = usageLists.filter((list) => !list.isBlocked)
    if (!unlockedLists.length || lockSubmitting) return
    const confirmed = window.confirm(
      'Bạn có chắc chắn muốn khóa vật tư? Sau khi khóa, bạn sẽ không thể chỉnh sửa hoặc nhập thêm vật tư vào Task này.',
    )
    if (!confirmed) return

    setLockSubmitting(true)
    try {
      for (const list of unlockedLists) {
        const result = await blockInventoryUsageList(list.id)
        if (!result?.isBlocked) throw new Error('Không nhận được xác nhận khóa danh sách vật tư.')
        replaceUsageList(result)
      }
      setFormOpen(false)
      setRequireFormOpen(false)
      setEditingRow(null)
      notifyToast('success', 'Đã khóa vật tư. Không thể chỉnh sửa hoặc nhập thêm vật tư vào Task này.')
    } catch (error) {
      notifyRequestError(error)
      setReloadKey((key) => key + 1)
    } finally {
      setLockSubmitting(false)
    }
  }

  async function handleCreateUsage(event) {
    event.preventDefault()
    if (!enabled || readOnly || inventoryLocked || lockSubmitting) return
    const requestedItems = draftRows.map((row) => ({
      itemId: Number(row.itemId),
      requestedQuantity: Number(row.quantity),
      used: Number(row.used),
    }))
    if (requestedItems.some((item) => !Number.isSafeInteger(item.itemId) || item.itemId <= 0
      || !Number.isSafeInteger(item.requestedQuantity) || item.requestedQuantity <= 0)
      || requestedItems.some((item) => !Number.isSafeInteger(item.used) || item.used < 0 || item.used > item.requestedQuantity)
      || new Set(requestedItems.map((item) => item.itemId)).size !== requestedItems.length) {
      notifyToast('error', 'Kiểm tra mã vật tư, số lượng đã lấy và số lượng đã dùng.')
      return
    }
    setSubmitting(true)
    try {
      const result = await createInventoryUsageList({
        taskId: Number(task.id),
        requestedItems: requestedItems.map(({ itemId, requestedQuantity }) => ({ itemId, requestedQuantity })),
      })
      if (!result?.view) {
        notifyAllocationIssues(result ?? {})
        if (!result?.shortageItems?.length && !result?.notFoundItemIds?.length) {
          notifyToast('error', 'Chưa thể tạo danh sách vật tư.')
        }
        return
      }

      replaceUsageList(result.view)
      setFormOpen(false)
      setDraftRows([{ key: 'first', itemId: '', quantity: '1', used: '0' }])
      notifyAllocationIssues(result)
      if (result.successfulItems?.length) {
        try {
          const update = await updateInventoryUsageList(result.view.id, {
            items: result.successfulItems.map((item) => ({
              itemId: item.itemId,
              used: requestedItems.find((requested) => requested.itemId === item.itemId)?.used ?? 0,
            })),
          })
          if (!update?.view) throw new Error('Không nhận được danh sách vật tư đã cập nhật.')
          replaceUsageList(update.view)
          notifyToast('success', 'Đã thêm vật tư vào Task.')
        } catch (error) {
          notifyRequestError(error)
          setReloadKey((key) => key + 1)
        }
      } else {
        notifyToast('error', 'Không có vật tư nào được cấp cho Task.')
      }
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  function startEditing(list, group) {
    setEditingRow({ listId: Number(list.id), itemId: Number(group.itemId) })
    setUsedValue(String(group.used))
    setQuantityToAddValue('0')
  }

  async function handleUpdateUsage(list, group) {
    if (!enabled || readOnly || inventoryLocked || list.isBlocked || lockSubmitting) return
    const quantityToAdd = Number(quantityToAddValue)
    const used = Number(usedValue)
    if (
      !Number.isSafeInteger(quantityToAdd)
      || quantityToAdd < 0
      || !Number.isSafeInteger(used)
      || used < 0
      || used > group.take + quantityToAdd
    ) {
      notifyToast('error', 'Số lượng đã lấy chỉ được tăng thêm; số lượng đã dùng phải từ 0 đến tổng số lượng đã lấy.')
      return
    }
    setSubmitting(true)
    try {
      const result = await updateInventoryUsageList(list.id, {
        items: [{
          itemId: group.itemId,
          used,
          ...(quantityToAdd > 0 ? { quantityToAdd } : {}),
        }],
      })
      if (!result?.view) throw new Error('Không nhận được danh sách vật tư đã cập nhật.')
      replaceUsageList(result.view)
      setEditingRow(null)
      notifyToast('success', 'Đã cập nhật vật tư.')
      notifyAllocationIssues(result)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  const usageRows = usageLists.flatMap((list) => groupUsageDetails(list.details)
    .map((group) => ({ list, group })))

  return (
    <section aria-label="Vật tư của Task" className="work-order-action work-order-action--inventory">
      <header className="work-order-action__heading">
        <div>
          <h3>Vật tư của Task</h3>
        </div>
        {!readOnly && (
          <div className="work-order-action__heading-actions">
            <button
              className="button button--secondary"
              disabled={!usageLists.length || !hasUnlockedUsageList || lockSubmitting || submitting}
              onClick={handleBlockMaterials}
              title={!usageLists.length ? 'Cần có danh sách vật tư trước khi khóa.' : undefined}
              type="button"
            >{usageLists.length > 0 && !hasUnlockedUsageList ? 'Đã khóa vật tư' : lockSubmitting ? 'Đang khóa...' : 'Khóa vật tư'}</button>
            <button
              className="button button--secondary"
              disabled={requireSubmitting}
              onClick={toggleRequireForm}
              type="button"
            >{requireFormOpen ? 'Đóng biểu mẫu' : 'Yêu cầu vật tư'}</button>
            <button
              className="button button--secondary"
              disabled={!enabled || inventoryLocked || submitting || lockSubmitting}
              onClick={toggleUsageForm}
              type="button"
            >{formOpen ? 'Đóng biểu mẫu' : 'Nhập vật tư'}</button>
          </div>
        )}
      </header>
      {!enabled && !readOnly && !inventoryLocked && <p className="work-order-action__notice">Chỉ có thể nhập hoặc chỉnh sửa vật tư khi Task đang thực hiện.</p>}
      {inventoryLocked && <p className="work-order-action__notice">Vật tư đã khóa. Không thể chỉnh sửa hoặc nhập thêm vật tư vào Task này.</p>}
      {usageLoading && <p className="work-order-action__notice">Đang tải danh sách vật tư...</p>}
      {usageError && (
        <div className="api-feedback api-feedback--error" role="alert">
          Không tải được danh sách vật tư.
          <button className="button button--secondary" onClick={retryUsageLists} type="button">Thử lại</button>
        </div>
      )}
      {!usageLoading && !usageError && usageLists.length === 0 && (
        <p className="work-order-action__notice work-order-action__empty">Task chưa có vật tư được ghi nhận.</p>
      )}
      {!usageLoading && !usageError && usageLists.length > 0 && usageRows.length === 0 && (
        <p className="work-order-action__notice">Chưa có vật tư trong danh sách.</p>
      )}
      {usageRows.length > 0 && (
        <div className="work-order-action__table-wrap">
          <table className="work-order-action__table">
            <thead><tr>
              <th scope="col">Mã vật tư</th>
              <th scope="col">Số lượng đã lấy</th>
              <th scope="col">Số lượng đã dùng</th>
              <th scope="col">Thao tác</th>
            </tr></thead>
            <tbody>
              {usageRows.map(({ list, group }) => {
                const editing = editingRow?.listId === Number(list.id)
                  && editingRow?.itemId === Number(group.itemId)
                const canEdit = enabled && !readOnly && !inventoryLocked && !list.isBlocked && !lockSubmitting
                const canStartEditing = canEdit && (!editingRow || editing)
                return (
                  <tr key={`${list.id}-${group.itemId}`}>
                    <td>
                      <strong>{group.code || `#${group.itemId}`}</strong>
                      {group.name && <small>{group.name}</small>}
                    </td>
                    <td>
                      {editing ? (
                        <div className="work-order-action__quantity-edit">
                          <span>{group.take}</span>
                          <label>
                            <span>Thêm</span>
                            <input
                              aria-label={`Số lượng lấy thêm cho ${group.code || group.itemId}`}
                              disabled={!canEdit || submitting}
                              min="0"
                              onChange={(event) => setQuantityToAddValue(event.target.value)}
                              step="1"
                              type="number"
                              value={quantityToAddValue}
                            />
                          </label>
                        </div>
                      ) : group.take}
                    </td>
                    <td>
                      {editing ? (
                        <input
                          aria-label={`Số lượng đã dùng của ${group.code || group.itemId}`}
                          disabled={!canEdit || submitting}
                          min="0"
                          onChange={(event) => setUsedValue(event.target.value)}
                          step="1"
                          type="number"
                          value={usedValue}
                        />
                      ) : group.used}
                    </td>
                    <td className="work-order-action__table-action-cell">
                      <div className="work-order-action__table-actions">
                        {editing ? (
                          <>
                            <button
                              aria-label={`Lưu vật tư ${group.code || group.itemId}`}
                              className="work-order-action__icon-button"
                              disabled={!canEdit || submitting}
                              onClick={() => handleUpdateUsage(list, group)}
                              title="Lưu thay đổi"
                              type="button"
                            ><Check size={16} /></button>
                            <button
                              aria-label={`Hủy chỉnh sửa vật tư ${group.code || group.itemId}`}
                              className="work-order-action__icon-button"
                              disabled={submitting}
                              onClick={() => setEditingRow(null)}
                              title="Hủy chỉnh sửa"
                              type="button"
                            ><X size={16} /></button>
                          </>
                        ) : canStartEditing ? (
                          <button
                            aria-label={`Chỉnh sửa vật tư ${group.code || group.itemId}`}
                            className="work-order-action__icon-button"
                            disabled={submitting}
                            onClick={() => startEditing(list, group)}
                            title="Chỉnh sửa vật tư"
                            type="button"
                          ><Pencil size={15} /></button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {requireFormOpen && (
        <form className="work-order-action__form" onSubmit={handleCreateRequireItem}>
          <h4>Yêu cầu vật tư</h4>
          <label><FieldTitle optional>Vật tư trong danh mục</FieldTitle>
            <SearchableSelect
              disabled={itemsLoading || itemsError}
              name="itemId"
              options={items.map((item) => ({
                value: String(item.id),
                label: itemLabel(item),
                searchText: `${item.code ?? ''} ${item.name ?? ''}`,
              }))}
              placeholder={itemsLoading ? 'Đang tải vật tư...' : 'Chọn vật tư (không bắt buộc)'}
            />
          </label>
          <label><FieldTitle optional>Số lượng</FieldTitle>
            <input min="1" name="quantity" step="1" type="number" />
          </label>
          <label><FieldTitle optional>Lý do</FieldTitle>
            <input name="reason" type="text" />
          </label>
          <label><FieldTitle optional>Mô tả vật tư cần yêu cầu</FieldTitle>
            <textarea name="requires" rows={3} />
          </label>
          {itemsError && (
            <div className="api-feedback api-feedback--error" role="alert">
              Không tải được danh sách vật tư.
              <button className="button button--secondary" onClick={retryInventoryItems} type="button">Thử lại</button>
            </div>
          )}
          <div className="work-order-action__form-actions">
            <button className="button button--primary" disabled={requireSubmitting} type="submit">
              {requireSubmitting ? 'Đang gửi...' : 'Gửi yêu cầu'}
            </button>
            <button className="button button--secondary" disabled={requireSubmitting} onClick={() => setRequireFormOpen(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      {formOpen && (
        <form className="work-order-action__form" onSubmit={handleCreateUsage}>
          <h4>Thêm vật tư</h4>
          <div className="work-order-action__table-wrap">
            <table className="work-order-action__table">
              <thead><tr>
                <th scope="col">Mã vật tư</th>
                <th scope="col">Số lượng đã lấy</th>
                <th scope="col">Số lượng đã dùng</th>
                <th scope="col">Thao tác</th>
              </tr></thead>
              <tbody>
                {draftRows.map((row) => {
                  const otherSelectedItems = new Set(draftRows.filter((item) => item.key !== row.key).map((item) => item.itemId))
                  const availableItems = items.filter((item) => Number(item.stock) > 0 && !otherSelectedItems.has(String(item.id)))
                  const selectedItem = items.find((item) => String(item.id) === row.itemId)
                  const selectedLabel = selectedItem ? itemLabel(selectedItem) : 'vật tư'
                  return (
                    <tr key={row.key}>
                      <td>
                        <label className="work-order-action__table-select">
                          <span className="sr-only">Tìm và chọn mã vật tư</span>
                          <SearchableSelect
                            disabled={!enabled || itemsLoading || itemsError || !availableItems.length}
                            name={`item-${row.key}`}
                            onChange={(itemId) => setDraftRows((rows) => rows.map((draft) => draft.key === row.key ? { ...draft, itemId } : draft))}
                            options={availableItems.map((item) => ({
                              value: String(item.id),
                              label: itemLabel(item),
                              searchText: `${item.code ?? ''} ${item.name ?? ''}`,
                            }))}
                            portalOptions
                            placeholder={itemsLoading ? 'Đang tải vật tư...' : availableItems.length ? 'Nhập mã hoặc tên vật tư' : 'Không còn vật tư phù hợp'}
                            required
                            value={row.itemId}
                          />
                        </label>
                      </td>
                      <td>
                        <input
                          aria-label={`Số lượng đã lấy của ${selectedLabel}`}
                          disabled={!enabled || inventoryLocked || lockSubmitting}
                          min="1"
                          onChange={(event) => setDraftRows((rows) => rows.map((draft) => draft.key === row.key ? { ...draft, quantity: event.target.value } : draft))}
                          required
                          step="1"
                          type="number"
                          value={row.quantity}
                        />
                      </td>
                      <td>
                        <input
                          aria-label={`Số lượng đã dùng của ${selectedLabel}`}
                          disabled={!enabled || inventoryLocked || lockSubmitting}
                          min="0"
                          onChange={(event) => setDraftRows((rows) => rows.map((draft) => draft.key === row.key ? { ...draft, used: event.target.value } : draft))}
                          required
                          step="1"
                          type="number"
                          value={row.used}
                        />
                      </td>
                      <td className="work-order-action__table-actions">
                        {draftRows.length > 1 && (
                          <button
                            aria-label={`Xóa ${selectedLabel} khỏi danh sách`}
                            className="work-order-action__icon-button is-danger"
                            disabled={!enabled || submitting}
                            onClick={() => setDraftRows((rows) => rows.filter((draft) => draft.key !== row.key))}
                            title="Xóa dòng"
                            type="button"
                          ><X size={15} /></button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {itemsError && (
            <div className="api-feedback api-feedback--error" role="alert">
              Không tải được danh sách vật tư.
              <button className="button button--secondary" onClick={retryInventoryItems} type="button">Thử lại</button>
            </div>
          )}
          {!itemsLoading && !itemsError && !items.some((item) => Number(item.stock) > 0) && <p className="work-order-action__notice">Không còn vật tư trong kho để cấp cho Task.</p>}
          <div className="work-order-action__form-actions">
            <button className="button button--secondary" disabled={!enabled || submitting || itemsLoading || itemsError} onClick={addDraftRow} type="button">Thêm dòng</button>
            <button className="button button--primary" disabled={!enabled || inventoryLocked || lockSubmitting || submitting || itemsLoading || itemsError || !items.some((item) => Number(item.stock) > 0)} type="submit">{submitting ? 'Đang lưu...' : 'Nhập vật tư'}</button>
            <button className="button button--secondary" disabled={submitting} onClick={() => setFormOpen(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
    </section>
  )
}
