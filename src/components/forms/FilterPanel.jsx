import { SlidersHorizontal } from 'lucide-react'
import './FilterPanel.css'

export function FilterPanelToggle({ panel }) {
  const toggleLabel = panel.isOpen ? 'Ẩn bộ lọc' : 'Hiện bộ lọc'

  return (
    <button
      aria-controls={panel.panelId}
      aria-expanded={panel.isOpen}
      aria-label={toggleLabel}
      className="filter-panel__toggle"
      onClick={panel.toggle}
      title={toggleLabel}
      type="button"
    >
      <SlidersHorizontal aria-hidden="true" size={17} />
    </button>
  )
}

export default function FilterPanel({ children, panel, className = '' }) {
  const panelClassName = ['filter-panel', className].filter(Boolean).join(' ')

  return (
    <div className={panelClassName}>
      <div className="filter-panel__content" hidden={!panel.isOpen} id={panel.panelId}>
        {children}
      </div>
    </div>
  )
}
