import { useEffect, useId, useRef, useState } from 'react'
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
  const filteredOptions = options.filter((option) => (
    !query || normalize(`${option.label} ${option.searchText ?? ''}`).includes(normalize(query))
  ))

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
        <div className="searchable-select__options" id={listId} role="listbox">
          {filteredOptions.length ? filteredOptions.map((option, index) => (
            <div
              aria-selected={String(option.value) === selectedValue}
              className={`searchable-select__option${index === activeIndex ? ' searchable-select__option--active' : ''}`}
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
      )}
    </div>
  )
}
