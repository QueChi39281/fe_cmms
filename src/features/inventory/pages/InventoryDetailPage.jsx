import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Camera, Pencil, Save, Trash2, Upload } from 'lucide-react'
import ImageThumbnail from '../../../components/common/ImageThumbnail.jsx'
import { useApi } from '../../../hooks/useApi.js'
import {
  deleteInventoryImage,
  updateInventoryItem,
  uploadInventoryImage,
} from '../../../services/api/inventory.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { formatDate } from '../../../utils/formatters.js'
import { getImageUploadError, IMAGE_UPLOAD_ACCEPT } from '../../../utils/imageUploadConstraints.js'

export default function InventoryDetailPage({ role }) {
  const { itemId } = useParams()
  const { data: item, loading, error, reload } = useApi(`/items/${encodeURIComponent(itemId)}`)
  const [editing, setEditing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [imageUploading, setImageUploading] = useState(false)
  const [deletingImageId, setDeletingImageId] = useState(null)
  const imageInput = useRef(null)
  const imageCaptureInput = useRef(null)
  const canManage = role.id === 'admin' || role.id === 'manager'
  const isEditing = editing && canManage

  if (loading) {
    return <section className="resource-page"><p className="api-table-state">Đang tải hồ sơ vật tư...</p></section>
  }
  if (error) {
    return (
      <section className="resource-page">
        <div className="api-feedback api-feedback--error" role="status">Không thể tải hồ sơ vật tư.</div>
        <button className="button button--secondary" onClick={reload} type="button">Thử tải lại</button>
      </section>
    )
  }
  if (!item) return <section className="resource-page"><p className="api-table-state">Không tìm thấy vật tư.</p></section>

  const details = [
    { label: 'Mã vật tư', field: 'code', value: item.code },
    { label: 'Tên vật tư', field: 'name', value: item.name },
    { label: 'Nhà sản xuất', value: [item.manufacturer?.code, item.manufacturer?.name].filter(Boolean).join(' — ') },
    { label: 'Nhà cung cấp', value: [item.supplier?.code, item.supplier?.name].filter(Boolean).join(' — ') },
    { label: 'Đơn vị tính', field: 'unit', value: item.unit },
    { label: 'Tồn kho', value: `${item.stock ?? 0} ${item.unit ?? ''}`.trim() },
    { label: 'Tồn tối thiểu', field: 'minimum', value: item.minimum },
    { label: 'Tình trạng', value: item.isLow ? 'Sắp hết' : 'Đủ hàng' },
    { label: 'Mô tả', field: 'description', value: item.description, wide: true },
    { label: 'Ngày tạo hồ sơ', value: formatDate(item.createdAt) },
    { label: 'Cập nhật lần cuối', value: formatDate(item.updatedAt) },
  ]

  async function handleUpdate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    try {
      await updateInventoryItem(item.id, {
        name: String(formData.get('name')).trim(),
        code: String(formData.get('code')).trim(),
        unit: String(formData.get('unit')).trim(),
        description: String(formData.get('description')).trim(),
        ...(formData.get('minimum') ? { minimum: Number(formData.get('minimum')) } : {}),
      })
      setEditing(false)
      notifyToast('success', 'Đã cập nhật thông tin vật tư.')
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleImageUpload(event) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!files.length) return

    setImageUploading(true)
    let uploadedCount = 0
    const failures = []
    try {
      for (const file of files) {
        const validationError = getImageUploadError(file)
        if (validationError) {
          failures.push(`${file.name}: ${validationError}`)
          continue
        }
        try {
          await uploadInventoryImage(item.id, file)
          uploadedCount += 1
        } catch (requestError) {
          failures.push(`${file.name}: ${requestError.message}`)
        }
      }

      if (uploadedCount) {
        reload()
        notifyToast('success', `Đã tải lên ${uploadedCount} ảnh vật tư.`)
      }
      if (failures.length) notifyRequestError(new Error(failures.join('\n')))
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setImageUploading(false)
    }
  }

  async function handleImageDelete(imageId) {
    setDeletingImageId(imageId)
    try {
      await deleteInventoryImage(item.id, imageId)
      reload()
      notifyToast('success', 'Đã xóa ảnh vật tư.')
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setDeletingImageId(null)
    }
  }

  const imageActionsDisabled = imageUploading || deletingImageId !== null

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>{item.code}</h1><p className="page-description">{item.name || 'Chi tiết vật tư'}</p></div>
        <div className="inventory-detail__header-actions">
          {canManage && !isEditing && (
            <button className="button button--primary" onClick={() => setEditing(true)} type="button">
              <Pencil size={14} /> Chỉnh sửa
            </button>
          )}
          {isEditing && (
            <>
              <button
                className="button button--primary"
                disabled={submitting || imageActionsDisabled}
                form="inventory-detail-edit-form"
                type="submit"
              >
                <Save size={14} /> {submitting ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
              <button
                className="button button--secondary"
                disabled={submitting || imageActionsDisabled}
                onClick={() => setEditing(false)}
                type="button"
              >Hủy</button>
            </>
          )}
          <Link className="button button--secondary" to={`/${role.id}/inventory`}>Quay lại danh sách</Link>
        </div>
      </div>
      <section className="panel inventory-detail-panel">
        <div className="inventory-detail-layout">
          <section className="inventory-detail-information">
            <div className="panel__header"><div><h2>Thông tin vật tư</h2></div></div>
            <form id="inventory-detail-edit-form" onSubmit={handleUpdate}>
              <dl className="detail-grid inventory-detail-grid">
                {details.map(({ label, field, value, wide }) => (
                  <div className={`detail-field${wide ? ' inventory-detail-field--wide' : ''}`} key={label}>
                    <dt>{label}</dt>
                    <dd className={isEditing && !field ? 'inventory-detail__readonly' : undefined}>
                      {isEditing && field === 'description' ? (
                        <textarea className="inventory-detail__input inventory-detail__input--description" defaultValue={value ?? ''} name={field} />
                      ) : isEditing && field === 'minimum' ? (
                        <input className="inventory-detail__input" defaultValue={value ?? ''} min="1" name={field} type="number" />
                      ) : isEditing && field ? (
                        <input className="inventory-detail__input" defaultValue={value ?? ''} name={field} required />
                      ) : value === null || value === undefined || value === '' ? '—' : value}
                    </dd>
                  </div>
                ))}
              </dl>
            </form>
          </section>
          <section aria-label="Ảnh vật tư" className="inventory-image-manager inventory-detail-images">
            <h3>Ảnh vật tư</h3>
            {item.images?.length > 0 ? item.images.map((image, index) => (
              <div className="inventory-image-manager__item" key={image.id}>
                <span className="inventory-image-manager__preview">
                  <ImageThumbnail alt={image.fileName || `Ảnh vật tư ${index + 1}`} openOnClick src={image.url} />
                  {isEditing && <span>{image.fileName || 'Ảnh vật tư'}</span>}
                </span>
                {isEditing && (
                  <button
                    className="button button--secondary"
                    disabled={imageActionsDisabled}
                    onClick={() => handleImageDelete(image.id)}
                    type="button"
                  >
                    {deletingImageId === image.id ? 'Đang xóa...' : <><Trash2 size={14} /> Xóa</>}
                  </button>
                )}
              </div>
            )) : <p>Không có ảnh vật tư.</p>}
            {isEditing && (
              <>
                <p className="page-description">Hỗ trợ JPG, PNG, WEBP; tối đa 5 MB mỗi ảnh. Có thể chọn nhiều ảnh.</p>
                <input accept={IMAGE_UPLOAD_ACCEPT} hidden multiple onChange={handleImageUpload} ref={imageInput} type="file" />
                <input accept={IMAGE_UPLOAD_ACCEPT} capture="environment" hidden onChange={handleImageUpload} ref={imageCaptureInput} type="file" />
                <div className="row-actions">
                  <button className="button button--secondary" disabled={imageActionsDisabled} onClick={() => imageInput.current?.click()} type="button">
                    <Upload size={15} />{imageUploading ? 'Đang tải ảnh...' : 'Chọn ảnh tải lên'}
                  </button>
                  <button className="button button--secondary" disabled={imageActionsDisabled} onClick={() => imageCaptureInput.current?.click()} type="button">
                    <Camera size={15} /> Chụp ảnh
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </section>
    </section>
  )
}
