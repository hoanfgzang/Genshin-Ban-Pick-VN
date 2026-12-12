import { useState } from 'react'
import { cn } from '@/lib/cn'

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

interface UserAvatarProps {
  displayName: string
  avatarUrl?: string | null
  size?: AvatarSize
  isOnline?: boolean
  className?: string
}

const SIZE_CLS: Record<AvatarSize, string> = {
  xs: 'size-6 text-[11px]',
  sm: 'size-7 text-xs sm:size-8',
  md: 'size-8 text-sm',
  lg: 'size-11 text-base',
  xl: 'size-16 text-2xl',
}

const DOT_CLS: Record<AvatarSize, string> = {
  xs: 'size-1.5 border',
  sm: 'size-2 border',
  md: 'size-2.5 border-2',
  lg: 'size-3 border-2',
  xl: 'size-3.5 border-2',
}

export function UserAvatar({
  displayName,
  avatarUrl,
  size = 'md',
  isOnline,
  className,
}: UserAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const showImage = Boolean(avatarUrl && failedUrl !== avatarUrl)
  const initial = displayName.trim()[0]?.toUpperCase() ?? 'U'

  return (
    <span className={cn('relative inline-flex shrink-0', SIZE_CLS[size], className)}>
      {showImage && avatarUrl ? (
        <img
          src={avatarUrl}
          alt=""
          onError={() => setFailedUrl(avatarUrl)}
          className="size-full rounded-full border border-gold/45 bg-panel-2 object-cover"
        />
      ) : (
        <span className="flex size-full items-center justify-center rounded-full bg-gradient-to-br from-gold-strong to-gold font-extrabold text-bg">
          {initial}
        </span>
      )}
      {isOnline && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute right-0 bottom-0 rounded-full border-panel bg-success',
            DOT_CLS[size],
          )}
        />
      )}
    </span>
  )
}
