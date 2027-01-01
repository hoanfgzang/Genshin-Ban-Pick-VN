import type { Inventory } from '@/domain/inventory'
import type { MatchSide, RuleSet, RuleSetConfig } from '@/domain/ruleset'

export type UserRole = 'player' | 'admin' | 'guest'
export type ManagedRole = 'player' | 'admin'

export interface User {
  id: string
  uid: string
  displayName: string
  email: string | null
  role: UserRole
  avatarUrl?: string | null
  isInventoryPublic?: boolean
  isSuperAdmin?: boolean
  isGuest: boolean
  createdAt: string
}

export interface UpdateProfileInput {
  displayName?: string
  email?: string | null
  avatar?: string | null
  isInventoryPublic?: boolean
}

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
}

export interface AdminUserItem {
  id: string
  uid: string
  displayName: string
  email: string | null
  role: ManagedRole
  isSeedAdmin: boolean
  ownedCount: number
  createdAt: string
}

export interface AuthConfig {
  requireEmail: boolean
}

export interface LoginInput {
  uid: string
  password: string
  remember: boolean
}

export interface RegisterInput {
  uid: string
  displayName: string
  email?: string
  password: string
}

export interface RuleSetUpsertInput {
  name: string
  description: string
  isActive: boolean
  isDefault: boolean
  config: RuleSetConfig
}

export type MatchFormat = 'bo1' | 'bo3' | '3v3'
export type MatchStatus =
  | 'lobby'
  | 'drafting'
  | 'weapon_phase'
  | 'scoring'
  | 'between_games'
  | 'finished'
export type WinnerSide = MatchSide | 'draw'
export type WinReason = 'score' | 'lower_cost' | 'fewer_4star' | 'forfeit_timeout' | 'draw'

export interface ChamberTimeInput {
  minutes: number
  seconds: number
}

export interface ChamberDraftInput {
  minutes: string
  seconds: string
}

export interface WeaponUnlockRequest {
  requesterSide: MatchSide
  createdAt: string
}

export interface MatchPlayerInfo {
  userId: string
  uid: string
  displayName: string
  avatarUrl?: string | null
  ownedCount: number
}

export interface MatchPickSlot {
  slot: number
  characterSlug: string
  constellation: number
  level: number
  characterCost: number
  characterCustomCostId?: string | null
  characterCustomCostNote?: string | null
  weaponSlug: string | null
  refinement: number
  weaponCost: number
  weaponRefinementSeconds: number
  weaponCustomCostId?: string | null
  weaponCustomCostNote?: string | null
  totalSlotCost: number
  assignedMemberIndex?: number | null
  isOwnedByMember?: boolean
}

export interface TeamMemberSlot {
  slotIndex: number
  player: MatchPlayerInfo | null
  ready: boolean
  online?: boolean
  ownedCharacters: Record<string, SideOwnedChar>
}

export interface TeamChatMessage {
  id: string
  side: MatchSide
  senderUserId: string
  senderName: string
  senderAvatarUrl?: string | null
  senderMemberIndex: number
  content: string
  createdAt: string
}

export interface SideOwnedChar {
  slug: string
  constellation: number
  level: number
}

export interface UndoRequest {
  requesterSide: MatchSide
  targetStepIndex: number
  targetStepNumber: number
  targetAction: 'ban' | 'pick'
  targetCharacterSlug: string | null
  stepsToRevert: number
  createdAt: string
}

export interface SideState {
  player: MatchPlayerInfo | null
  members?: TeamMemberSlot[]
  ready: boolean
  online?: boolean
  ownedCharacters: Record<string, SideOwnedChar>
  bans: (string | null)[]
  picks: MatchPickSlot[]
  lineup?: number[]
  totalCost: number
  costPenaltySeconds: number
  weaponRefinementSeconds: number
  reserveRemainingSeconds?: number
  overtimePenaltySeconds: number
  weaponsLocked: boolean
  signoraUsedThisGame?: boolean
  supachaiUsedThisGame?: boolean
  supachaiCharacterSlug?: string | null
  draftChambers?: ChamberDraftInput[] | null
  chambers: ChamberTimeInput[] | null
  chamberDiffs: number[] | null
  chamberTotalSeconds: number | null
  finalScore: number | null
  scoreSubmitted: boolean
}

export interface CompletedGameSideSummary {
  side: MatchSide
  player: MatchPlayerInfo | null
  bans: (string | null)[]
  picks: MatchPickSlot[]
  totalCost: number
  costPenaltySeconds: number
  weaponRefinementSeconds: number
  reserveRemainingSeconds?: number
  overtimePenaltySeconds: number
  chamberTotalSeconds: number | null
  finalScore: number | null
  fourStarCount: number
  signoraUsed?: boolean
  supachaiCharacterSlug?: string | null
}

export interface CompletedGameRecord {
  gameNumber: number
  blue: CompletedGameSideSummary
  red: CompletedGameSideSummary
  winnerSide: WinnerSide
  winnerUserId: string | null
  winReason: WinReason
  finishedAt: string
}

export interface NextGameSetup {
  gameNumber: number
  sidePickerUserId: string | null
  autoSwapped: boolean
  blueUserId: string | null
  redUserId: string | null
  readyUserIds: string[]
}

export interface DisconnectedPlayerInfo {
  side: MatchSide
  userId: string
  displayName: string
  memberIndex?: number | null
}

export interface ActiveMatchInfo {
  code: string
  format: MatchFormat
  status: MatchStatus
  paused: boolean
  rulesetName: string
  isConnected: boolean
}

export interface MatchState {
  code: string
  status: MatchStatus
  rulesetId: string
  rulesetName: string
  ruleset: RuleSetConfig
  hostUserId: string
  sides: Record<MatchSide, SideState>
  currentStepIndex: number
  hoverCharacterSlug?: string | null
  turnDeadlineAt: string | null
  paused?: boolean
  pausedReason?: 'player_disconnected' | null
  pausedDisconnectedSides?: MatchSide[]
  pausedDisconnectedPlayers?: DisconnectedPlayerInfo[]
  pausedRemainingSeconds?: number | null
  undoRequest?: UndoRequest | null
  weaponUnlockRequest?: WeaponUnlockRequest | null
  signoraUsedUserIds?: string[]
  supachaiUsedUserIds?: string[]
  winnerSide: WinnerSide | null
  format?: MatchFormat
  maxGames?: number
  winsToWin?: number
  currentGame?: number
  seriesScores?: Record<string, number>
  gameHistory?: CompletedGameRecord[]
  nextGameSetup?: NextGameSetup | null
  winnerUserId?: string | null
  lastGameWinReason?: WinReason | null
  createdAt: string
  finishedAt: string | null
}

export interface MatchSummary {
  id: string
  code: string
  rulesetName: string
  status: MatchStatus
  winnerSide: WinnerSide | null
  bluePlayer: MatchPlayerInfo | null
  redPlayer: MatchPlayerInfo | null
  bluePlayers?: MatchPlayerInfo[]
  redPlayers?: MatchPlayerInfo[]
  blueFinalScore: number | null
  redFinalScore: number | null
  format?: MatchFormat
  currentGame?: number
  maxGames?: number
  blueSeriesWins?: number
  redSeriesWins?: number
  createdAt: string
  finishedAt: string | null
}

/** Lỗi nghiệp vụ hiển thị được cho người dùng. */
export class ServiceError extends Error {
  readonly code: string
  readonly errorKey?: string
  readonly params?: Record<string, unknown>
  readonly status?: number
  constructor(
    code: string,
    message: string,
    errorKey?: string,
    params?: Record<string, unknown>,
    status?: number,
  ) {
    super(message)
    this.code = code
    this.errorKey = errorKey
    this.params = params
    this.status = status
    this.name = 'ServiceError'
  }
}

export interface AuthService {
  getConfig(): Promise<AuthConfig>
  login(input: LoginInput): Promise<User>
  register(input: RegisterInput): Promise<User>
  loginAsGuest(): Promise<User>
  logout(): Promise<void>
  getCurrentUser(): Promise<User | null>
  updateProfile(input: UpdateProfileInput): Promise<User>
  changePassword(input: ChangePasswordInput): Promise<void>
}

export interface InventoryService {
  get(userId: string): Promise<Inventory>
  save(userId: string, inventory: Inventory): Promise<void>
}

export interface RuleSetService {
  list(activeOnly?: boolean): Promise<RuleSet[]>
  get(id: string): Promise<RuleSet>
  create(input: RuleSetUpsertInput): Promise<RuleSet>
  update(id: string, input: RuleSetUpsertInput): Promise<RuleSet>
  remove(id: string): Promise<void>
}

export interface MatchService {
  create(rulesetId: string, format?: MatchFormat): Promise<MatchState>
  get(code: string): Promise<MatchState>
  getActiveMatch(): Promise<ActiveMatchInfo | null>
  listMyMatches(): Promise<MatchSummary[]>
  getWebSocketUrl(code: string): string
}

export interface CatalogSyncStatus {
  enabled: boolean
  intervalDays: number
  lastCheckedAt: string | null
  nextCheckAt: string | null
  lastStatus: 'never' | 'ok' | 'error'
  lastError: string | null
  lastFoundCount: number
  dynamicCharacterCount: number
}

export interface CatalogSyncCheckResult extends CatalogSyncStatus {
  checked: boolean
  newCharacters: Array<{ slug: string; name: string }>
  notifiedUsers: number
}

export interface AdminUserService {
  list(
    params?: { q?: string; role?: ManagedRole | 'all' },
    adminSecret?: string,
  ): Promise<AdminUserItem[]>
  updateRole(userId: string, role: ManagedRole, adminSecret?: string): Promise<AdminUserItem>
  updateRoleByUid(uid: string, role: ManagedRole, adminSecret?: string): Promise<AdminUserItem>
  getCatalogSyncStatus(): Promise<CatalogSyncStatus>
  triggerCatalogSyncCheck(): Promise<CatalogSyncCheckResult>
}

export type FeedbackStatus = 'new' | 'read' | 'acknowledged'

export interface CreateFeedbackInput {
  title: string
  content: string
}

export interface FeedbackSubmitted {
  id: string
  createdAt: string
}

export interface FeedbackAdminItem {
  id: string
  userId: string
  uid: string
  displayName: string
  title: string
  content: string
  status: FeedbackStatus
  createdAt: string
  updatedAt: string
}

export interface FeedbackService {
  submit(input: CreateFeedbackInput): Promise<FeedbackSubmitted>
  list(params?: { q?: string; status?: FeedbackStatus | 'all' }): Promise<FeedbackAdminItem[]>
  updateStatus(id: string, status: FeedbackStatus): Promise<FeedbackAdminItem>
  remove(id: string): Promise<void>
}

export interface PublicUserCard {
  id: string
  uid: string
  displayName: string
  avatarUrl: string | null
  role: ManagedRole
  isInventoryPublic: boolean
  ownedCount: number | null
  isOnline: boolean
  createdAt: string
}

export interface PublicUserProfile extends PublicUserCard {
  inventory: Inventory | null
  recentMatches: MatchSummary[]
}

export interface UserService {
  search(q?: string, limit?: number): Promise<PublicUserCard[]>
  getPublicProfile(uid: string): Promise<PublicUserProfile>
}

export type NotificationKind = 'match_invite' | 'new_characters'
export type NotificationStatus = 'pending' | 'accepted' | 'declined' | 'added' | 'dismissed'
export type NotificationAction = 'accept' | 'decline' | 'add' | 'dismiss'

export interface NewCharacterNoticeItem {
  slug: string
  name: string
  names?: { vi?: string; en?: string; ko?: string } | null
  rarity: number
  element: string | null
  weapon: string
  icon: string
  release?: string | null
}

export interface NotificationSenderInfo {
  userId: string
  uid: string
  displayName: string
  avatarUrl?: string | null
}

export interface NotificationItem {
  id: string
  kind: NotificationKind
  status: NotificationStatus
  isRead: boolean
  sender: NotificationSenderInfo
  matchCode: string | null
  matchStatus: MatchStatus | null
  matchFormat: MatchFormat | null
  rulesetName: string | null
  characters?: NewCharacterNoticeItem[] | null
  createdAt: string
  respondedAt: string | null
}

export interface NotificationList {
  items: NotificationItem[]
  unreadCount: number
}

export interface NotificationService {
  listMyNotifications(): Promise<NotificationList>
  sendMatchInvite(code: string, targetUid: string): Promise<NotificationItem>
  respondInvite(notificationId: string, action: NotificationAction): Promise<NotificationItem>
  markAllRead(): Promise<void>
  getWebSocketUrl(): string
}

export interface AnnouncementItem {
  id: string
  title: string
  content: string
  versionTag?: string | null
  isPinned: boolean
  authorUserId: string
  authorUid: string
  authorDisplayName: string
  createdAt: string
  updatedAt: string
}

export interface CreateAnnouncementInput {
  title: string
  content: string
  versionTag?: string | null
  isPinned?: boolean
}

export interface UpdateAnnouncementInput {
  title?: string
  content?: string
  versionTag?: string | null
  isPinned?: boolean
}

export interface AnnouncementService {
  list(): Promise<AnnouncementItem[]>
  create(input: CreateAnnouncementInput): Promise<AnnouncementItem>
  update(id: string, input: UpdateAnnouncementInput): Promise<AnnouncementItem>
  remove(id: string): Promise<void>
}
