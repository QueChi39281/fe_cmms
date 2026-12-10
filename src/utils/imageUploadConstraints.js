const SUPPORTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export const IMAGE_UPLOAD_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024

export function getImageUploadError(file) {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) {
    return 'Hãy chọn một ảnh hợp lệ.'
  }
  if (!SUPPORTED_IMAGE_TYPES.has(file.type)) {
    return 'Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP.'
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return 'Ảnh vượt quá dung lượng tối đa 5 MB.'
  }
  return null
}
