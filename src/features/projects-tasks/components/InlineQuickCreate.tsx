import { useEffect, useRef, useState } from 'react'
import type { TaskIssueType } from '@/context/Phase1Store'
import { IssueTypeBadge } from './StatusPriorityBadges'

const QUICK_TYPES: { value: TaskIssueType; label: string }[] = [
  { value: 'task', label: 'Task' },
  { value: 'story', label: 'Story' },
  { value: 'bug', label: 'Bug' },
  { value: 'epic', label: 'Epic' },
]

export function InlineQuickCreate({
  placeholder = 'What needs to be done?',
  buttonLabel = 'Create issue',
  defaultIssueType = 'task',
  compact = false,
  onCreate,
}: {
  placeholder?: string
  buttonLabel?: string
  defaultIssueType?: TaskIssueType
  compact?: boolean
  onCreate: (title: string, issueType: TaskIssueType) => void
}) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [issueType, setIssueType] = useState<TaskIssueType>(defaultIssueType)
  const [typeMenuOpen, setTypeMenuOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!typeMenuOpen) return
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setTypeMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [typeMenuOpen])

  function handleOpen() {
    setOpen(true)
    setTimeout(() => inputRef.current?.focus(), 10)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return
    onCreate(trimmed, issueType)
    setTitle('')
    setTypeMenuOpen(false)
    inputRef.current?.focus()
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className={`w-full min-h-[36px] flex items-center gap-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/60 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition cursor-pointer ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        }`}
      >
        <svg
          aria-hidden="true"
          className="w-3.5 h-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span>{buttonLabel}</span>
      </button>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl bg-white dark:bg-[#16161d] p-2.5 space-y-2 shadow-[0_2px_10px_rgba(15,5,31,0.08),0_0_0_1.5px_rgba(109,37,218,0.45)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.45),0_0_0_1.5px_rgba(168,124,233,0.45)]"
    >
      <input
        ref={inputRef}
        type="text"
        aria-label="New issue summary"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            if (typeMenuOpen) {
              setTypeMenuOpen(false)
            } else {
              setOpen(false)
              setTitle('')
            }
          }
        }}
        placeholder={placeholder}
        className="w-full !px-2.5 !py-1.5 text-xs"
      />
      <div className="flex items-center justify-between gap-2">
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={typeMenuOpen}
            aria-label={`Issue type: ${issueType}. Click to change`}
            onClick={() => setTypeMenuOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md border border-zinc-200/80 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
          >
            <IssueTypeBadge type={issueType} showLabel size="xs" />
            <svg
              aria-hidden="true"
              className="w-3 h-3 text-zinc-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {typeMenuOpen && (
            <div
              role="listbox"
              aria-label="Select issue type"
              className="dp-popover-enter absolute left-0 bottom-full mb-1.5 w-32 rounded-xl bg-white dark:bg-[#1a1a24] border border-zinc-200 dark:border-white/10 shadow-lg p-1 z-30 space-y-0.5"
            >
              {QUICK_TYPES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={issueType === opt.value}
                  onClick={() => {
                    setIssueType(opt.value)
                    setTypeMenuOpen(false)
                    inputRef.current?.focus()
                  }}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                    issueType === opt.value
                      ? 'bg-[#6d25da]/12 dark:bg-[#6d25da]/25 font-semibold'
                      : 'hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <IssueTypeBadge type={opt.value} showLabel size="xs" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              setTitle('')
              setTypeMenuOpen(false)
            }}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!title.trim()}
            className="px-2.5 py-1 rounded-md bg-[#6d25da] hover:bg-[#581eae] disabled:opacity-45 text-[11px] font-semibold text-white cursor-pointer"
          >
            Add
          </button>
        </div>
      </div>
    </form>
  )
}
