import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './SearchableSelect.css'

function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLocaleLowerCase('vi')
    .trim()
}

export default function SearchableSelect({
  name,
  options = [],
  value,
  defaultValue = '',
  onChange,
  placeholder = 'Chọn một mục',
  required = false,
  disabled = false,
  className = '',
  portalOptions = false,
  maxOptionsHeight = 220,
  searchMode = 'contains',
}) {
  const controlled = value !== undefined
  const [internalValue, setInternalValue] = useState(String(defaultValue ?? ''))
  const selectedValue = String(controlled ? value ?? '' : internalValue)
  const selectedOption = options.find((option) => String(option.value) === selectedValue)
  const selectedLabel = selectedOption?.label
  const [query, setQuery] = useState(() => selectedOption?.label ?? '')
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const inputRef = useRef(null)
  const activeOptionRef = useRef(null)
  const [optionsStyle, setOptionsStyle] = useState(null)
  const [previousSelection, setPreviousSelection] = useState({ value: selectedValue, label: selectedLabel })
  const listId = useId()
  if (previousSelection.value !== selectedValue || previousSelection.label !== selectedLabel) {
    const previousValue = previousSelection.value
    setPreviousSelection({ value: selectedValue, label: selectedLabel })
    if (selectedValue && selectedLabel && !isOpen) {
      setQuery(selectedLabel)
    } else if (!selectedValue && previousValue) {
      setQuery(selectedLabel ?? '')
    }
  }
  const filteredOptions = options.filter((option) => {
    if (!query) return true
    const normalizedQuery = normalize(query)
    if (searchMode === 'prefix') {
      return normalize(option.searchText ?? option.label)
        .split(/\s+/)
        .some((value) => value.startsWith(normalizedQuery))
    }
    return normalize(`${option.label} ${option.searchText ?? ''}`).includes(normalizedQuery)
  })

  useEffect(() => {
    if (!portalOptions || !isOpen) return undefined

    function updateOptionsPosition() {
      const bounds = inputRef.current?.getBoundingClientRect()
      if (!bounds) return
      const gap = 4
      const spaceBelow = window.innerHeight - bounds.bottom - gap
      const spaceAbove = bounds.top - gap
      const placeAbove = spaceBelow < 160 && spaceAbove > spaceBelow
      const maxHeight = Math.max(80, Math.min(maxOptionsHeight, placeAbove ? spaceAbove : spaceBelow))
      setOptionsStyle({
        position: 'fixed',
        zIndex: 1000,
        left: bounds.left,
        width: bounds.width,
        maxHeight,
        top: placeAbove ? 'auto' : bounds.bottom + gap,
        bottom: placeAbove ? window.innerHeight - bounds.top + gap : 'auto',
      })
    }

    const positionFrame = window.requestAnimationFrame(updateOptionsPosition)
    window.addEventListener('resize', updateOptionsPosition)
    window.addEventListener('scroll', updateOptionsPosition, true)
    return () => {
      window.cancelAnimationFrame(positionFrame)
      window.removeEventListener('resize', updateOptionsPosition)
      window.removeEventListener('scroll', updateOptionsPosition, true)
    }
  }, [isOpen, maxOptionsHeight, portalOptions, query])

  useEffect(() => {
    activeOptionRef.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  function updateValue(nextValue) {
    if (!controlled) setInternalValue(nextValue)
    onChange?.(nextValue)
  }

  function selectOption(option) {
    const nextValue = String(option.value)
    setPreviousSelection({ value: nextValue, label: option.label })
    updateValue(nextValue)
    setQuery(option.label)
    setActiveIndex(-1)
    setIsOpen(false)
    inputRef.current?.setCustomValidity('')
  }

  function handleInputChange(event) {
    const nextQuery = event.target.value
    setQuery(nextQuery)
    setIsOpen(true)
    setActiveIndex(-1)
    if (selectedValue) {
      setPreviousSelection({ value: '', label: undefined })
      updateValue('')
    }
    event.target.setCustomValidity(
      (required || name) && nextQuery.length ? 'Chọn một mục trong danh sách gợi ý.' : '',
    )
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown' && filteredOptions.length) {
      event.preventDefault()
      setIsOpen(true)
      setActiveIndex((current) => (current + 1) % filteredOptions.length)
    } else if (event.key === 'ArrowUp' && filteredOptions.length) {
      event.preventDefault()
      setIsOpen(true)
      setActiveIndex((current) => current <= 0 ? filteredOptions.length - 1 : current - 1)
    } else if (event.key === 'Enter' && isOpen) {
      event.preventDefault()
      if (filteredOptions.length) {
        selectOption(filteredOptions[activeIndex] ?? filteredOptions[0])
      }
    } else if (event.key === 'Escape') {
      setIsOpen(false)
      if (selectedValue && selectedOption) setQuery(selectedOption.label)
    }
  }

  const optionsList = (
    <div
      className="searchable-select__options"
      id={listId}
      role="listbox"
      style={portalOptions ? optionsStyle ?? { visibility: 'hidden' } : undefined}
    >
      {filteredOptions.length ? filteredOptions.map((option, index) => (
        <div
          aria-selected={String(option.value) === selectedValue}
          className={`searchable-select__option${index === activeIndex ? ' searchable-select__option--active' : ''}${option.className ? ` ${option.className}` : ''}`}
          id={`${listId}-option-${index}`}
          key={`${option.value}-${option.label}`}
          onClick={() => selectOption(option)}
          onPointerDown={(event) => event.preventDefault()}
          onMouseEnter={() => setActiveIndex(index)}
          ref={index === activeIndex ? activeOptionRef : undefined}
          role="option"
        >
          {option.label}
        </div>
      )) : <div className="searchable-select__empty">Không có mục phù hợp.</div>}
    </div>
  )

  return (
    <div className={`searchable-select ${className}`.trim()}>
      <input
        aria-activedescendant={isOpen && activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={isOpen}
        aria-required={required}
        autoComplete="off"
        className="searchable-select__input"
        disabled={disabled}
        onBlur={() => {
          setIsOpen(false)
          setQuery(selectedOption?.label ?? '')
        }}
        onChange={handleInputChange}
        onFocus={() => {
          setIsOpen(true)
          setActiveIndex(-1)
          if (selectedOption) setQuery('')
        }}
        onInvalid={(event) => {
          if (!selectedValue) event.currentTarget.setCustomValidity('Vui lòng chọn một mục trong danh sách.')
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        ref={inputRef}
        required={required && !selectedValue}
        role="combobox"
        type="text"
        value={query}
      />
      {name && <input name={name} type="hidden" value={selectedValue} />}
      {isOpen && !disabled && (
        portalOptions
          ? optionsStyle && createPortal(optionsList, document.body)
          : optionsList
      )}
    </div>
  )
}
