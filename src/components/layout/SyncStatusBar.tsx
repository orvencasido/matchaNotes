import React, { useEffect, useState } from 'react'
import { WifiOff, RefreshCw } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { getPendingSyncCount } from '@/lib/offlineDb'

export const SyncStatusBar: React.FC = () => {
  const { user } = useAuth()
  const { isOnline } = useNetworkStatus()
  const [pendingCount, setPendingCount] = useState(0)
  const [isSyncing, setIsSyncing] = useState(false)

  useEffect(() => {
    if (!user) return

    const refreshCount = () => {
      getPendingSyncCount(user.id).then(setPendingCount)
    }

    refreshCount()

    const handleQueueChange = () => refreshCount()
    const handleSyncState = (e: Event) => {
      const detail = (e as CustomEvent<{ syncing: boolean }>).detail
      setIsSyncing(Boolean(detail?.syncing))
      if (!detail?.syncing) refreshCount()
    }

    window.addEventListener('matcha:sync-queue-changed', handleQueueChange)
    window.addEventListener('matcha:sync-state', handleSyncState)

    return () => {
      window.removeEventListener('matcha:sync-queue-changed', handleQueueChange)
      window.removeEventListener('matcha:sync-state', handleSyncState)
    }
  }, [user, isOnline])

  const effectivePending = user ? pendingCount : 0

  // Render nothing when online and fully synced (zero clutter)
  if (isOnline && !isSyncing && effectivePending === 0) {
    return null
  }

  return (
    <div
      className={`shrink-0 px-3 py-1.5 text-[11px] font-medium flex items-center justify-center gap-1.5 border-b select-none ${
        !isOnline
          ? 'bg-[#F4F3EE] border-[#E4E3DC] text-[#5C6861]'
          : 'bg-[#E8EFE8] border-[#d2dfd2] text-[#23392D]'
      }`}
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-3 h-3 shrink-0" />
          <span>
            Offline{effectivePending > 0 ? ` · ${effectivePending} pending` : ''}
          </span>
        </>
      ) : (
        <>
          <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
          <span>Syncing...</span>
        </>
      )}
    </div>
  )
}
