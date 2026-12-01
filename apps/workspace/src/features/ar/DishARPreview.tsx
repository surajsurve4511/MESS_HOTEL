/** Accessible dish preview dialog shared by guest menus. Codex, 2026-10-01. */
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Box, X } from 'lucide-react'
import { isModelUrl } from './arModel'
import type { ARDish } from './arModel'
import './ar.css'

const ARModelViewer = lazy(() => import('./ARModelViewer'))

/** Only advertise preview when an owner has attached a valid GLB model. */
export default function DishARPreview({ dish, onAdd }: { dish: ARDish; onAdd?: () => void }) {
  const [open, setOpen] = useState(false)
  if (!isModelUrl(dish.ar_model_url, 'glb')) return null
  return <>
    <button type="button" className="ar-preview-trigger" onClick={() => setOpen(true)} aria-label={`Preview ${dish.name} in 3D and AR`}><Box size={15} />3D / AR</button>
    {open && createPortal(<PreviewDialog dish={dish} onClose={() => setOpen(false)} onAdd={onAdd} />, document.body)}
  </>
}

function PreviewDialog({ dish, onClose, onAdd }: { dish: ARDish; onClose: () => void; onAdd?: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = dialogRef.current
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    dialog?.showModal()
    document.body.style.overflow = 'hidden'
    return () => { dialog?.close(); document.body.style.overflow = overflow; previousFocus?.focus() }
  }, [])

  return (
    <dialog className="ar-dialog" ref={dialogRef} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="ar-dialog-content">
        <header className="ar-dialog-header"><div><span className="ar-eyebrow">A closer look</span><h2 id={titleId}>{dish.name}</h2></div><button autoFocus type="button" className="ar-icon-button" onClick={onClose} aria-label="Close preview"><X size={22} /></button></header>
        <Suspense fallback={<p className="ar-unavailable" role="status">Loading preview…</p>}><ARModelViewer dish={dish} /></Suspense>
        <div className="ar-dialog-footer">
          <p>Presentation may vary. Ask our team about ingredients and allergens.</p>
          {onAdd && <button className="ar-primary-button" onClick={() => { onClose(); onAdd() }}>Add to order{typeof dish.price === 'number' ? ` · ₹${dish.price.toLocaleString('en-IN')}` : ''}</button>}
        </div>
      </div>
    </dialog>
  )
}
