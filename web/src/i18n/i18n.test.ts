import { describe, expect, it } from 'vitest'
import { CHARACTER_BY_SLUG, CHARACTERS } from '@/domain/characters'
import { TRAVELER_ELEMENT_CHARACTERS } from '@/domain/traveler'
import { WEAPON_BY_SLUG, WEAPONS_LIST } from '@/domain/weapons'
import {
  DICTIONARIES,
  detectBrowserLocale,
  formatErrorDisplay,
  getCharacterName,
  getWeaponName,
  matchesCharacterQuery,
  matchesWeaponQuery,
  t,
  translateError,
  translateNotice,
  useI18nStore,
  type Locale,
} from '@/i18n'

function extractPlaceholders(template: string): string[] {
  return [...template.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()
}

describe('i18n core & localization', () => {
  it('nhận diện ngôn ngữ trình duyệt chính xác với fallback en', () => {
    expect(detectBrowserLocale(['vi-VN', 'en-US'])).toBe('vi')
    expect(detectBrowserLocale(['ko-KR', 'en-US'])).toBe('ko')
    expect(detectBrowserLocale(['en-GB'])).toBe('en')
    expect(detectBrowserLocale(['ja-JP', 'fr-FR'])).toBe('en')
    expect(detectBrowserLocale(['ja-JP', 'ko'])).toBe('ko')
    expect(detectBrowserLocale([])).toBe('en')
  })

  it('lưu locale vào localStorage và đồng bộ document.documentElement.lang', () => {
    useI18nStore.getState().setLocale('ko')
    expect(useI18nStore.getState().locale).toBe('ko')
    expect(JSON.parse(localStorage.getItem('gbp:v1:locale') ?? 'null')).toBe('ko')
    expect(document.documentElement.lang).toBe('ko')

    useI18nStore.getState().setLocale('en')
    expect(useI18nStore.getState().locale).toBe('en')
    expect(JSON.parse(localStorage.getItem('gbp:v1:locale') ?? 'null')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })

  it('đảm bảo 100% key và placeholder khớp giữa 3 bộ từ điển vi / en / ko', () => {
    const viKeys = Object.keys(DICTIONARIES.vi).sort()
    const enKeys = Object.keys(DICTIONARIES.en).sort()
    const koKeys = Object.keys(DICTIONARIES.ko).sort()

    expect(enKeys).toEqual(viKeys)
    expect(koKeys).toEqual(viKeys)

    for (const key of viKeys) {
      const k = key as keyof typeof DICTIONARIES.vi
      const viVal = DICTIONARIES.vi[k]
      const enVal = DICTIONARIES.en[k]
      const koVal = DICTIONARIES.ko[k]

      expect(viVal.trim().length, `vi.${key} rỗng`).toBeGreaterThan(0)
      expect(enVal.trim().length, `en.${key} rỗng`).toBeGreaterThan(0)
      expect(koVal.trim().length, `ko.${key} rỗng`).toBeGreaterThan(0)

      const expectedVars = extractPlaceholders(viVal)
      expect(extractPlaceholders(enVal), `Placeholder lệch ở en.${key}`).toEqual(expectedVars)
      expect(extractPlaceholders(koVal), `Placeholder lệch ở ko.${key}`).toEqual(expectedVars)
    }
  })

  it('nội suy biến {{var}} trong template chính xác cho cả 3 ngôn ngữ', () => {
    expect(t('userMenu.accountAria', { name: 'Furina' }, 'vi')).toBe('Tài khoản Furina')
    expect(t('userMenu.accountAria', { name: 'Furina' }, 'en')).toBe('Account Furina')
    expect(t('userMenu.accountAria', { name: 'Furina' }, 'ko')).toBe('Furina 계정')
  })

  it('dịch tên nhân vật và vũ khí đầy đủ 3 ngôn ngữ bao gồm Nhà Lữ Hành 7 hệ', () => {
    // Mọi nhân vật và vũ khí trong catalog đều có names đầy đủ 3 ngôn ngữ
    for (const ch of CHARACTERS) {
      expect(ch.names?.vi, `Thiếu names.vi cho ${ch.slug}`).toBeTruthy()
      expect(ch.names?.en, `Thiếu names.en cho ${ch.slug}`).toBeTruthy()
      expect(ch.names?.ko, `Thiếu names.ko cho ${ch.slug}`).toBeTruthy()
    }
    for (const wp of WEAPONS_LIST) {
      expect(wp.names?.vi, `Thiếu names.vi cho ${wp.slug}`).toBeTruthy()
      expect(wp.names?.en, `Thiếu names.en cho ${wp.slug}`).toBeTruthy()
      expect(wp.names?.ko, `Thiếu names.ko cho ${wp.slug}`).toBeTruthy()
    }

    const furina = CHARACTER_BY_SLUG.get('furina')!
    expect(getCharacterName(furina, 'vi')).toBe('Furina')
    expect(getCharacterName(furina, 'en')).toBe('Furina')
    expect(getCharacterName(furina, 'ko')).toBe('푸리나')

    const wanderer = CHARACTER_BY_SLUG.get('wanderer')!
    expect(getCharacterName(wanderer, 'vi')).toBe('Kẻ Lang Thang')
    expect(getCharacterName(wanderer, 'en')).toBe('Wanderer')
    expect(getCharacterName(wanderer, 'ko')).toBe('방랑자')

    const amos = WEAPON_BY_SLUG.get('amos-bow')!
    expect(getWeaponName(amos, 'vi')).toBe('Cung Amos')
    expect(getWeaponName(amos, 'en')).toBe("Amos' Bow")
    expect(getWeaponName(amos, 'ko')).toBe('아모스의 활')

    const travelerPyro = TRAVELER_ELEMENT_CHARACTERS.find((c) => c.slug === 'traveler-pyro')!
    expect(getCharacterName(travelerPyro, 'vi')).toBe('Nhà Lữ Hành (Hỏa)')
    expect(getCharacterName(travelerPyro, 'en')).toBe('Traveler (Pyro)')
    expect(getCharacterName(travelerPyro, 'ko')).toBe('여행자 (불)')
  })

  it('tìm kiếm nhân vật và vũ khí xuyên 3 ngôn ngữ', () => {
    const furina = CHARACTER_BY_SLUG.get('furina')!
    const wanderer = CHARACTER_BY_SLUG.get('wanderer')!
    const travelerBoy = CHARACTER_BY_SLUG.get('traveler-boy')!
    const amos = WEAPON_BY_SLUG.get('amos-bow')!

    expect(matchesCharacterQuery(furina, '푸리나')).toBe(true)
    expect(matchesCharacterQuery(wanderer, 'ke lang thang')).toBe(true)
    expect(matchesCharacterQuery(wanderer, '방랑자')).toBe(true)
    expect(matchesCharacterQuery(wanderer, 'wanderer')).toBe(true)
    expect(matchesCharacterQuery(travelerBoy, '여행자')).toBe(true)
    expect(matchesCharacterQuery(travelerBoy, 'traveler')).toBe(true)
    expect(matchesCharacterQuery(travelerBoy, 'nha lu hanh')).toBe(true)

    expect(matchesWeaponQuery(amos, '아모스')).toBe(true)
    expect(matchesWeaponQuery(amos, 'cung amos')).toBe(true)
    expect(matchesWeaponQuery(amos, "Amos' Bow")).toBe(true)
  })

  it('dịch lỗi theo errorKey, fallback code và fallback message gốc', () => {
    const params = { owned: 5, required: 16 }
    expect(translateError('error.match.notEnoughCharacters', params, 'Fallback VI', 'vi')).toContain('5')
    expect(translateError('error.match.notEnoughCharacters', params, 'Fallback VI', 'vi')).toContain('16')
    expect(translateError('error.match.notEnoughCharacters', params, 'Fallback VI', 'en')).toContain('5')
    expect(translateError('error.match.notEnoughCharacters', params, 'Fallback VI', 'en')).toContain('16')
    expect(translateError('error.match.notEnoughCharacters', params, 'Fallback VI', 'ko')).toContain('5')
    expect(translateError('error.match.notEnoughCharacters', params, 'Fallback VI', 'ko')).toContain('16')

    expect(translateError('INVALID_CREDENTIALS', undefined, 'Sai UID hoặc mật khẩu.', 'en')).toBe(
      'Incorrect UID or password.',
    )
    expect(translateError('INVALID_CREDENTIALS', undefined, 'Sai UID hoặc mật khẩu.', 'ko')).toBe(
      'UID 또는 비밀번호가 올바르지 않습니다.',
    )

    expect(translateError('error.nonexistent.key', undefined, 'Custom message', 'en')).toBe(
      'Custom message',
    )
  })

  it('dịch WS notice với tham số side/playerName theo ngôn ngữ của từng người chơi', () => {
    const notice = {
      tone: 'info' as const,
      key: 'match.notice.undoPlayer',
      params: {
        side: 'blue',
        playerName: 'Player A',
      },
      message: 'Đội Xanh (Player A) đã lùi lại lượt trước.',
    }
    const locales: Locale[] = ['vi', 'en', 'ko']
    const rendered = Object.fromEntries(locales.map((l) => [l, translateNotice(notice, l)]))

    expect(rendered.vi).toContain('Đội Xanh (Player A)')
    expect(rendered.en).toContain('Blue Team (Player A)')
    expect(rendered.ko).toContain('블루 팀 (Player A)')
  })

  it('chuẩn hóa hiển thị Error Code và không chứa chuỗi kỹ thuật Python/Backend ở error.network', () => {
    for (const loc of ['vi', 'en', 'ko'] as const) {
      const msg = DICTIONARIES[loc]['error.network'].toLowerCase()
      expect(msg, `${loc} error.network không được nhắc Python`).not.toContain('python')
      expect(msg, `${loc} error.network không được nhắc Backend`).not.toContain('backend')
    }

    expect(translateError('HTTP_502', undefined, undefined, 'vi')).toBe('Lỗi máy chủ (502).')
    expect(translateError('HTTP_502', undefined, undefined, 'en')).toBe('Server error (502).')
    expect(translateError('HTTP_502', undefined, undefined, 'ko')).toBe('서버 오류 (502).')

    expect(formatErrorDisplay('err_network', 'Không thể kết nối tới máy chủ.')).toBe(
      '[ERR_NETWORK] Không thể kết nối tới máy chủ.',
    )
    expect(formatErrorDisplay('HTTP_502', '[HTTP_502] Lỗi máy chủ (502).')).toBe(
      '[HTTP_502] Lỗi máy chủ (502).',
    )
    expect(formatErrorDisplay(undefined, '')).toBe('[UNKNOWN_ERROR]')
  })
})
