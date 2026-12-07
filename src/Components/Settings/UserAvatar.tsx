import { profileAvatars } from '../../Data/ProfileAvatars'
import { getInitials } from '../../Utilities/nameUtils'
import { useResolvedAvatar } from '../../Hooks/useResolvedAvatar'
import type { AvatarBlob } from '../../Types/SupervisorTestTypes'

interface UserAvatarProps {
  avatarId: string | null | undefined
  firstName: string | null | undefined
  lastName: string | null | undefined
  className?: string
  avatarBlob?: AvatarBlob | null
  userId?: string | null
}

export function UserAvatar({ avatarId, firstName, lastName, className = 'w-10 h-10', avatarBlob, userId }: UserAvatarProps) {
  const customUrl = useResolvedAvatar(avatarId, avatarBlob, userId)
  const avatar = avatarId && avatarId !== 'custom' ? profileAvatars.find(a => a.id === avatarId) : undefined

  if (customUrl) {
    return (
      <div className={`${className} rounded-full overflow-hidden shrink-0`}>
        <img src={customUrl} alt="" className="w-full h-full object-cover" />
      </div>
    )
  }

  if (avatar) {
    return (
      <div className={`${className} rounded-full overflow-hidden shrink-0 [&>svg]:w-full [&>svg]:h-full`}>
        {avatar.svg}
      </div>
    )
  }

  const initials = getInitials(firstName, lastName)

  return (
    <div className={`${className} rounded-full bg-themeblue2/15 flex items-center justify-center shrink-0`}>
      <span className="text-sm font-semibold text-themeblue2">{initials}</span>
    </div>
  )
}
