import { useEffect, useRef, useState } from 'react'
import client from '../api/client'

interface LookupItem {
  id: number
  name: string
  name_ita?: string | null
  code?: string
  publisher_id?: number | null
}

interface Props {
  endpoint: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  params?: Record<string, string | number | undefined>
}

export function itemLabel(item: LookupItem): string {
  return item.name_ita || item.name || item.code || ''
}

export default function EntityAutocomplete({ endpoint, value, onChange, placeholder, params }: Props) {
  const [items, setItems] = useState<LookupItem[]>([])
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const fetchItems = (term: string) => {
    client
      .get(endpoint, { params: { ...params, q: term || undefined } })
      .then(({ data }) => setItems(data.items || []))
      .catch(() => setItems([]))
  }

  const handleChange = (next: string) => {
    onChange(next)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      fetchItems(next)
      setOpen(true)
    }, 250)
  }

  const handleFocus = () => {
    fetchItems(value)
    setOpen(true)
  }

  const handleBlur = () => {
    // Delay so a click on a suggestion still registers
    setTimeout(() => setOpen(false), 150)
  }

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(event) => handleChange(event.target.value)}
        onFocus={handleFocus}
        onBlur={handleBlur}
        autoComplete="off"
      />
      {open && items.length > 0 && (
        <ul
          style={{
            position: 'absolute',
            zIndex: 30,
            top: '100%',
            left: 0,
            right: 0,
            margin: 0,
            padding: 0,
            listStyle: 'none',
            background: '#fff',
            border: '1px solid #ddd',
            borderRadius: '0.35rem',
            maxHeight: '180px',
            overflowY: 'auto',
            boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
          }}
        >
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault()
                  onChange(itemLabel(item))
                  setOpen(false)
                }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  background: 'none',
                  color: '#222',
                  border: 'none',
                  borderRadius: 0,
                  padding: '0.45rem 0.6rem',
                  cursor: 'pointer',
                }}
              >
                {itemLabel(item)}
                {item.code && <span style={{ color: '#888', marginLeft: '0.35rem' }}>({item.code})</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
