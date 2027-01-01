import { getCharacterName, getWeaponName } from './catalog'
import type { TranslationKey } from './locales/vi'
import { getCurrentLocale, hasTranslationKey, t } from './store'
import type { Locale, TranslationParams } from './types'

export interface WsNoticePayload {
  tone?: 'info' | 'success' | 'error'
  message: string
  key?: string
  params?: Record<string, unknown>
}

const CODE_FALLBACK_KEYS: Record<string, TranslationKey> = {
  ERR_NETWORK: 'error.network',
  NETWORK_ERROR: 'error.network',
  INTERNAL_SERVER_ERROR: 'error.internalServer',
  INVALID_RESPONSE: 'error.invalidResponse',
  WS_SERVER_ERROR: 'error.ws.serverError',
  UNKNOWN_ERROR: 'error.generic',
  UNAUTHORIZED: 'error.unauthorized',
  FORBIDDEN: 'error.forbiddenAdmin',
  VALIDATION_ERROR: 'error.validation',
  EMAIL_REQUIRED: 'error.auth.emailRequired',
  UID_TAKEN: 'error.auth.uidTaken',
  EMAIL_TAKEN: 'error.auth.emailTaken',
  INVALID_CREDENTIALS: 'error.auth.invalidCredentials',
  DISPLAY_NAME_REQUIRED: 'error.auth.displayNameRequired',
  INVALID_CURRENT_PASSWORD: 'error.auth.invalidCurrentPassword',
  PASSWORD_UNCHANGED: 'error.auth.passwordUnchanged',
  CANNOT_DEMOTE_SELF: 'error.admin.cannotDemoteSelf',
  CANNOT_DEMOTE_SEED_ADMIN: 'error.admin.cannotDemoteSeedAdmin',
  USER_NOT_FOUND: 'error.admin.userNotFound',
  FEEDBACK_NOT_FOUND: 'error.feedback.notFound',
  RULESET_NOT_FOUND: 'error.ruleset.notFound',
  RULESET_INACTIVE: 'error.ruleset.inactive',
  LAST_RULESET: 'error.ruleset.lastRuleset',
  MATCH_NOT_FOUND: 'error.match.notFound',
  SIDE_TAKEN: 'error.match.sideTaken',
  AUTO_SWAPPED: 'error.match.autoSwapped',
  SIDE_CHOICE_REQUIRED: 'error.match.sideChoiceRequired',
  TRAVELER_ELEMENT_REQUIRED: 'error.match.travelerElementRequired',
  DRAFT_COMPLETE: 'error.match.draftComplete',
  UNKNOWN_CHARACTER: 'error.match.unknownCharacter',
  ALREADY_USED: 'error.match.alreadyUsed',
  PICK_REQUIRED: 'error.match.pickRequired',
  CHARACTER_BANNED: 'error.match.characterBanned',
  TRAVELER_ALREADY_PICKED_BY_SIDE: 'error.match.travelerAlreadyPicked',
  PREVIOUSLY_PICKED: 'error.match.previouslyPicked',
  NOT_OWNED: 'error.match.notOwned',
  UNDO_REQUEST_PENDING: 'error.match.undoRequestPending',
  NO_ACTION_TO_UNDO: 'error.match.noActionToUndo',
  NO_UNDO_REQUEST: 'error.match.noUndoRequest',
  WEAPONS_LOCKED: 'error.match.weaponsLocked',
  INVALID_SLOT: 'error.match.invalidSlot',
  INVALID_REFINEMENT: 'error.match.invalidRefinement',
  UNKNOWN_WEAPON: 'error.match.unknownWeapon',
  INVALID_LINEUP: 'error.match.invalidLineup',
  INVALID_CHAMBER_TIMES: 'error.match.invalidChamberTimes',
  INVALID_SIDE: 'error.match.invalidSide',
  INVALID_AVATAR_CHARACTER: 'error.profile.invalidAvatarCharacter',
  AVATAR_TOO_LARGE: 'error.profile.avatarTooLarge',
  INVALID_AVATAR_IMAGE: 'error.profile.invalidAvatarImage',
  AVATAR_NOT_FOUND: 'error.user.avatarNotFound',
  CANNOT_INVITE_SELF: 'error.invite.cannotInviteSelf',
  MATCH_NOT_IN_LOBBY: 'error.invite.matchNotInLobby',
  ALREADY_IN_MATCH: 'error.invite.alreadyInMatch',
  MATCH_FULL: 'error.invite.matchFull',
  INVITE_COOLDOWN: 'error.invite.cooldown',
  NOTIFICATION_NOT_FOUND: 'error.invite.notFound',
}

function formatSideLabel(
  side: unknown,
  playerName: unknown,
  locale: Locale,
): string {
  const s = typeof side === 'string' ? side : ''
  const name = typeof playerName === 'string' ? playerName.trim() : ''
  if (s !== 'blue' && s !== 'red') {
    return name || t('common.player', undefined, locale)
  }
  const base = s === 'blue' ? t('common.blueTeam', undefined, locale) : t('common.redTeam', undefined, locale)
  return name ? `${base} (${name})` : base
}

function enrichParams(
  rawParams: Record<string, unknown> | undefined,
  locale: Locale,
): TranslationParams | undefined {
  if (!rawParams) return undefined
  const out: TranslationParams = {}
  for (const [k, v] of Object.entries(rawParams)) {
    if (
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean' ||
      v === null ||
      v === undefined
    ) {
      out[k] = v
    }
  }
  if (typeof rawParams.characterSlug === 'string' && !out.character) {
    out.character = getCharacterName(rawParams.characterSlug, locale)
  }
  if (typeof rawParams.weaponSlug === 'string' && !out.weapon) {
    out.weapon = getWeaponName(rawParams.weaponSlug, locale)
  }
  if ('side' in rawParams) {
    out.sideLabel = formatSideLabel(rawParams.side, rawParams.playerName, locale)
    out.sideText =
      rawParams.side === 'blue'
        ? t('common.blueSideFirst', undefined, locale)
        : rawParams.side === 'red'
          ? t('common.redSideSecond', undefined, locale)
          : String(rawParams.side ?? '')
  }
  return out
}

export function translateError(
  errorKeyOrCode: string | undefined,
  params?: Record<string, unknown>,
  fallbackMessage?: string,
  localeOverride?: Locale,
): string {
  const locale = localeOverride ?? getCurrentLocale()
  const enriched = enrichParams(params, locale)

  if (errorKeyOrCode && hasTranslationKey(errorKeyOrCode)) {
    return t(errorKeyOrCode, enriched, locale)
  }
  if (errorKeyOrCode && errorKeyOrCode in CODE_FALLBACK_KEYS) {
    const mapped = CODE_FALLBACK_KEYS[errorKeyOrCode]
    if (mapped) return t(mapped, enriched, locale)
  }
  if (errorKeyOrCode) {
    const httpMatch = /^HTTP_(\d{3})$/.exec(errorKeyOrCode)
    if (httpMatch) {
      return t('error.httpStatus', { status: Number(httpMatch[1]) }, locale)
    }
  }
  return fallbackMessage || t('error.generic', undefined, locale)
}

export function formatErrorDisplay(code: string | undefined, message: string): string {
  const normalized = (code?.trim() || 'UNKNOWN_ERROR').toUpperCase()
  const trimmed = message.trim()
  const prefix = `[${normalized}]`
  if (!trimmed) return prefix
  return trimmed.startsWith(prefix) ? trimmed : `${prefix} ${trimmed}`
}

export function translateNotice(
  notice: WsNoticePayload | null | undefined,
  localeOverride?: Locale,
): string {
  if (!notice) return ''
  const locale = localeOverride ?? getCurrentLocale()
  if (notice.key && hasTranslationKey(notice.key)) {
    return t(notice.key, enrichParams(notice.params, locale), locale)
  }
  return notice.message
}
