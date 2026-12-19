import { useId, useState } from 'react'

export default function useFilterPanel() {
  const [isOpen, setIsOpen] = useState(true)
  const panelId = useId()

  return {
    isOpen,
    panelId,
    toggle: () => setIsOpen((current) => !current),
  }
}
