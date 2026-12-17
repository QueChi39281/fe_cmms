import { X } from 'lucide-react'
import './ClearableFilter.css'

export default function ClearableFilter({ value, label, onClear, kind = 'input', children }) {
  const hasValue = value !== undefined && value !== null && String(value) !== ''

  return (
    <span className={`filter-clearable filter-clearable--${kind}`}>
      {children}
      {hasValue && (
        <button
          aria-label={`Xóa điều kiện ${label}`}
          className="filter-clearable__button"
          onClick={onClear}
          title={`Xóa điều kiện ${label}`}
          type="button"
        ><X aria-hidden="true" size={14} /></button>
      )}
    </span>
  )
}
