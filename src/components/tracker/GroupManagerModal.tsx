import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Plus, Pencil, Trash2, Check, Folder } from 'lucide-react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import type { DailyTaskGroup } from '@/types'

interface GroupManagerModalProps {
  groups: DailyTaskGroup[]
  taskCountByGroup: Map<string, number>
  onClose: () => void
  onCreateGroup: (name: string) => Promise<DailyTaskGroup | null>
  onRenameGroup: (groupId: string, name: string) => Promise<boolean>
  onDeleteGroup: (groupId: string) => Promise<boolean>
}

export const GroupManagerModal: React.FC<GroupManagerModalProps> = ({
  groups,
  taskCountByGroup,
  onClose,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
}) => {
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newName.trim()
    if (!trimmed) return
    setIsBusy(true)
    try {
      await onCreateGroup(trimmed)
      setNewName('')
    } finally {
      setIsBusy(false)
    }
  }

  const handleStartEdit = (group: DailyTaskGroup) => {
    setEditingId(group.id)
    setEditingName(group.name)
    setConfirmDeleteId(null)
  }

  const handleSaveEdit = async (groupId: string) => {
    const trimmed = editingName.trim()
    if (!trimmed) return
    setIsBusy(true)
    try {
      await onRenameGroup(groupId, trimmed)
      setEditingId(null)
      setEditingName('')
    } finally {
      setIsBusy(false)
    }
  }

  const handleConfirmDelete = async (groupId: string) => {
    setIsBusy(true)
    try {
      await onDeleteGroup(groupId)
      setConfirmDeleteId(null)
    } finally {
      setIsBusy(false)
    }
  }

  useLockBodyScroll(true)

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#19221C]/40 backdrop-blur-[2px] overscroll-none touch-none p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-manager-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md bg-[#FBFBF9] border border-[#E4E3DC] rounded-2xl shadow-xl overflow-hidden max-h-[80dvh] sm:max-h-[85dvh] flex flex-col">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-[#E4E3DC]">
          <h3 id="group-manager-title" className="text-sm font-semibold text-[#19221C]">
            Groups
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE] transition-colors cursor-pointer"
            aria-label="Close group manager"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 p-5 space-y-4 overflow-y-auto overscroll-contain touch-pan-y momentum-scroll">
          {/* Create new group */}
          <form onSubmit={handleCreate} className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New group name (e.g., Exercises)"
              className="flex-1 px-3.5 py-2 text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] focus:ring-1 focus:ring-[#2D4739]/30 outline-none transition-all"
            />
            <button
              type="submit"
              disabled={isBusy || !newName.trim()}
              className="px-3.5 py-2 rounded-xl bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] text-xs font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>

          {/* Existing groups list */}
          {groups.length === 0 ? (
            <div className="py-8 px-4 text-center rounded-xl bg-[#F4F3EE]/60 border border-dashed border-[#E4E3DC]">
              <Folder className="w-6 h-6 text-[#8A968F] mx-auto mb-2" />
              <p className="text-xs font-medium text-[#19221C]">No groups yet</p>
              <p className="text-[11px] text-[#5C6861] mt-1">
                Create groups above or directly while adding a routine.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {groups.map((group) => {
                const isEditing = editingId === group.id
                const isConfirmingDelete = confirmDeleteId === group.id
                const count = taskCountByGroup.get(group.id) ?? 0

                return (
                  <li
                    key={group.id}
                    className="rounded-xl border border-[#E4E3DC] bg-[#F4F3EE]/60 px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    {isEditing ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void handleSaveEdit(group.id)
                            } else if (e.key === 'Escape') {
                              setEditingId(null)
                            }
                          }}
                          autoFocus
                          className="flex-1 px-2.5 py-1.5 text-xs bg-[#FBFBF9] text-[#19221C] rounded-lg border border-[#2D4739] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(group.id)}
                          disabled={isBusy || !editingName.trim()}
                          className="w-7 h-7 rounded-lg bg-[#2D4739] text-[#FBFBF9] flex items-center justify-center cursor-pointer disabled:opacity-50"
                          aria-label="Save group name"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="w-7 h-7 rounded-lg bg-[#ECEAE3] text-[#5C6861] flex items-center justify-center cursor-pointer"
                          aria-label="Cancel rename"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <Folder className="w-3.5 h-3.5 text-[#4E6E58] shrink-0" />
                          <span className="text-xs font-medium text-[#19221C] truncate">
                            {group.name}
                          </span>
                          <span className="text-[10px] font-mono text-[#5C6861] bg-[#FBFBF9] border border-[#E4E3DC] px-1.5 py-0.5 rounded-full shrink-0">
                            {count}
                          </span>
                        </div>

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(group.id)}
                              disabled={isBusy}
                              className="px-2 py-1 rounded-lg bg-red-600 text-white text-[11px] font-medium hover:bg-red-700 cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg bg-[#ECEAE3] text-[#5C6861] text-[11px] font-medium cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(group)}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#5C6861] hover:text-[#19221C] hover:bg-[#ECEAE3] transition-colors cursor-pointer"
                              aria-label={`Rename ${group.name}`}
                              title="Rename"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(group.id)
                                setEditingId(null)
                              }}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#5C6861] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              aria-label={`Delete ${group.name}`}
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {groups.length > 0 && (
            <p className="text-[11px] text-[#8A968F]">
              Deleting a group moves its routines to <strong>Ungrouped</strong> without losing any completion history.
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
