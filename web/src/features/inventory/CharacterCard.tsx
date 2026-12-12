import { ElementIcon } from '@/components/ui/ElementIcon'
import type { Character } from '@/domain/character'
import type { OwnedCharacter } from '@/domain/inventory'
import { getCharacterName, getElementLabel, useT } from '@/i18n'
import { cn } from '@/lib/cn'

interface CharacterCardProps {
  character: Character
  owned: OwnedCharacter | undefined
  mode: 'edit' | 'quick' | 'readonly'
  onClick?: () => void
}

const LEVEL_STYLE: Record<number, string> = {
  90: 'bg-black/60 text-text',
  95: 'bg-hydro/85 text-black',
  100: 'bg-gradient-to-r from-gold-strong to-geo text-black',
}

export function CharacterCard({ character: c, owned, mode, onClick }: CharacterCardProps) {
  const { locale, t } = useT()
  const charName = getCharacterName(c, locale)
  const label = [
    charName,
    c.element ? getElementLabel(c.element, locale) : null,
    t('inventory.starLabel', { rarity: c.rarity }),
    owned
      ? t('inventory.cardOwnedAria', { c: owned.constellation, lv: owned.level })
      : t('inventory.cardMissingAria'),
  ]
    .filter(Boolean)
    .join(', ')

  const isReadonly = mode === 'readonly'

  return (
    <button
      type="button"
      onClick={isReadonly ? undefined : onClick}
      disabled={isReadonly}
      aria-label={label}
      aria-pressed={mode === 'quick' ? !!owned : undefined}
      title={charName}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-lg border text-left transition',
        !isReadonly && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/40',
        owned
          ? cn('border-gold/40', !isReadonly && 'hover:border-gold')
          : cn('border-line/60', !isReadonly && 'hover:border-line'),
      )}
    >
      <div
        className={cn(
          'relative aspect-square w-full bg-gradient-to-br',
          c.rarity === 5 ? 'from-r5-from to-r5-to' : 'from-r4-from to-r4-to',
          !owned && cn('opacity-35 grayscale', !isReadonly && 'group-hover:opacity-60'),
        )}
      >
        <img
          src={c.icon}
          alt=""
          loading="lazy"
          width={128}
          height={128}
          className="size-full object-cover"
        />
        {c.element && <ElementIcon element={c.element} className="absolute top-1.5 left-1.5 size-4" />}

        {owned && (
          <>
            <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[11.55px] leading-none font-bold text-gold-strong">
              C{owned.constellation}
            </span>
            <span
              className={cn(
                'absolute right-1 bottom-1 rounded px-1.5 py-0.5 text-[11.55px] leading-none font-bold',
                LEVEL_STYLE[owned.level],
              )}
            >
              {owned.level}
            </span>
          </>
        )}
        {mode === 'quick' && (
          <span
            aria-hidden="true"
            className={cn(
              'absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full border-2 text-[11px] font-bold',
              owned ? 'border-gold bg-gold text-bg' : 'border-white/60 bg-black/40',
            )}
          >
            {owned ? '✓' : ''}
          </span>
        )}
      </div>
      <span className="truncate bg-white px-1.5 py-1 text-center text-[12.1px] font-semibold text-black">
        {charName}
      </span>
    </button>
  )
}
