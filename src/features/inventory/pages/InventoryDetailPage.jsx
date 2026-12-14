import { Link, useParams } from 'react-router-dom'
import ImageThumbnail from '../../../components/common/ImageThumbnail.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { formatDate } from '../../../utils/formatters.js'

export default function InventoryDetailPage({ role }) {
  const { itemId } = useParams()
  const { data: item, loading, error, reload } = useApi(`/items/${encodeURIComponent(itemId)}`)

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
    ['Mã vật tư', item.code],
    ['Tên vật tư', item.name],
    ['Nhà sản xuất', [item.manufacturer?.code, item.manufacturer?.name].filter(Boolean).join(' — ')],
    ['Nhà cung cấp', [item.supplier?.code, item.supplier?.name].filter(Boolean).join(' — ')],
    ['Đơn vị tính', item.unit],
    ['Tồn kho', `${item.stock ?? 0} ${item.unit ?? ''}`.trim()],
    ['Tồn tối thiểu', item.minimum],
    ['Tình trạng', item.isLow ? 'Sắp hết' : 'Đủ hàng'],
    ['Mô tả', item.description],
    ['Ngày tạo hồ sơ', formatDate(item.createdAt)],
    ['Cập nhật lần cuối', formatDate(item.updatedAt)],
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>{item.code}</h1><p className="page-description">{item.name || 'Chi tiết vật tư'}</p></div>
        <Link className="button button--secondary" to={`/${role.id}/inventory`}>Quay lại danh sách</Link>
      </div>
      <section className="panel inventory-detail-panel">
        <div className="inventory-detail-layout">
          <section className="inventory-detail-information">
            <div className="panel__header"><div><h2>Thông tin vật tư</h2></div></div>
            <dl className="detail-grid inventory-detail-grid">
              {details.map(([label, value]) => (
                <div className="detail-field" key={label}>
                  <dt>{label}</dt>
                  <dd>{value === null || value === undefined || value === '' ? '—' : value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-label="Ảnh vật tư" className="inventory-image-manager inventory-detail-images">
            <h3>Ảnh vật tư</h3>
            {item.images?.length > 0 ? item.images.map((image, index) => (
              <div className="inventory-image-manager__item" key={image.id}>
                <span className="inventory-image-manager__preview">
                  <ImageThumbnail alt={image.fileName || `Ảnh vật tư ${index + 1}`} openOnClick src={image.url} />
                </span>
              </div>
            )) : <p>Không có ảnh vật tư.</p>}
          </section>
        </div>
      </section>
    </section>
  )
}
