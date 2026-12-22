import React, { useEffect, useState } from 'react'
import { Minus, Square, Copy, X, Maximize2, Minimize2 } from 'lucide-react'
import './DesktopShell.css'

export default function DesktopShell({ children, shopName = 'Fresh Sip', logoUrl = null }) {
  const desktop = typeof window !== 'undefined' ? window.vertexiaDesktop : null
  const [windowState, setWindowState] = useState({
    maximized: false,
    fullscreen: false,
    version: '1.0.3',
    zoomLevel: 0,
  })

  useEffect(() => {
    if (!desktop?.getWindowState) return
    let mounted = true
    const update = (state) => {
      if (mounted && state) setWindowState(state)
    }
    const unsub = desktop.onWindowStateChange?.(update)
    desktop.getWindowState().then(update).catch(() => {})
    return () => {
      mounted = false
      unsub?.()
    }
  }, [desktop])

  const controlWindow = (action) => {
    if (desktop?.controlWindow) {
      desktop.controlWindow(action).then((s) => s && setWindowState(s)).catch(() => {})
      return
    }
    if (action === 'toggle-fullscreen') {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {})
      } else {
        document.exitFullscreen?.().catch(() => {})
      }
    }
  }

  const handleZoom = (action) => {
    if (desktop?.setZoom) {
      desktop.setZoom(action).then((s) => s && setWindowState(s)).catch(() => {})
      return
    }
    setWebZoom((prev) => {
      const next = action === 'in' ? Math.min(130, prev + 10) : action === 'out' ? Math.max(70, prev - 10) : 100
      document.documentElement.style.zoom = `${next}%`
      return next
    })
  }

  const zoomPercent = desktop?.setZoom
    ? Math.round(Math.pow(1.2, windowState.zoomLevel || 0) * 100)
    : webZoom
  const isExpanded = windowState.fullscreen || windowState.maximized

  return (
    <div className="desktop-shell">
      <header
        className={`desktop-titlebar${windowState.fullscreen ? ' desktop-titlebar-fullscreen' : ''}`}
        onDoubleClick={(e) => {
          if (e.target.closest('.desktop-titlebar-actions')) return
          controlWindow('toggle-maximize')
        }}
      >
        <div className="desktop-titlebar-brand">
          <span className="desktop-brand-icon">
            <img src={logoUrl || '/pos-logo-new.png'} alt="" draggable="false" />
          </span>
          <span className="desktop-brand-name">
            {shopName} <span>— Vertexia POS</span>
          </span>
          <span className="desktop-titlebar-caption">Beverage &amp; Dessert Point of Sale</span>
        </div>

        <div className="desktop-titlebar-dragspace" />

        <div className="desktop-titlebar-actions">
          <button
            type="button"
            className="desktop-fullscreen-button"
            aria-label={windowState.fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={windowState.fullscreen ? 'Exit fullscreen (F11)' : 'Enter fullscreen (F11)'}
            onClick={() => controlWindow('toggle-fullscreen')}
          >
            {windowState.fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{windowState.fullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>

          {desktop?.controlWindow && (
            <div className="desktop-window-controls">
              <button
                type="button"
                aria-label="Minimize window"
                title="Minimize"
                onClick={() => controlWindow('minimize')}
              >
                <Minus size={15} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                aria-label={isExpanded ? 'Restore window' : 'Maximize window'}
                title={isExpanded ? 'Restore' : 'Maximize'}
                onClick={() => controlWindow('toggle-maximize')}
              >
                {isExpanded ? <Copy size={13} strokeWidth={1.8} /> : <Square size={13} strokeWidth={1.8} />}
              </button>
              <button
                type="button"
                className="desktop-window-close"
                aria-label="Close application"
                title="Close"
                onClick={() => controlWindow('close')}
              >
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="desktop-workspace">{children}</div>

      <footer className="desktop-footer">
        <span className="desktop-footer-product">
          <span className="desktop-footer-dot" />
          {shopName} POS
        </span>
        <span className="desktop-footer-agency">
          Powered by <strong>VERTEXIA</strong>
        </span>
        <span className="desktop-footer-version">
          {windowState.version ? `Version ${windowState.version}` : 'Vertexia Desktop'}
        </span>
      </footer>
    </div>
  )
}
