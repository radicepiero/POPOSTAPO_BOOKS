import { useEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import { useZxing } from 'react-zxing'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

interface Props {
  onScan: (isbn: string) => void
  onClose: () => void
}

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const

function normalizeBarcode(value: string) {
  return value.replace(/[^0-9X]/gi, '').toUpperCase()
}

// Shape check, not checksum: publishers occasionally print ISBNs whose check
// digit fails the standard formula (e.g. Adelphi 978-88-459-3564-6). Those are
// real codes on real books — the double-read confirmation guards misreads.
function isValidIsbn(value: string) {
  return /^97[89]\d{10}$/.test(value) || /^\d{9}[\dX]$/.test(value)
}

export default function BarcodeScanner({ onScan, onClose }: Props) {
  const onScanRef = useRef(onScan)
  const lastDetectionRef = useRef<{ value: string; time: number } | null>(null)
  const completedRef = useRef(false)
  const decodeAliveRef = useRef(false)
  const [status, setStatus] = useState('Avvio fotocamera...')
  const [error, setError] = useState<string | null>(null)
  const [detected, setDetected] = useState<string | null>(null)
  onScanRef.current = onScan

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('La fotocamera non è disponibile: serve una connessione sicura (HTTPS) o localhost.')
      setStatus('')
    }
  }, [])

  const { ref, torch } = useZxing({
    wasmUrl,
    formats: [...FORMATS],
    trySkew: true,
    timeBetweenDecodingAttempts: 100,
    constraints: {
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        // 720p is plenty for EAN-13 and decodes much faster on phones
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    },
    onDecodeResult(result) {
      decodeAliveRef.current = true
      if (completedRef.current) return
      const value = normalizeBarcode(result.rawValue)
      if (!isValidIsbn(value)) {
        lastDetectionRef.current = null
        setStatus(`Codice ${value} rilevato, ma non è un ISBN valido.`)
        return
      }
      const now = Date.now()
      const previous = lastDetectionRef.current
      // Fast path: a second identical reading within 5s confirms.
      if (previous && previous.value === value && now - previous.time <= 5000) {
        completedRef.current = true
        setStatus(`Codice confermato: ${value}`)
        onScanRef.current(value)
        return
      }
      lastDetectionRef.current = { value, time: now }
      setDetected(value)
      setStatus(`Codice rilevato: ${value}. Mantieni fermo...`)
      // Fallback: on marginal barcodes the decoder may only succeed sporadically.
      // A well-formed reading that stays the latest for ~2.5s is accepted
      // without a second hit; alternating values cancel the pending confirms.
      setTimeout(() => {
        const latest = lastDetectionRef.current
        if (
          !completedRef.current &&
          latest &&
          latest.value === value &&
          Date.now() - latest.time >= 2500
        ) {
          completedRef.current = true
          setStatus(`Codice confermato: ${value}`)
          onScanRef.current(value)
        }
      }, 2600)
    },
    onDecodeError() {
      // Fires on every failed attempt (e.g. no barcode in frame): proof the
      // decode loop is actually running.
      decodeAliveRef.current = true
      setStatus((s) => (s === 'Avvio fotocamera...' ? 'Inquadra il codice a barre' : s))
    },
    onError(value) {
      const message = value instanceof Error ? value.message : String(value)
      setError(`Impossibile accedere alla fotocamera: ${message}`)
    },
  })

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', zIndex: 100, display: 'flex', flexDirection: 'column', padding: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
        <h3 style={{ margin: 0, color: '#fff' }}>Scansiona codice a barre</h3>
        <button onClick={onClose} style={{ background: 'transparent', color: '#fff', fontSize: '1.5rem' }}>✕</button>
      </div>
      {error && <div className="error" style={{ marginBottom: '0.75rem' }}>{error}</div>}
      <div style={{ position: 'relative', flex: 1, minHeight: '280px', overflow: 'hidden', background: '#111' }}>
        <video
          ref={ref as Ref<HTMLVideoElement>}
          autoPlay
          playsInline
          muted
          onPlaying={() => {
            setStatus((s) => (s === 'Avvio fotocamera...' ? 'Inquadra il codice a barre' : s))
            // Watchdog: if no decode attempt fires at all, the loop is dead.
            setTimeout(() => {
              if (!decodeAliveRef.current && !completedRef.current) {
                setStatus('La scansione non risponde: prova ad aggiornare la pagina o a riaprire lo scanner.')
              }
            }, 6000)
          }}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: '35%', height: '30%', border: '3px solid #fff', borderRadius: '0.5rem', boxShadow: '0 0 0 9999px rgba(0,0,0,.35)', pointerEvents: 'none' }} />
      </div>
      <div style={{ color: '#fff', marginTop: '0.6rem' }}>{status}</div>
      {detected && (
        <button
          type="button"
          onClick={() => {
            if (completedRef.current) return
            completedRef.current = true
            onScanRef.current(detected)
          }}
          style={{ marginTop: '0.5rem' }}
        >
          Usa il codice {detected}
        </button>
      )}
      {torch.isAvailable && <button type="button" onClick={() => torch.isOn ? torch.off() : torch.on()} style={{ marginTop: '0.75rem' }}>{torch.isOn ? 'Spegni luce' : 'Accendi luce'}</button>}
    </div>
  )
}
