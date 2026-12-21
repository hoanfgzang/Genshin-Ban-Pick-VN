import type { Character, Element, WeaponType } from '@/domain/character'
import { getCharacter } from '@/domain/characters'
import type { TieBreakRule } from '@/domain/ruleset'
import { getTravelerElement, isTravelerElementSlug } from '@/domain/traveler'
import type { Weapon } from '@/domain/weapon'
import { getWeapon } from '@/domain/weapons'
import { getCurrentLocale, t } from './store'
import { SUPPORTED_LOCALES, type Locale } from './types'

export function normalizeSearchText(s: string): string {
  return s
    .normalize('NFC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
}

export function getElementLabel(element: Element, localeOverride?: Locale): string {
  const locale = localeOverride ?? getCurrentLocale()
  return t(`element.${element}`, undefined, locale)
}

export function getWeaponTypeLabel(weaponType: WeaponType, localeOverride?: Locale): string {
  const locale = localeOverride ?? getCurrentLocale()
  return t(`weaponType.${weaponType}`, undefined, locale)
}

export function getCharacterName(
  charOrSlug: Pick<Character, 'slug' | 'name' | 'names'> | string | null | undefined,
  localeOverride?: Locale,
): string {
  if (!charOrSlug) return ''
  const locale = localeOverride ?? getCurrentLocale()
  const char = typeof charOrSlug === 'string' ? getCharacter(charOrSlug) : charOrSlug
  const slug = typeof charOrSlug === 'string' ? charOrSlug : charOrSlug.slug

  if (slug === 'traveler-boy') return t('traveler.male', undefined, locale)
  if (slug === 'traveler-girl') return t('traveler.female', undefined, locale)
  if (isTravelerElementSlug(slug)) {
    const el = getTravelerElement(slug)
    if (el) {
      return t('traveler.elementName', { element: getElementLabel(el, locale) }, locale)
    }
  }

  if (!char) return slug
  return char.names?.[locale] ?? char.name
}

export function getWeaponName(
  weaponOrSlug: Pick<Weapon, 'slug' | 'name' | 'names'> | string | null | undefined,
  localeOverride?: Locale,
): string {
  if (!weaponOrSlug) return ''
  const locale = localeOverride ?? getCurrentLocale()
  const weapon = typeof weaponOrSlug === 'string' ? getWeapon(weaponOrSlug) : weaponOrSlug
  if (!weapon) return typeof weaponOrSlug === 'string' ? weaponOrSlug : ''
  return weapon.names?.[locale] ?? weapon.name
}

export function getAllCharacterSearchNames(
  char: Pick<Character, 'slug' | 'name' | 'names'>,
): string[] {
  const values = new Set<string>([char.name, char.slug])
  for (const loc of SUPPORTED_LOCALES) {
    values.add(getCharacterName(char, loc))
    const explicit = char.names?.[loc]
    if (explicit) values.add(explicit)
  }
  return Array.from(values)
}

export function getAllWeaponSearchNames(weapon: Pick<Weapon, 'slug' | 'name' | 'names'>): string[] {
  const values = new Set<string>([weapon.name, weapon.slug])
  for (const loc of SUPPORTED_LOCALES) {
    values.add(getWeaponName(weapon, loc))
    const explicit = weapon.names?.[loc]
    if (explicit) values.add(explicit)
  }
  return Array.from(values)
}

export function matchesCharacterQuery(
  char: Pick<Character, 'slug' | 'name' | 'names'>,
  rawQuery: string,
): boolean {
  const q = normalizeSearchText(rawQuery.trim())
  if (!q) return true
  if (char.slug.toLowerCase().includes(q)) return true
  return getAllCharacterSearchNames(char).some((name) => normalizeSearchText(name).includes(q))
}

export function matchesWeaponQuery(
  weapon: Pick<Weapon, 'slug' | 'name' | 'names'>,
  rawQuery: string,
): boolean {
  const q = normalizeSearchText(rawQuery.trim())
  if (!q) return true
  if (weapon.slug.toLowerCase().includes(q)) return true
  return getAllWeaponSearchNames(weapon).some((name) => normalizeSearchText(name).includes(q))
}

export function getTieBreakOptions(localeOverride?: Locale): ReadonlyArray<{
  value: TieBreakRule
  label: string
  description: string
}> {
  const locale = localeOverride ?? getCurrentLocale()
  return [
    {
      value: 'none',
      label: t('tieBreak.none.label', undefined, locale),
      description: t('tieBreak.none.desc', undefined, locale),
    },
    {
      value: 'lower_cost',
      label: t('tieBreak.lower_cost.label', undefined, locale),
      description: t('tieBreak.lower_cost.desc', undefined, locale),
    },
    {
      value: 'fewer_4star',
      label: t('tieBreak.fewer_4star.label', undefined, locale),
      description: t('tieBreak.fewer_4star.desc', undefined, locale),
    },
    {
      value: 'lower_cost_then_fewer_4star',
      label: t('tieBreak.lower_cost_then_fewer_4star.label', undefined, locale),
      description: t('tieBreak.lower_cost_then_fewer_4star.desc', undefined, locale),
    },
  ]
}
