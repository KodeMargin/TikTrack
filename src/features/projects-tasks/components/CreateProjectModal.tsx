import { useId, useState } from 'react'
import { AccessibleModal, ConfirmDialog } from './AccessibleModal'

function suggestProjectCode(projectName: string): string {
  const words = projectName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return ''
  if (words.length === 1) {
    return words[0]
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4)
  }
  return words
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5)
}

export function CreateProjectModal({
  open,
  onClose,
  onCreate,
}: {
  open: boolean
  onClose: () => void
  onCreate: (input: {
    code: string
    name: string
    clientName: string
    description: string
  }) => { ok: boolean; message: string }
}) {
  const [code, setCode] = useState('')
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false)
  const [name, setName] = useState('')
  const [clientName, setClientName] = useState('')
  const [description, setDescription] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const titleId = useId()
  const nameId = useId()
  const codeId = useId()
  const clientId = useId()
  const descId = useId()

  const isDirty = Boolean(
    name.trim() || code.trim() || clientName.trim() || description.trim()
  )

  function resetAndClose() {
    setCode('')
    setCodeManuallyEdited(false)
    setName('')
    setClientName('')
    setDescription('')
    setFormError(null)
    setConfirmDiscard(false)
    onClose()
  }

  function requestClose() {
    if (isDirty) {
      setConfirmDiscard(true)
    } else {
      resetAndClose()
    }
  }

  function handleNameChange(nextName: string) {
    setName(nextName)
    setFormError(null)
    if (!codeManuallyEdited) {
      setCode(suggestProjectCode(nextName))
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (!cleanCode || !name.trim() || !clientName.trim()) {
      setFormError('Project Name, Project Key (letters/numbers), and Client Organization are required.')
      return
    }
    const res = onCreate({
      code: cleanCode,
      name: name.trim(),
      clientName: clientName.trim(),
      description: description.trim(),
    })
    if (!res.ok) {
      setFormError(res.message || 'Could not create project. Check that the key is unique.')
      return
    }
    resetAndClose()
  }

  return (
    <>
      <AccessibleModal
        open={open}
        onClose={requestClose}
        ariaLabelledBy={titleId}
        panelClassName="w-full max-w-lg rounded-2xl bg-white dark:bg-[#13131b] shadow-(--dp-shadow-popover) overflow-hidden"
      >
        <div className="px-6 py-4 flex items-center justify-between border-b border-zinc-100 dark:border-white/[0.06]">
          <div>
            <h3 id={titleId} className="text-base font-bold text-zinc-900 dark:text-white">
              Create Software Project
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Set up a new board, backlog, and billable client workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close create project modal"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.07] dark:hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor={nameId}
                className="block font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Project Name *
              </label>
              <input
                id={nameId}
                type="text"
                required
                autoFocus
                placeholder="e.g. Core Billing API"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                className="w-full px-3 py-2 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={codeId}
                className="block font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Project Key *
              </label>
              <input
                id={codeId}
                type="text"
                required
                maxLength={10}
                placeholder="e.g. CBA"
                value={code}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                  setCode(val)
                  setCodeManuallyEdited(val.length > 0)
                  setFormError(null)
                }}
                className="w-full px-3 py-2 text-xs font-mono uppercase"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={clientId}
              className="block font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Client Organization *
            </label>
            <input
              id={clientId}
              type="text"
              required
              placeholder="e.g. Acme FinTech Ltd."
              value={clientName}
              onChange={(e) => {
                setClientName(e.target.value)
                setFormError(null)
              }}
              className="w-full px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={descId}
              className="block font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Scope &amp; Deliverable Summary
            </label>
            <textarea
              id={descId}
              rows={3}
              placeholder="Outline key milestones, architecture scope, or SLA expectations..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={requestClose}
              className="px-3.5 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#6d25da] hover:bg-[#581eae] font-semibold text-white cursor-pointer"
            >
              Create Project
            </button>
          </div>
        </form>
      </AccessibleModal>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard new project?"
        description="You have unsaved project details. Closing now will discard your entries."
        confirmLabel="Discard"
        cancelLabel="Keep Editing"
        tone="warning"
        onConfirm={resetAndClose}
        onCancel={() => setConfirmDiscard(false)}
      />
    </>
  )
}
