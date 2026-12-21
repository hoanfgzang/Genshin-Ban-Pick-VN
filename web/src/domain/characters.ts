import raw from '@/data/characters.json'
import type { Character } from './character'
import { isTravelerGenderSlug, TRAVELER_ELEMENT_CHARACTERS } from './traveler'

const STATIC_CHARACTERS: readonly Character[] = raw as Character[]

/** Danh sách nhân vật tĩnh + nhân vật mới phát hiện từ server (`GET /api/characters`). */
export let CHARACTERS: readonly Character[] = STATIC_CHARACTERS

/** Tổng số nhân vật hiệu dụng trong kho (Nhà Lữ Hành Nam & Nữ chỉ tính là 1). */
export let EFFECTIVE_CHARACTER_COUNT = CHARACTERS.length - 1

/** Danh sách nhân vật dùng cho bảng Cost & CSV (7 biến thể hệ cho Nhà Lữ Hành). */
export let COST_CHARACTERS: readonly Character[] = [
  ...CHARACTERS.filter((c) => !isTravelerGenderSlug(c.slug)),
  ...TRAVELER_ELEMENT_CHARACTERS,
]

export let COST_CHARACTER_BY_SLUG: ReadonlyMap<string, Character> = new Map(
  COST_CHARACTERS.map((c) => [c.slug, c]),
)

export let CHARACTER_BY_SLUG: ReadonlyMap<string, Character> = new Map([
  ...CHARACTERS.map((c) => [c.slug, c] as const),
  ...TRAVELER_ELEMENT_CHARACTERS.map((c) => [c.slug, c] as const),
])

export function getCharacter(slug: string): Character | undefined {
  return CHARACTER_BY_SLUG.get(slug)
}

let catalogVersion = 0
const catalogListeners = new Set<() => void>()

export function getCatalogVersion(): number {
  return catalogVersion
}

export function subscribeCatalog(listener: () => void): () => void {
  catalogListeners.add(listener)
  return () => catalogListeners.delete(listener)
}

/**
 * Hợp nhất các nhân vật động từ server vào catalog runtime mà không ghi đè bản tĩnh.
 * Trả về true nếu có ít nhất 1 nhân vật mới được thêm vào.
 */
export function mergeDynamicCharacters(remoteChars: readonly Character[]): boolean {
  const seenSlugs = new Set(CHARACTERS.map((c) => c.slug))
  const seenIds = new Set(CHARACTERS.map((c) => c.id))
  const additions = remoteChars.filter(
    (c) => !seenSlugs.has(c.slug) && !seenIds.has(c.id),
  )
  if (additions.length === 0) return false

  CHARACTERS = [...CHARACTERS, ...additions]
  EFFECTIVE_CHARACTER_COUNT = CHARACTERS.length - 1
  COST_CHARACTERS = [
    ...CHARACTERS.filter((c) => !isTravelerGenderSlug(c.slug)),
    ...TRAVELER_ELEMENT_CHARACTERS,
  ]
  COST_CHARACTER_BY_SLUG = new Map(COST_CHARACTERS.map((c) => [c.slug, c]))
  CHARACTER_BY_SLUG = new Map([
    ...CHARACTERS.map((c) => [c.slug, c] as const),
    ...TRAVELER_ELEMENT_CHARACTERS.map((c) => [c.slug, c] as const),
  ])
  catalogVersion += 1
  for (const listener of catalogListeners) {
    listener()
  }
  return true
}
