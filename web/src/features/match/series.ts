import { getCharacter } from '@/domain/characters'
import { findActiveCostMilestone, formatCost, formatSeconds } from '@/domain/cost'
import type { CostRules, MatchSide } from '@/domain/ruleset'
import { t as translate, type Locale } from '@/i18n'
import type {
  CompletedGameRecord,
  MatchPickSlot,
  MatchState,
  WinnerSide,
  WinReason,
} from '@/services'

export interface UserGamePickHistory {
  gameNumber: number
  side: MatchSide
  picks: MatchPickSlot[]
  winnerSide: WinnerSide
  isWinner: boolean
}

export function getPriorGames(state: MatchState): CompletedGameRecord[] {
  const current = state.currentGame ?? 1
  return [...(state.gameHistory ?? [])]
    .filter((g) => g.gameNumber < current)
    .sort((a, b) => a.gameNumber - b.gameNumber)
}

export function getLockedCharactersByUser(
  gameHistory: readonly CompletedGameRecord[] | undefined,
  userId: string | undefined,
  beforeGame?: number,
): Map<string, number> {
  const locked = new Map<string, number>()
  if (!gameHistory || !userId) return locked

  const sorted = [...gameHistory].sort((a, b) => a.gameNumber - b.gameNumber)
  for (const game of sorted) {
    if (beforeGame !== undefined && game.gameNumber >= beforeGame) continue
    for (const sideSummary of [game.blue, game.red]) {
      if (sideSummary.player?.userId === userId) {
        for (const pick of sideSummary.picks) {
          if (!locked.has(pick.characterSlug)) {
            locked.set(pick.characterSlug, game.gameNumber)
          }
        }
      }
    }
  }
  return locked
}

export function getPreviousPicksByGameForUser(
  gameHistory: readonly CompletedGameRecord[] | undefined,
  userId: string | undefined,
  beforeGame?: number,
): UserGamePickHistory[] {
  if (!gameHistory || !userId) return []

  const result: UserGamePickHistory[] = []
  const sorted = [...gameHistory].sort((a, b) => a.gameNumber - b.gameNumber)
  for (const game of sorted) {
    if (beforeGame !== undefined && game.gameNumber >= beforeGame) continue
    for (const side of ['blue', 'red'] as const) {
      const summary = game[side]
      if (summary.player?.userId === userId) {
        result.push({
          gameNumber: game.gameNumber,
          side,
          picks: summary.picks,
          winnerSide: game.winnerSide,
          isWinner: game.winnerSide === side,
        })
      }
    }
  }
  return result
}

export function getSeriesWinsForSide(state: MatchState, side: MatchSide): number {
  const uid = state.sides[side].player?.userId
  if (!uid) return 0
  return state.seriesScores?.[uid] ?? 0
}

export function countFourStarPicks(picks: readonly MatchPickSlot[]): number {
  let count = 0
  for (const p of picks) {
    if (getCharacter(p.characterSlug)?.rarity === 4) {
      count += 1
    }
  }
  return count
}

export function formatWinReason(
  reason: WinReason | null | undefined,
  locale?: Locale,
): string | null {
  switch (reason) {
    case 'lower_cost':
      return translate('match.winReason.lower_cost', undefined, locale)
    case 'fewer_4star':
      return translate('match.winReason.fewer_4star', undefined, locale)
    case 'forfeit_timeout':
      return translate('match.winReason.forfeit_timeout', undefined, locale)
    case 'draw':
      return translate('match.winReason.draw', undefined, locale)
    default:
      return null
  }
}

export function formatLocalizedMilestoneSummary(
  totalCost: number,
  costRules: CostRules,
  locale?: Locale,
): { rangeLabel: string; rateLabel: string } {
  const cost = Math.max(0, totalCost)
  const active = findActiveCostMilestone(cost, costRules)

  if (cost <= 0 && (!active || active.bonusSeconds <= 0)) {
    return {
      rangeLabel: '0 cost',
      rateLabel: translate('match.milestone.noPenalty', undefined, locale),
    }
  }

  if (active) {
    const maxLabel = active.maxCost === null ? '∞' : formatCost(active.maxCost)
    return {
      rangeLabel: `${formatCost(active.minCost)} → ${maxLabel}`,
      rateLabel: `${formatSeconds(active.secondsPerCost)}/cost${
        active.bonusSeconds > 0 ? ` + ${formatSeconds(active.bonusSeconds)}` : ''
      }`,
    }
  }

  return {
    rangeLabel: translate('match.milestone.baseRate', undefined, locale),
    rateLabel: `${formatSeconds(costRules.baseSecondsPerCost)}/cost`,
  }
}
