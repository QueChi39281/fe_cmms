import { useState } from 'react'
import './ImageThumbnail.css'

export default function ImageThumbnail({ src, alt = 'Hình ảnh' }) {
  const [showUrl, setShowUrl] = useState(false)

  if (!src) return null

  return (
    <span className="image-thumbnail">
      <button
        aria-label={showUrl ? 'Ẩn đường dẫn hình ảnh' : 'Hiển thị đường dẫn hình ảnh'}
        className="image-thumbnail__button"
        onClick={() => setShowUrl((visible) => !visible)}
        type="button"
      >
        <img alt={alt} src={src} />
      </button>
      {showUrl && <a className="image-thumbnail__url" href={src} rel="noreferrer" target="_blank">{src}</a>}
    </span>
  )
}
