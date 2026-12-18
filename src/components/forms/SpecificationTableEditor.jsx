import { useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import './SpecificationTableEditor.css'

function objectToRows(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object') return [{ key: '1', name: '', value: '' }]
  const entries = Object.entries(value)
  return entries.length
    ? entries.map(([name, itemValue], index) => ({
      key: String(index + 1),
      name,
      value: typeof itemValue === 'object' ? JSON.stringify(itemValue) : String(itemValue ?? ''),
    }))
    : [{ key: '1', name: '', value: '' }]
}

export default function SpecificationTableEditor({ name = 'specifications', initialValue = {} }) {
  const initialRows = objectToRows(initialValue)
  const nextKey = useRef(initialRows.length + 1)
  const [rows, setRows] = useState(() => objectToRows(initialValue))

  function updateRow(key, field, value) {
    setRows((current) => current.map((row) => (
      row.key === key ? { ...row, [field]: value } : row
    )))
  }

  function addRow() {
    setRows((current) => [...current, { key: String(nextKey.current++), name: '', value: '' }])
  }

  function removeRow(key) {
    setRows((current) => {
      const next = current.filter((row) => row.key !== key)
      return next.length ? next : [{ key: String(nextKey.current++), name: '', value: '' }]
    })
  }

  const specifications = {}
  rows.forEach((row) => {
    const label = row.name.trim()
    if (label) specifications[label] = row.value
  })

  return (
    <div className="specification-table-editor">
      <div className="specification-table-editor__table-wrap">
        <table className="specification-table-editor__table">
          <thead>
            <tr>
              <th scope="col">Tên thông số</th>
              <th scope="col">Giá trị</th>
              <th aria-label="Thao tác" scope="col"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td><input aria-label="Tên thông số" onChange={(event) => updateRow(row.key, 'name', event.target.value)} placeholder="Ví dụ: RAM" value={row.name} /></td>
                <td><input aria-label={`Giá trị thông số ${row.name || ''}`} onChange={(event) => updateRow(row.key, 'value', event.target.value)} placeholder="Ví dụ: 16GB" value={row.value} /></td>
                <td className="specification-table-editor__actions">
                  <button
                    aria-label="Xóa dòng thông số"
                    className="specification-table-editor__remove"
                    onClick={() => removeRow(row.key)}
                    title="Xóa dòng"
                    type="button"
                  ><X size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        aria-label="Thêm dòng thông số"
        className="button button--secondary specification-table-editor__add"
        onClick={addRow}
        type="button"
      ><Plus size={15} /> Thêm dòng</button>
      <input name={name} type="hidden" value={JSON.stringify(specifications)} />
    </div>
  )
}
