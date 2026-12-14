import { useEffect, useRef, useState } from 'react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import SearchableSelect from '../../../components/forms/SearchableSelect.jsx'
import { getEmployees } from '../../../services/api/employees.js'
import {
  createInventoryUsageList,
  getInventoryItems,
  getInventoryUsageLists,
  updateInventoryUsageList,
} from '../../../services/api/inventory.js'
import { handoverRequestsApi } from '../../../services/api/deviceOperations.js'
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

function employeeLabel(employee) {
  const name = employee.user?.fullname ?? employee.user?.username ?? employee.fullname ?? employee.fullName ?? employee.name
  const code = employee.code ?? employee.employeeCode
  return [code, name].filter(Boolean).join(' — ') || 'Nhân viên chưa có tên'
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
  return [item.code, item.name].filter(Boolean).join(' — ') || 'Linh kiện chưa có tên'
}

export function TaskRetrieveHandoverPanel({ task, employeeId }) {
  const [open, setOpen] = useState(false)
  const [currentEmployeeId] = useState(() => employeeId ?? getEmployeeIdFromToken())
  const [receivers, setReceivers] = useState([])
  const [receiversLoading, setReceiversLoading] = useState(false)
  const [receiversError, setReceiversError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [receiverId, setReceiverId] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return undefined
    let active = true
    fetchAllPages(getEmployees, 'nhân viên')
      .then((items) => {
        if (active) setReceivers(items)
      })
      .catch(() => {
        if (active) setReceiversError(true)
      })
      .finally(() => active && setReceiversLoading(false))
    return () => { active = false }
  }, [open, reloadKey])

  function toggleForm() {
    if (open) {
      setOpen(false)
      return
    }
    setReceiversLoading(true)
    setReceiversError(false)
    setOpen(true)
  }

  function retryReceivers() {
    setReceiversLoading(true)
    setReceiversError(false)
    setReloadKey((key) => key + 1)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!currentEmployeeId) {
      notifyToast('error', 'Không xác định được nhân viên đang đăng nhập. Vui lòng đăng nhập lại.')
      return
    }
    const selectedReceiverId = Number(receiverId)
    if (!Number.isSafeInteger(selectedReceiverId) || selectedReceiverId <= 0) {
      notifyToast('error', 'Vui lòng chọn người nhận bàn giao.')
      return
    }
    setSubmitting(true)
    try {
      await handoverRequestsApi.create({
        deviceId: Number(task.deviceId),
        deliverId: currentEmployeeId,
        receiverId: selectedReceiverId,
        type: 'retrieve',
        taskId: Number(task.id),
      })
      notifyToast('success', 'Đã tạo biên bản thu hồi cho Task.')
      setOpen(false)
      setReceiverId('')
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section aria-label="Biên bản thu hồi" className="work-order-action">
      <button
        className="button button--secondary"
        disabled={!task.deviceId || submitting}
        onClick={toggleForm}
        type="button"
      >{open ? 'Đóng biểu mẫu thu hồi' : 'Tạo biên bản thu hồi'}</button>
      {task.deviceId && <p className="work-order-action__notice">Thiết bị và Task được điền tự động; người giao là bạn.</p>}
      {!task.deviceId && <p className="work-order-action__notice">Task chưa liên kết thiết bị để lập biên bản thu hồi.</p>}
      {open && (
        <form className="work-order-action__form" onSubmit={handleSubmit}>
          <label><FieldTitle required>Người nhận</FieldTitle>
            <SearchableSelect
              disabled={receiversLoading || receiversError || !receivers.length}
              name="receiverId"
              onChange={setReceiverId}
              options={receivers.map((employee) => ({
                value: String(employee.id),
                label: employeeLabel(employee),
                searchText: `${employee.code ?? employee.employeeCode ?? ''} ${employee.user?.fullname ?? employee.user?.username ?? employee.fullname ?? employee.fullName ?? employee.name ?? ''}`,
              }))}
              placeholder={receiversLoading ? 'Đang tải nhân viên...' : receivers.length ? 'Chọn người nhận' : 'Chưa có nhân viên'}
              required
              value={receiverId}
            />
          </label>
          <div className="work-order-action__form-actions">
            {receiversError && (
              <div className="api-feedback api-feedback--error" role="alert">
                Không tải được danh sách nhân viên.
                <button className="button button--secondary" onClick={retryReceivers} type="button">Thử lại</button>
              </div>
            )}
            <button className="button button--primary" disabled={submitting || receiversLoading || receiversError || !receivers.length} type="submit">
              {submitting ? 'Đang tạo...' : 'Tạo biên bản'}
            </button>
            <button className="button button--secondary" disabled={submitting} onClick={() => setOpen(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
    </section>
  )
}

export function TaskInventoryUsagePanel({ task, enabled, readOnly = false }) {
  const [usageLists, setUsageLists] = useState([])
  const [usageLoading, setUsageLoading] = useState(true)
  const [usageError, setUsageError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [items, setItems] = useState([])
  const [itemsLoading, setItemsLoading] = useState(false)
  const [itemsError, setItemsError] = useState(false)
  const [itemsReloadKey, setItemsReloadKey] = useState(0)
  const [draftRows, setDraftRows] = useState([{ key: 'first', itemId: '', quantity: '1' }])
  const draftKey = useRef(1)
  const [editingListId, setEditingListId] = useState(null)
  const [usedValues, setUsedValues] = useState({})
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    fetchAllPages(getInventoryUsageLists, 'danh sách linh kiện đã dùng', { taskId: String(task.id) })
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
    if (!formOpen) return undefined
    let active = true
    fetchAllPages(getInventoryItems, 'linh kiện')
      .then((loadedItems) => {
        if (active) setItems(loadedItems)
      })
      .catch(() => {
        if (active) setItemsError(true)
      })
      .finally(() => active && setItemsLoading(false))
    return () => { active = false }
  }, [formOpen, itemsReloadKey])

  function addDraftRow() {
    draftKey.current += 1
    setDraftRows((rows) => [...rows, { key: String(draftKey.current), itemId: '', quantity: '1' }])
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
    setItemsLoading(true)
    setItemsError(false)
    setFormOpen(true)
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
      notifyToast('error', `${result.shortageItems.length} loại linh kiện không đủ số lượng tồn kho yêu cầu.`)
    }
    if (result.notFoundItemIds?.length) {
      notifyToast('error', 'Một số linh kiện không còn tồn tại. Vui lòng tải lại danh sách và thử lại.')
    }
  }

  async function handleCreateUsage(event) {
    event.preventDefault()
    if (!enabled) return
    const requestedItems = draftRows.map((row) => ({
      itemId: Number(row.itemId),
      requestedQuantity: Number(row.quantity),
    }))
    if (requestedItems.some((item) => !Number.isSafeInteger(item.itemId) || item.itemId <= 0
      || !Number.isSafeInteger(item.requestedQuantity) || item.requestedQuantity <= 0)
      || new Set(requestedItems.map((item) => item.itemId)).size !== requestedItems.length) {
      notifyToast('error', 'Chọn linh kiện khác nhau và nhập số lượng hợp lệ cho từng loại.')
      return
    }
    setSubmitting(true)
    try {
      const result = await createInventoryUsageList({
        taskId: Number(task.id),
        requestedItems,
      })
      if (!result?.view) {
        notifyAllocationIssues(result ?? {})
        if (!result?.shortageItems?.length && !result?.notFoundItemIds?.length) {
          notifyToast('error', 'Chưa thể tạo danh sách linh kiện đã dùng.')
        }
        return
      }

      replaceUsageList(result.view)
      setFormOpen(false)
      setDraftRows([{ key: 'first', itemId: '', quantity: '1' }])
      notifyAllocationIssues(result)
      if (result.successfulItems?.length) {
        try {
          const update = await updateInventoryUsageList(result.view.id, {
            items: result.successfulItems.map((item) => ({
              itemId: item.itemId,
              used: item.allocatedQuantity,
            })),
          })
          if (!update?.view) throw new Error('Không nhận được danh sách linh kiện đã cập nhật.')
          replaceUsageList(update.view)
          notifyToast('success', 'Đã ghi nhận linh kiện đã dùng cho Task.')
        } catch (error) {
          notifyRequestError(error)
          setReloadKey((key) => key + 1)
        }
      } else {
        notifyToast('error', 'Không có linh kiện nào được cấp cho Task.')
      }
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  function startEditing(list) {
    const groups = groupUsageDetails(list.details)
    setEditingListId(Number(list.id))
    setUsedValues(Object.fromEntries(groups.map((group) => [String(group.itemId), String(group.used)])))
  }

  async function handleUpdateUsage(event, list) {
    event.preventDefault()
    if (!enabled || list.isBlocked) return
    const groups = groupUsageDetails(list.details)
    const updatedItems = groups.map((group) => ({
      itemId: group.itemId,
      used: Number(usedValues[group.itemId]),
    }))
    if (updatedItems.some((item, index) => !Number.isSafeInteger(item.used) || item.used < 0 || item.used > groups[index].take)) {
      notifyToast('error', 'Số lượng đã dùng phải là số nguyên từ 0 đến số lượng đã cấp.')
      return
    }
    setSubmitting(true)
    try {
      const result = await updateInventoryUsageList(list.id, { items: updatedItems })
      if (!result?.view) throw new Error('Không nhận được danh sách linh kiện đã cập nhật.')
      replaceUsageList(result.view)
      setEditingListId(null)
      notifyToast('success', 'Đã cập nhật số lượng linh kiện đã dùng.')
      notifyAllocationIssues(result)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section aria-label="Linh kiện đã sử dụng" className="work-order-action work-order-action--inventory">
      <header className="work-order-action__heading">
        <div>
          <h3>Linh kiện đã sử dụng</h3>
        </div>
        {!readOnly && (
          <button
            className="button button--secondary"
            disabled={!enabled || submitting}
            onClick={toggleUsageForm}
            type="button"
          >{formOpen ? 'Đóng biểu mẫu' : 'Nhập linh kiện đã dùng'}</button>
        )}
      </header>
      {!enabled && !readOnly && <p className="work-order-action__notice">Chỉ có thể nhập hoặc chỉnh sửa linh kiện khi Task đang thực hiện.</p>}
      {usageLoading && <p className="work-order-action__notice">Đang tải danh sách linh kiện...</p>}
      {usageError && (
        <div className="api-feedback api-feedback--error" role="alert">
          Không tải được danh sách linh kiện đã dùng.
          <button className="button button--secondary" onClick={retryUsageLists} type="button">Thử lại</button>
        </div>
      )}
      {!usageLoading && !usageError && usageLists.length === 0 && (
        <p className="work-order-action__notice work-order-action__empty">Task chưa có linh kiện được ghi nhận.</p>
      )}
      {formOpen && (
        <form className="work-order-action__form" onSubmit={handleCreateUsage}>
          <h4>Thêm linh kiện đã dùng</h4>
          {draftRows.map((row) => {
            const otherSelectedItems = new Set(draftRows.filter((item) => item.key !== row.key).map((item) => item.itemId))
            const availableItems = items.filter((item) => Number(item.stock) > 0 && !otherSelectedItems.has(String(item.id)))
            return (
              <div className="work-order-action__draft-row" key={row.key}>
                <label><FieldTitle required>Linh kiện</FieldTitle>
                  <SearchableSelect
                    disabled={!enabled || itemsLoading || itemsError || !availableItems.length}
                    name={`item-${row.key}`}
                    onChange={(itemId) => setDraftRows((rows) => rows.map((draft) => draft.key === row.key ? { ...draft, itemId } : draft))}
                    options={availableItems.map((item) => ({
                      value: String(item.id),
                      label: itemLabel(item),
                      searchText: `${item.code ?? ''} ${item.name ?? ''}`,
                    }))}
                    placeholder={itemsLoading ? 'Đang tải linh kiện...' : availableItems.length ? 'Chọn linh kiện' : 'Không còn linh kiện phù hợp'}
                    required
                    value={row.itemId}
                  />
                </label>
                <label><FieldTitle required>Số lượng đã dùng</FieldTitle>
                  <input
                    disabled={!enabled}
                    min="1"
                    onChange={(event) => setDraftRows((rows) => rows.map((draft) => draft.key === row.key ? { ...draft, quantity: event.target.value } : draft))}
                    required
                    step="1"
                    type="number"
                    value={row.quantity}
                  />
                </label>
                {draftRows.length > 1 && <button aria-label="Xóa linh kiện khỏi danh sách" className="button button--secondary" disabled={!enabled || submitting} onClick={() => setDraftRows((rows) => rows.filter((draft) => draft.key !== row.key))} type="button">Xóa</button>}
              </div>
            )
          })}
          {itemsError && (
            <div className="api-feedback api-feedback--error" role="alert">
              Không tải được danh sách linh kiện.
              <button className="button button--secondary" onClick={retryInventoryItems} type="button">Thử lại</button>
            </div>
          )}
          {!itemsLoading && !itemsError && !items.some((item) => Number(item.stock) > 0) && <p className="work-order-action__notice">Không còn linh kiện trong kho để cấp cho Task.</p>}
          <div className="work-order-action__form-actions">
            <button className="button button--secondary" disabled={!enabled || submitting || itemsLoading || itemsError} onClick={addDraftRow} type="button">Thêm dòng</button>
            <button className="button button--primary" disabled={!enabled || submitting || itemsLoading || itemsError || !items.some((item) => Number(item.stock) > 0)} type="submit">{submitting ? 'Đang lưu...' : 'Lưu linh kiện'}</button>
            <button className="button button--secondary" disabled={submitting} onClick={() => setFormOpen(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      <div className="work-order-action__lists">
        {usageLists.map((list, index) => {
          const groups = groupUsageDetails(list.details)
          const editing = editingListId === Number(list.id)
          const canEdit = enabled && !list.isBlocked
          return (
            <article className="work-order-action__list" key={list.id}>
              <header>
                <strong>{usageLists.length > 1 ? `Danh sách linh kiện đã dùng ${index + 1}` : 'Danh sách linh kiện đã dùng'}</strong>
                {list.isBlocked && <span className="work-order-action__blocked">Đã khóa</span>}
              </header>
              {!groups.length && <p className="work-order-action__notice">Chưa có linh kiện trong danh sách.</p>}
              {editing ? (
                <form onSubmit={(event) => handleUpdateUsage(event, list)}>
                  <div className="work-order-action__item-list">
                    {groups.map((group) => (
                      <label className="work-order-action__item" key={group.itemId}>
                        <span><strong>{[group.code, group.name].filter(Boolean).join(' — ') || 'Linh kiện'}</strong><small>Đã cấp: {group.take}</small></span>
                        <span className="work-order-action__used-input"><FieldTitle required>Đã dùng</FieldTitle><input
                          disabled={!canEdit || submitting || list.isBlocked}
                          max={group.take}
                          min="0"
                          onChange={(event) => setUsedValues((values) => ({ ...values, [group.itemId]: event.target.value }))}
                          required
                          step="1"
                          type="number"
                          value={usedValues[group.itemId] ?? '0'}
                        /></span>
                      </label>
                    ))}
                  </div>
                  <div className="work-order-action__form-actions">
                    <button className="button button--primary" disabled={!canEdit || submitting || list.isBlocked} type="submit">{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
                    <button className="button button--secondary" disabled={submitting} onClick={() => setEditingListId(null)} type="button">Hủy</button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="work-order-action__item-list">
                    {groups.map((group) => (
                      <div className="work-order-action__item" key={group.itemId}>
                        <span><strong>{[group.code, group.name].filter(Boolean).join(' — ') || 'Linh kiện'}</strong><small>Đã cấp: {group.take}</small></span>
                        <span>Đã dùng: {group.used}</span>
                      </div>
                    ))}
                  </div>
                  <button className="button button--secondary" disabled={!canEdit || submitting || !groups.length} onClick={() => startEditing(list)} type="button">Chỉnh sửa số lượng đã dùng</button>
                </>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
