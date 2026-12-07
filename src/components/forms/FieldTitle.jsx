export default function FieldTitle({ children, required = false, optional = false }) {
  return (
    <span className="form-label-title">
      {children}
      {required && <span aria-hidden="true" className="required-mark">*</span>}
      {optional && <span className="form-field-optional"> (không bắt buộc)</span>}
    </span>
  )
}
