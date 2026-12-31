import { useState } from 'react'
import { resolveMediaUrl } from '../api/client'
import { getInitials } from '../utils/profile'

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'
type AvatarShape = 'circle' | 'rounded'
type AvatarTone = 'navy' | 'soft'

interface UserAvatarProps {
  src?: string | null
  firstName?: string | null
  lastName?: string | null
  fullName?: string | null
  email?: string | null
  alt?: string
  size?: AvatarSize
  shape?: AvatarShape
  tone?: AvatarTone
  className?: string
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'h-8 w-8 text-xs',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-24 w-24 text-2xl',
  '2xl': 'h-28 w-28 sm:h-32 sm:w-32 text-3xl',
}

const SHAPE_CLASSES: Record<AvatarShape, string> = {
  circle: 'rounded-full',
  rounded: 'rounded-2xl',
}

const TONE_CLASSES: Record<AvatarTone, string> = {
  navy: 'bg-navy-900 text-white ring-1 ring-white/15',
  soft: 'bg-university-50 text-university-700 ring-1 ring-university-100',
}

export function UserAvatar({
  src,
  firstName,
  lastName,
  fullName,
  email,
  alt,
  size = 'md',
  shape = 'circle',
  tone = 'navy',
  className = '',
}: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const normalizedSrc = resolveMediaUrl(src)
  const showImage = Boolean(normalizedSrc && failedSrc !== normalizedSrc)
  const imageLoaded = Boolean(showImage && loadedSrc === normalizedSrc)
  const initials = getInitials({ firstName, lastName, fullName, email })
  const accessibleLabel =
    alt || fullName?.trim() || `${firstName ?? ''} ${lastName ?? ''}`.trim() || email || 'User avatar'

  const baseClasses = `relative inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold select-none ${SIZE_CLASSES[size]} ${SHAPE_CLASSES[shape]} ${className}`

  return (
    <span
      role="img"
      aria-label={accessibleLabel}
      className={`${baseClasses} ${TONE_CLASSES[tone]}`}
    >
      <span aria-hidden="true">{initials}</span>
      {showImage && normalizedSrc && (
        <img
          src={normalizedSrc}
          alt={accessibleLabel}
          onLoad={() => setLoadedSrc(normalizedSrc)}
          onError={() => setFailedSrc(normalizedSrc)}
          className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-200 ${
            imageLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </span>
  )
}
