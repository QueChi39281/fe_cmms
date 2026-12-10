import { useState } from 'react'
import './ImageThumbnail.css'

export default function ImageThumbnail({ src, alt = 'Hình ảnh', openOnClick = false }) {
  const [showUrl, setShowUrl] = useState(false)

  if (!src) return null

  return (
    <span className="image-thumbnail">
      {openOnClick ? (
        <a
          aria-label={`Mở ${alt} trong tab mới`}
          className="image-thumbnail__button"
          href={src}
          rel="noreferrer"
          target="_blank"
          title="Mở ảnh trong tab mới"
        >
          <img alt={alt} src={src} />
        </a>
      ) : (
        <button
          aria-label={showUrl ? 'Ẩn đường dẫn hình ảnh' : 'Hiển thị đường dẫn hình ảnh'}
          className="image-thumbnail__button"
          onClick={() => setShowUrl((visible) => !visible)}
          type="button"
        >
          <img alt={alt} src={src} />
        </button>
      )}
      {!openOnClick && showUrl && <a className="image-thumbnail__url" href={src} rel="noreferrer" target="_blank">{src}</a>}
    </span>
  )
}
