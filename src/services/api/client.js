const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'
export const getApiUrl = (path) => `${API_BASE_URL}${path}`

function createApiError(message) {
  const error = new Error(message)
  error.isApiError = true
  return error
}

const backendErrorTranslations = {
  'Wrong username or password': 'Tên đăng nhập hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.',
  'Wrong current password': 'Mật khẩu hiện tại không đúng. Vui lòng thử lại.',
  'Invalid or expired token': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'Missing access token': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'Access token must have a valid expiration': 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.',
  'Invalid or expired refresh token': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'Invalid refresh token': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'User is not permitted to access': 'Tài khoản của bạn không được phép truy cập.',
  'User is inactive or no longer exists': 'Tài khoản không hoạt động hoặc không còn tồn tại.',
  'Account has been deactivated': 'Tài khoản đã bị vô hiệu hóa.',
  'Unauthorized action': 'Bạn không có quyền thực hiện thao tác này.',
  'Unauthorized to perform this action': 'Bạn không có quyền thực hiện thao tác này.',
  'ADMIN only': 'Chỉ quản trị viên mới được thực hiện thao tác này.',
  'You can only update your data': 'Bạn chỉ có thể cập nhật thông tin của chính mình.',
  'Cannot change your own role': 'Bạn không thể thay đổi vai trò của chính mình.',
  'Cannot deactivate yourself': 'Bạn không thể vô hiệu hóa tài khoản của chính mình.',
  'Forbid to create acceptance report': 'Bạn không được phép tạo biên bản nghiệm thu.',
  'Forbid to delete this acceptance report': 'Bạn không được phép xóa biên bản nghiệm thu này.',
  'Forbid to delete this assignee': 'Bạn không được phép xóa người được phân công này.',
  'Forbid to confirm this damage report': 'Bạn không được phép xác nhận báo cáo hư hỏng này.',
  'Forbid to delete this dispose proposal': 'Bạn không được phép xóa đề xuất thanh lý này.',
  'Forbid to create task proposal': 'Bạn không được phép tạo đề xuất công việc.',
  'Forbid to delete this task proposal': 'Bạn không được phép xóa đề xuất công việc này.',
  'Forbid to update this ticket': 'Bạn không được phép cập nhật phiếu này.',
  'Cannot assign expertise to other user': 'Bạn không thể gán chuyên môn cho người dùng khác.',
  'Cannot revoke other user expertise': 'Bạn không thể gỡ chuyên môn của người dùng khác.',
  'This assign device request has been confirmed': 'Yêu cầu cấp thiết bị này đã được xác nhận.',
  'Forbid to delete this assign device request': 'Bạn không được phép xóa yêu cầu cấp thiết bị này.',
  'This handover device request has been confirmed': 'Yêu cầu bàn giao thiết bị này đã được xác nhận.',
  'Forbid to update retrieve device request': 'Bạn không được phép cập nhật yêu cầu thu hồi thiết bị này.',
  'Retrieve device request has been confirmed': 'Yêu cầu thu hồi thiết bị này đã được xác nhận.',
  'This require items request has been confirmed': 'Yêu cầu vật tư này đã được xác nhận.',
  'This require items request has been fulfilled': 'Yêu cầu vật tư này đã được đáp ứng.',
  'This require items request must be confirmed first': 'Vui lòng xác nhận yêu cầu vật tư trước.',
  'Cannot update a blocked usage item list': 'Không thể cập nhật danh sách vật tư đang bị khóa.',
  'Acceptance report has already been confirmed': 'Biên bản nghiệm thu đã được xác nhận.',
  'Damage report has already been confirmed': 'Báo cáo hư hỏng đã được xác nhận.',
  'Damage report has been confirmed': 'Báo cáo hư hỏng đã được xác nhận.',
  'Proposal has already been confirmed': 'Đề xuất đã được xác nhận.',
  'Ticket is already confirmed': 'Phiếu đã được xác nhận.',
  'Can only start a TODO task': 'Chỉ có thể bắt đầu công việc đang chờ thực hiện.',
  'Can only end an IN PROGRESS task': 'Chỉ có thể kết thúc công việc đang thực hiện.',
  'Can only cancel a TODO task': 'Chỉ có thể hủy công việc đang chờ thực hiện.',
  'Can only reopen a CANCELLED task': 'Chỉ có thể mở lại công việc đã bị hủy.',
  'Can only evaluate a DONE task': 'Chỉ có thể đánh giá công việc đã hoàn thành.',
  'A task can only be evaluated as PASS or FAIL.': 'Chỉ có thể đánh giá công việc là đạt hoặc không đạt.',
  'This task has not been reviewed yet': 'Công việc này chưa được nghiệm thu.',
  'You do not have permission to create ticket on this device': 'Bạn không có quyền tạo phiếu cho thiết bị này.',
  'Wrong username or password.': 'Tên đăng nhập hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.',
  'Missing assign device request status': 'Vui lòng chọn trạng thái yêu cầu cấp thiết bị.',
  'Both internal value and internal unit must be defined together': 'Vui lòng nhập cả giá trị và đơn vị định kỳ.',
  'Acceptance status is required': 'Vui lòng chọn trạng thái nghiệm thu.',
  'Damage report status is required': 'Vui lòng chọn trạng thái báo cáo hư hỏng.',
  'Proposal status is required': 'Vui lòng chọn trạng thái đề xuất.',
  'Each item update must specify quantityToAdd or used': 'Vui lòng nhập số lượng cần thêm hoặc số lượng đã sử dụng cho từng vật tư.',
  'Only technicians can be assigned to tasks': 'Chỉ có thể phân công kỹ thuật viên vào công việc.',
  'Only assign expertise to TECNICIAN': 'Chỉ có thể gán chuyên môn cho kỹ thuật viên.',
  'User id missing': 'Thiếu thông tin người dùng.',
  'Invalid notification id': 'Thông báo không hợp lệ.',
  'Invalid notification tag': 'Loại thông báo không hợp lệ.',
  'Invalid notification cursor': 'Không thể tải tiếp thông báo. Vui lòng thử lại.',
  'Invalid notification replay limit': 'Không thể tải thông báo. Vui lòng thử lại.',
  'Invalid user id': 'Thông tin người dùng không hợp lệ.',
  'Invalid notification query': 'Thông tin tìm kiếm thông báo không hợp lệ.',
  'Invalid notification page size': 'Số lượng thông báo cần tải không hợp lệ.',
  'Invalid unreadOnly filter': 'Bộ lọc thông báo không hợp lệ.',
  'The maximum depreciation period value must be greater than the minimum depreciation period value': 'Thời gian khấu hao tối đa phải lớn hơn thời gian tối thiểu.',
  'Category code already exists': 'Mã danh mục đã tồn tại.',
  'Employee is no longer working': 'Nhân viên không còn làm việc.',
  'Device is in use': 'Thiết bị đang được sử dụng.',
  'manufacturerId must belong to a MANUFACTURER': 'Nhà sản xuất đã chọn không hợp lệ.',
  'supplierId must belong to a SUPPLIER': 'Nhà cung cấp đã chọn không hợp lệ.',
  'Task stage must be IN PROGRESS': 'Công việc cần ở trạng thái đang thực hiện.',
  'Cannot change type of source that is in use': 'Không thể đổi loại nguồn đang được sử dụng.',
  'Cannot delete source is in use': 'Không thể xóa nguồn đang được sử dụng.',
  'Item code already exists': 'Mã vật tư đã tồn tại.',
  'Can only assign TECHNICIAN to a TODO and CANCELLED task': 'Chỉ có thể phân công kỹ thuật viên cho công việc đang chờ hoặc đã hủy.',
  'Can only create Damage report when task is IN PROGRESS': 'Chỉ có thể tạo báo cáo hư hỏng khi công việc đang thực hiện.',
  'Device is required': 'Vui lòng chọn thiết bị.',
  'Can only create Proposal when task is IN PROGRESS or DONE': 'Chỉ có thể tạo đề xuất khi công việc đang thực hiện hoặc đã hoàn thành.',
  'Cannot pending a dispose proposal': 'Không thể chuyển đề xuất thanh lý về trạng thái chờ.',
  'Cannot pending a task proposal': 'Không thể chuyển đề xuất công việc về trạng thái chờ.',
  'Task already has an attachment': 'Công việc đã có nội dung đính kèm.',
  'Ticket must be confirmed first': 'Vui lòng xác nhận phiếu trước.',
  'Ticket has been resolved': 'Phiếu đã được xử lý.',
  'Ticket is already resolved': 'Phiếu đã được xử lý.',
  'Ticket or device has been attached to another task': 'Phiếu hoặc thiết bị đã được gắn với công việc khác.',
  'Device has been attached to another task': 'Thiết bị đã được gắn với công việc khác.',
  'End must be later than Start': 'Thời gian kết thúc phải sau thời gian bắt đầu.',
  'Task stage changed; reload and retry': 'Trạng thái công việc đã thay đổi. Vui lòng tải lại và thử lại.',
  'This task has no device': 'Công việc này chưa có thiết bị.',
  'Device is currently in another ticket that has not been resolved yet': 'Thiết bị đang thuộc một phiếu khác chưa được xử lý.',
  'Ticket must be confirmed': 'Vui lòng xác nhận phiếu trước.',
  'At least one task associated with this ticket must be evaluated': 'Vui lòng đánh giá ít nhất một công việc trong phiếu.',
  'Cannot assign a new position for an employee that is still working': 'Không thể đổi vị trí khi nhân viên vẫn đang làm việc.',
  'Username existed': 'Tên đăng nhập đã tồn tại.',
  'Email has been used': 'Email đã được sử dụng.',
  'Expertise code already exists': 'Mã chuyên môn đã tồn tại.',
  'RPC request failed': 'Không thể kết nối đến dịch vụ. Vui lòng thử lại sau.',
  'RPC request timed out': 'Dịch vụ phản hồi quá lâu. Vui lòng thử lại sau.',
  'Service not response (timeout)': 'Dịch vụ phản hồi quá lâu. Vui lòng thử lại sau.',
  'Internal server error': 'Đã xảy ra lỗi. Vui lòng thử lại sau.',
}

function translateBackendMessage(message) {
  if (typeof message !== 'string') return null
  const normalizedMessage = message.trim()
  if (!normalizedMessage) return null
  if (/[ăâđêôơưà-ỹ]/i.test(normalizedMessage)) return normalizedMessage
  if (backendErrorTranslations[normalizedMessage]) return backendErrorTranslations[normalizedMessage]

  const deviceStateChange = normalizedMessage.match(/^Cannot change device state from (.+) to (.+)$/)
  if (deviceStateChange) {
    return `Không thể đổi trạng thái thiết bị từ ${deviceStateChange[1]} sang ${deviceStateChange[2]}.`
  }
  const quantityExceeds = normalizedMessage.match(/^Used quantity exceeds take quantity for item (.+)$/)
  if (quantityExceeds) return `Số lượng đã dùng vượt quá số lượng đã xuất của vật tư ${quantityExceeds[1]}.`
  const usedQuantityInvalid = normalizedMessage.match(/^Invalid used quantity for usage detail (.+)$/)
  if (usedQuantityInvalid) return `Số lượng đã dùng không hợp lệ cho vật tư ${usedQuantityInvalid[1]}.`
  const batchChanged = normalizedMessage.match(/^Batch (.+) changed during allocation$/)
  if (batchChanged) return `Thông tin lô ${batchChanged[1]} vừa thay đổi. Vui lòng tải lại và thử lại.`
  const batchInsufficient = normalizedMessage.match(/^Batch quantity is insufficient for item (.+)$/)
  if (batchInsufficient) return `Lô hàng không đủ số lượng cho vật tư ${batchInsufficient[1]}.`
  const stockChanged = normalizedMessage.match(/^Stock changed during allocation for item (.+)$/)
  if (stockChanged) return `Tồn kho của vật tư ${stockChanged[1]} vừa thay đổi. Vui lòng tải lại.`
  const batchInconsistent = normalizedMessage.match(/^Batch (.+) is inconsistent$/)
  if (batchInconsistent) return `Thông tin lô ${batchInconsistent[1]} không nhất quán.`
  const batchReturnFailed = normalizedMessage.match(/^Cannot return quantity to batch (.+)$/)
  if (batchReturnFailed) return `Không thể hoàn trả số lượng vào lô ${batchReturnFailed[1]}.`
  const stockRestoreFailed = normalizedMessage.match(/^Cannot restore stock for item (.+)$/)
  if (stockRestoreFailed) return `Không thể khôi phục tồn kho cho vật tư ${stockRestoreFailed[1]}.`
  const taskStageAction = normalizedMessage.match(/^Forbid to (attach to|delete) (?:a )?(.+) task$/)
  if (taskStageAction) {
    const action = taskStageAction[1] === 'attach to' ? 'đính kèm vào' : 'xóa'
    return `Không thể ${action} công việc ở trạng thái ${taskStageAction[2]}.`
  }

  return null
}

function getLocalizedError(status, message) {
  const messages = Array.isArray(message) ? message : [message]
  const translatedMessages = messages.map(translateBackendMessage)
  if (translatedMessages.length > 0 && translatedMessages.every(Boolean)) {
    return translatedMessages.join(', ')
  }
  if (status === 400) return 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.'
  if (status === 401) return 'Thông tin đăng nhập không hợp lệ hoặc phiên đã hết hạn. Vui lòng kiểm tra lại.'
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.'
  if (status === 404) return 'Không tìm thấy dữ liệu được yêu cầu.'
  if (status === 409) return 'Thao tác không thể thực hiện do dữ liệu đang ở trạng thái không phù hợp.'
  if (status === 422) return 'Dữ liệu gửi lên không thể xử lý. Vui lòng kiểm tra lại.'
  if (status === 502 || status === 503 || status === 504) return 'Dịch vụ hiện không phản hồi. Vui lòng thử lại sau.'
  if (status >= 500) return 'Đã xảy ra lỗi. Vui lòng thử lại sau.'
  return 'Yêu cầu không thành công. Vui lòng thử lại.'
}

let refreshPromise = null

function clearAuthentication() {
  localStorage.removeItem('accessToken')
  localStorage.removeItem('refreshToken')
  localStorage.removeItem('user')
  window.dispatchEvent(new Event('cmms:unauthorized'))
}

async function refreshAccessToken() {
  const refreshToken = localStorage.getItem('refreshToken')
  if (!refreshToken) return null
  if (!refreshPromise) {
    refreshPromise = fetch(getApiUrl('/auth/refresh-token'), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (response) => {
        let result
        try {
          result = response.status === 204 ? null : await response.json()
        } catch {
          throw createApiError('Không thể gia hạn phiên đăng nhập. Vui lòng đăng nhập lại.')
        }
        if (!response.ok) {
          throw createApiError(getLocalizedError(response.status, result?.data?.message ?? result?.message))
        }
        const data = result?.success === true && Object.hasOwn(result, 'data') ? result.data : result
        if (typeof data?.accessToken !== 'string' || !data.accessToken) {
          throw createApiError('Không thể gia hạn phiên đăng nhập. Vui lòng đăng nhập lại.')
        }
        localStorage.setItem('accessToken', data.accessToken)
        if (typeof data.refreshToken === 'string' && data.refreshToken) {
          localStorage.setItem('refreshToken', data.refreshToken)
        }
        return data.accessToken
      })
      .catch((error) => {
        if (error?.isApiError) throw error
        throw createApiError('Không thể làm mới phiên đăng nhập. Vui lòng đăng nhập lại.')
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

export async function refreshApiAccessToken() {
  let token
  try {
    token = await refreshAccessToken()
  } catch (error) {
    clearAuthentication()
    throw error
  }
  if (!token) {
    clearAuthentication()
    throw createApiError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
  }
  return token
}

export async function apiRequest(path, options = {}) {
  async function sendRequest(token) {
    const headers = new Headers(options.headers)
    headers.set('Accept', 'application/json')
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }
    if (token) headers.set('Authorization', `Bearer ${token}`)

    try {
      return await fetch(getApiUrl(path), { ...options, headers })
    } catch {
      throw createApiError('Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối và thử lại.')
    }
  }

  const isAuthAction = ['/auth/login', '/auth/refresh-token', '/auth/change-password']
    .includes(path.split('?')[0])
  let token = localStorage.getItem('accessToken')
  let response = await sendRequest(token)
  if (response.status === 401 && token && !isAuthAction) {
    try {
      token = await refreshAccessToken()
    } catch (refreshError) {
      clearAuthentication()
      throw refreshError
    }
    if (token) response = await sendRequest(token)
  }

  let result
  try {
    result = response.status === 204 ? null : await response.json()
  } catch {
    throw createApiError('Không thể xử lý yêu cầu. Vui lòng thử lại sau.')
  }

  if (!response.ok) {
    const message = result?.data?.message ?? result?.message
    if (response.status === 401 && !isAuthAction) clearAuthentication()
    throw createApiError(getLocalizedError(response.status, message))
  }

  return result?.success === true && Object.hasOwn(result, 'data') ? result.data : result
}
