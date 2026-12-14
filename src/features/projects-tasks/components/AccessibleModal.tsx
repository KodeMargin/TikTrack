import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

export function AccessibleModal({
  open,
  onClose,
  ariaLabelledBy,
  ariaLabel,
  zIndexClass = 'z-50',
  panelClassName = '',
  children,
}: {
  open: boolean
  onClose: () => void
  ariaLabelledBy?: string
  ariaLabel?: string
  zIndexClass?: string
  panelClassName?: string
  children: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null

    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current
      if (!panel) return
      if (!panel.contains(document.activeElement)) {
        const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        if (focusables.length > 0) {
          focusables[0].focus()
        } else {
          panel.focus()
        }
      }
    })

    function handleKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented) return
      const panel = panelRef.current
      if (!panel) return

      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onCloseRef.current()
        return
      }

      if (e.key === 'Tab') {
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement)

        if (focusables.length === 0) {
          e.preventDefault()
          panel.focus()
          return
        }

        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        const active = document.activeElement as HTMLElement | null

        if (e.shiftKey) {
          if (!active || active === first || !panel.contains(active)) {
            e.preventDefault()
            last.focus()
          }
        } else {
          if (!active || active === last || !panel.contains(active)) {
            e.preventDefault()
            first.focus()
          }
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('keydown', handleKeyDown)
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus()
      }
    }
  }, [open])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-xs`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        aria-label={ariaLabel}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        className={`dp-popover-enter outline-none ${panelClassName}`}
      >
        {children}
      </div>
    </div>,
    document.body
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'primary' | 'warning'
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const titleId = useId()

  const confirmClass =
    tone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-500 text-white'
      : tone === 'warning'
        ? 'bg-amber-600 hover:bg-amber-500 text-white'
        : 'bg-[#6d25da] hover:bg-[#581eae] text-white'

  return (
    <AccessibleModal
      open={open}
      onClose={() => !busy && onCancel()}
      ariaLabelledBy={titleId}
      zIndexClass="z-[90]"
      panelClassName="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#14141c] shadow-2xl p-5 space-y-4 text-xs"
    >
      <div className="space-y-1.5">
        <h3 id={titleId} className="text-sm font-bold text-zinc-900 dark:text-white">
          {title}
        </h3>
        <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">{description}</p>
      </div>
      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="px-3.5 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] font-semibold text-zinc-700 dark:text-zinc-300 transition cursor-pointer disabled:opacity-50"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className={`px-4 py-2 rounded-xl font-semibold transition cursor-pointer disabled:opacity-50 ${confirmClass}`}
        >
          {busy ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </AccessibleModal>
  )
}
