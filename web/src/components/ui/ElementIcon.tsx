import type { Element } from '@/domain/character'
import { getElementLabel, useI18nStore } from '@/i18n'
import { cn } from '@/lib/cn'

/** Biểu tượng nguyên tố Genshin Impact chính thức (/elements/<element>.svg). */
export function ElementIcon({ element, className }: { element: Element; className?: string }) {
  const locale = useI18nStore((s) => s.locale)
  const label = getElementLabel(element, locale)
  return (
    <img
      src={`/elements/${element}.svg`}
      alt={label}
      title={label}
      draggable={false}
      className={cn(
        'inline-block size-5 shrink-0 select-none object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]',
        className,
      )}
    />
  )
}
