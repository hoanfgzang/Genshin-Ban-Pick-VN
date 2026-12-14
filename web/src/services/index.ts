import { httpAdminUserService } from './http/adminUserService'
import { httpAnnouncementService } from './http/announcementService'
import { httpAuthService } from './http/authService'
import { httpFeedbackService } from './http/feedbackService'
import { httpInventoryService } from './http/inventoryService'
import { httpMatchService } from './http/matchService'
import { httpNotificationService } from './http/notificationService'
import { httpRuleSetService } from './http/rulesetService'
import { httpUserService } from './http/userService'
import { mockAuthService } from './mock/authService'
import { mockInventoryService } from './mock/inventoryService'
import type {
  AdminUserService,
  AnnouncementService,
  AuthService,
  FeedbackService,
  InventoryService,
  MatchService,
  NotificationService,
  RuleSetService,
  UserService,
} from './types'

const useMock = import.meta.env.VITE_API_MODE === 'mock'

export const authService: AuthService = useMock ? mockAuthService : httpAuthService
export const inventoryService: InventoryService = useMock ? mockInventoryService : httpInventoryService
export const rulesetService: RuleSetService = httpRuleSetService
export const matchService: MatchService = httpMatchService
export const adminUserService: AdminUserService = httpAdminUserService
export const announcementService: AnnouncementService = httpAnnouncementService
export const feedbackService: FeedbackService = httpFeedbackService
export const userService: UserService = httpUserService
export const notificationService: NotificationService = httpNotificationService

export * from './types'
