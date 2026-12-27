import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { UserAvatar } from '@/components/ui/UserAvatar'
import type { MatchSide } from '@/domain/ruleset'
import { getIntlLocale, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { TeamChatMessage } from '@/services'

interface Props {
  side: MatchSide
  currentUserId: string
  messages: TeamChatMessage[]
  onSend: (content: string) => void
}

const MAX_MESSAGE_LENGTH = 300

export function TeamChatPanel({ side, currentUserId, messages, onSend }: Props) {
  const { t, locale } = useT()
  const intlLocale = getIntlLocale(locale)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [seenCount, setSeenCount] = useState(0)
  const listRef = useRef<HTMLDivElement | null>(null)
  const wasNearBottomRef = useRef(true)

  const unreadCount = open ? 0 : Math.max(0, messages.length - seenCount)
  const isBlue = side === 'blue'

  useEffect(() => {
    if (!open) return
    const el = listRef.current
    if (!el || !wasNearBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [open, messages.length])

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev
      if (next) {
        setSeenCount(messages.length)
        wasNearBottomRef.current = true
      } else {
        setSeenCount(messages.length)
      }
      return next
    })
  }

  const handleScroll = () => {
    const el = listRef.current
    if (!el) return
    wasNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = draft.trim()
    if (!trimmed) return
    onSend(trimmed)
    setDraft('')
    setSeenCount(messages.length + 1)
    wasNearBottomRef.current = true
  }

  const formatTime = (iso: string) => {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleTimeString(intlLocale, { hour: '2-digit', minute: '2-digit' })
  }

  return (
    <div className="fixed right-3 bottom-3 z-40 flex flex-col items-end gap-2 sm:right-4 sm:bottom-4">
      {open && (
        <section
          aria-label={isBlue ? t('match.teamChat.titleBlue') : t('match.teamChat.titleRed')}
          className={cn(
            'panel flex h-[min(26rem,65vh)] w-[calc(100vw-1.5rem)] max-w-[21.5rem] flex-col overflow-hidden bg-panel/95 shadow-2xl backdrop-blur-md',
            isBlue ? 'border-hydro/60' : 'border-danger/60',
          )}
        >
          <header
            className={cn(
              'flex items-start justify-between gap-2 border-b px-3 py-2',
              isBlue ? 'border-hydro/40 bg-hydro/10' : 'border-danger/40 bg-danger/10',
            )}
          >
            <div className="min-w-0">
              <div
                className={cn(
                  'truncate text-xs font-extrabold uppercase tracking-wide',
                  isBlue ? 'text-hydro' : 'text-danger',
                )}
              >
                {isBlue ? t('match.teamChat.titleBlue') : t('match.teamChat.titleRed')}
              </div>
              <div className="truncate text-[10px] text-muted">
                {t('match.teamChat.privateHint')}
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleOpen}
              aria-label={t('match.teamChat.toggleClose')}
              className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-xs font-bold text-muted hover:bg-bg/60 hover:text-text"
            >
              ✕
            </button>
          </header>

          <div
            ref={listRef}
            onScroll={handleScroll}
            className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-2.5"
          >
            {messages.length === 0 ? (
              <div className="m-auto text-center text-xs text-muted">
                {t('match.teamChat.empty')}
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderUserId === currentUserId
                return (
                  <div
                    key={msg.id}
                    className={cn('flex items-start gap-2', isMine && 'flex-row-reverse')}
                  >
                    <UserAvatar
                      displayName={msg.senderName}
                      avatarUrl={msg.senderAvatarUrl}
                      size="xs"
                    />
                    <div
                      className={cn(
                        'min-w-0 max-w-[78%] rounded-lg border px-2.5 py-1.5 text-xs',
                        isMine
                          ? isBlue
                            ? 'border-hydro/45 bg-hydro/15 text-text'
                            : 'border-danger/45 bg-danger/15 text-text'
                          : 'border-line/70 bg-bg/75 text-text',
                      )}
                    >
                      <div
                        className={cn(
                          'mb-0.5 flex items-center gap-1.5 text-[10px]',
                          isMine && 'justify-end',
                        )}
                      >
                        <span className="rounded bg-panel-2 px-1 py-0.2 font-mono font-bold text-gold-strong">
                          P{msg.senderMemberIndex + 1}
                        </span>
                        <span className="truncate font-semibold text-muted">
                          {msg.senderName}
                        </span>
                        <span className="shrink-0 text-muted/80">
                          {formatTime(msg.createdAt)}
                        </span>
                      </div>
                      <p className="break-words whitespace-pre-wrap leading-snug">
                        {msg.content}
                      </p>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-1 border-t border-line/60 bg-bg/60 p-2"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={draft}
                maxLength={MAX_MESSAGE_LENGTH}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={t('match.teamChat.placeholder')}
                aria-label={t('match.teamChat.placeholder')}
                className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg/85 px-2.5 text-xs text-text focus:border-gold focus:outline-none"
              />
              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={draft.trim().length === 0}
              >
                {t('match.teamChat.send')}
              </Button>
            </div>
            {draft.length >= 220 && (
              <div className="text-right font-mono text-[10px] text-muted">
                {draft.length}/{MAX_MESSAGE_LENGTH}
              </div>
            )}
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={
          open
            ? t('match.teamChat.toggleClose')
            : t('match.teamChat.toggleOpen')
        }
        className={cn(
          'relative inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold shadow-lg backdrop-blur-sm transition hover:scale-[1.03]',
          isBlue
            ? 'border-hydro/70 bg-panel/95 text-hydro hover:bg-hydro/15'
            : 'border-danger/70 bg-panel/95 text-danger hover:bg-danger/15',
        )}
      >
        <span>{isBlue ? t('match.teamChat.titleBlue') : t('match.teamChat.titleRed')}</span>
        {unreadCount > 0 && (
          <span
            data-team-chat-unread
            className="inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 py-0.5 font-mono text-[10px] font-black leading-none text-white"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  )
}
