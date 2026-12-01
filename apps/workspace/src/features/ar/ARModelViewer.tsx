/** Lazy-loaded, capability-aware 3D/AR viewer. Codex, 2026-10-01. */
import { useEffect, useRef, useState } from 'react'
import type { DetailedHTMLProps, HTMLAttributes, RefAttributes } from 'react'
import type { ModelViewerElement } from '@google/model-viewer'
import { Box, RotateCcw, ScanLine } from 'lucide-react'
import { isModelUrl } from './arModel'
import type { ARDish } from './arModel'
import './ar.css'

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': DetailedHTMLProps<HTMLAttributes<ModelViewerElement>, ModelViewerElement> & RefAttributes<ModelViewerElement> & {
        src: string; alt: string; ar?: boolean; 'ios-src'?: string
        'ar-modes'?: string; 'ar-scale'?: string; 'ar-placement'?: string
        'camera-controls'?: boolean; 'camera-orbit'?: string; 'shadow-intensity'?: string
        'touch-action'?: string; 'interaction-prompt'?: string; exposure?: string
      }
    }
  }
}

/** Show 3D everywhere WebGL is available, with AR only after capability detection and a tap. */
export default function ARModelViewer({ dish }: { dish: ARDish }) {
  const viewerRef = useRef<ModelViewerElement>(null)
  const [registered, setRegistered] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [canAR, setCanAR] = useState(false)
  const [error, setError] = useState('')
  const [arMessage, setARMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const validModel = isModelUrl(dish.ar_model_url, 'glb')

  useEffect(() => {
    let active = true
    import('@google/model-viewer').then(() => {
      if (active) setRegistered(true)
    }).catch(() => { if (active) setError('The 3D viewer could not load. Check your connection and try again.') })
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!registered || !viewer) return
    const updateCapability = () => setCanAR(window.isSecureContext && viewer.canActivateAR)
    const onLoad = () => { setLoaded(true); setError(''); updateCapability() }
    const onError = () => setError('This 3D model is unavailable. You can still order from the menu.')
    const onARStatus = (event: Event) => {
      const status = (event as CustomEvent<{ status: string }>).detail.status
      if (status === 'failed') setARMessage('AR could not start. Try your phone’s default browser, or explore the 3D preview here.')
      else if (status === 'session-started') setARMessage('Move your phone slowly to find a flat surface.')
      else if (status === 'object-placed') setARMessage('Your preview is on the table.')
      else setARMessage('')
    }
    viewer.addEventListener('load', onLoad)
    viewer.addEventListener('error', onError)
    viewer.addEventListener('ar-status', onARStatus)
    const capabilityTimer = window.setInterval(updateCapability, 1500)
    const timeout = window.setTimeout(() => {
      if (!viewer.loaded) setError('The model is taking too long to load. Check your connection and try again.')
    }, 30000)
    if (viewer.loaded) onLoad()
    return () => {
      viewer.removeEventListener('load', onLoad)
      viewer.removeEventListener('error', onError)
      viewer.removeEventListener('ar-status', onARStatus)
      window.clearInterval(capabilityTimer)
      window.clearTimeout(timeout)
    }
  }, [registered, dish.ar_model_url, attempt])

  const activateAR = async () => {
    try {
      setARMessage('')
      await viewerRef.current?.activateAR()
    } catch {
      setARMessage('AR could not start. Check camera permissions or continue with the 3D preview.')
    }
  }

  const retry = () => { setError(''); setLoaded(false); setCanAR(false); setAttempt(value => value + 1) }

  if (!validModel) return <div className="ar-unavailable"><Box size={32} /><p>A 3D preview is not available for this dish yet.</p></div>

  return (
    <div className="ar-viewer">
      <div className="ar-viewer-stage">
        {registered && !error && (
          <model-viewer key={`${dish.ar_model_url}-${attempt}`} ref={viewerRef}
            src={dish.ar_model_url!} alt={`Interactive 3D preview of ${dish.name}`}
            ios-src={isModelUrl(dish.ar_ios_model_url, 'usdz') ? dish.ar_ios_model_url : undefined}
            ar={window.isSecureContext} ar-modes="webxr scene-viewer quick-look" ar-scale="fixed" ar-placement="floor"
            camera-controls camera-orbit="35deg 55deg auto" shadow-intensity="1.2"
            touch-action="pan-y" interaction-prompt="none" exposure="1.1">
            <span slot="ar-button" />
          </model-viewer>
        )}
        {!loaded && !error && <div className="ar-loading" role="status"><span className="ar-loading-ring" />Preparing your 3D preview…</div>}
        {error && <div className="ar-unavailable" role="alert"><Box size={32} /><p>{error}</p><button className="ar-secondary-button" onClick={retry}><RotateCcw size={16} />Try again</button></div>}
        {loaded && !error && <span className="ar-rotate-hint">Drag to rotate · Pinch to zoom</span>}
      </div>
      <div className="ar-viewer-actions">
        {canAR && loaded && !error ? (
          <button className="ar-primary-button" onClick={activateAR}><ScanLine size={19} />See it on your table</button>
        ) : <p className="ar-device-note"><ScanLine size={18} />{window.isSecureContext ? 'Explore in 3D here. Open on a compatible phone for AR.' : 'Explore in 3D here. AR needs a secure HTTPS connection on a compatible phone.'}</p>}
        {arMessage && <p className="ar-device-note" role="status">{arMessage}</p>}
      </div>
    </div>
  )
}
