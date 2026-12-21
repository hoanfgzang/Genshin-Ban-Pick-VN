import { ELEMENT_LABEL, type Element } from '@/domain/character'
import { cn } from '@/lib/cn'

const COLOR: Record<Element, string> = {
  pyro: 'text-pyro',
  hydro: 'text-hydro',
  anemo: 'text-anemo',
  electro: 'text-electro',
  dendro: 'text-dendro',
  cryo: 'text-cryo',
  geo: 'text-geo',
}

const ELEMENT_PATHS: Record<Element, string> = {
  // Pyro: ngọn lửa
  pyro: 'M12 2c.6 3.2-1.8 5.2-1.8 7.8 0 1.4.9 2.4 2.1 2.4 1.5 0 2.5-1.3 2.5-3.1 0-.9-.2-1.8-.6-2.6 2.8 1.5 4.8 4.4 4.8 7.8 0 4.3-3.1 7.7-7 7.7s-7-3.4-7-7.7c0-3.1 1.7-5.9 4.2-7.4-.2.8-.2 1.7.1 2.4.4.9 1.2 1.4 2.1 1.4 1.2 0 2.1-.9 2.1-2.2 0-1.9-1.7-3.6-1.5-6.5z',
  // Hydro: giọt nước với gợn sóng bên trong
  hydro: 'M12 2.2C8.6 6.8 5.5 10.6 5.5 14.3a6.5 6.5 0 0 0 13 0c0-3.7-3.1-7.5-6.5-12.1zm0 16.3a3.7 3.7 0 0 1-3.7-3.7c0-1.3.7-2.7 1.7-4.1.2 1.4 1.1 2.4 2.4 2.4 1 0 1.8-.6 2.2-1.5.7 1.1 1.1 2.1 1.1 3.2a3.7 3.7 0 0 1-3.7 3.7z',
  // Anemo: xoáy gió 3 cánh
  anemo: 'M12 3a9 9 0 0 0-8.6 6.3c1.6-.8 3.6-.7 5 .4 1.2.9 1.6 2.4 1 3.7-.5 1.1-1.7 1.7-2.9 1.5 1.4 3.5 5.1 5.6 9 4.9 3.6-.6 6.3-3.7 6.5-7.4.1-2.4-.9-4.7-2.6-6.3-1.7 1.7-4.2 2.2-6.4 1.2-1.6-.7-2.5-2.3-2.3-4 .1-.2.2-.3.3-.3zm0 5.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z',
  // Electro: tia sét trong vòng tròn
  electro: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1.4 3.5-1.1 4.9h3.4l-5.1 8.1 1.1-5H8.3l5.1-8z',
  // Dendro: chiếc lá / mầm cây
  dendro: 'M12 2.5C7.6 5.3 5 9.2 5 13.4c0 3.7 2.8 6.8 6.4 7.1V13c-1.4-.4-2.5-1.4-3-2.8 1.5.2 2.8 1 3.6 2.2.8-1.2 2.1-2 3.6-2.2-.5 1.4-1.6 2.4-3 2.8v7.5c3.6-.3 6.4-3.4 6.4-7.1 0-4.2-2.6-8.1-7-10.9z',
  // Cryo: bông tuyết 6 cánh
  cryo: 'M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M12 6l-2-2m2 2 2-2m-2 14-2 2m2-2 2 2M6.8 9 4.1 9.7M6.8 9 6.1 6.3M17.2 15l2.7-.7M17.2 15l.7 2.7M17.2 9l.7-2.7M17.2 9l2.7.7M6.8 15l-.7 2.7M6.8 15l-2.7-.7',
  // Geo: khối đá lục giác / hình thoi
  geo: 'M12 2 4.5 7.5v9L12 22l7.5-5.5v-9L12 2zm0 3.2 4.6 3.4v6.8L12 18.8l-4.6-3.4V8.6L12 5.2zm0 3.1L9.2 10.5v3L12 15.7l2.8-2.2v-3L12 8.3z',
}

/** Biểu tượng nguyên tố Genshin Impact (SVG). */
export function ElementIcon({ element, className }: { element: Element; className?: string }) {
  const label = ELEMENT_LABEL[element]
  const isCryo = element === 'cryo'
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 24 24"
      className={cn('inline-block size-5 shrink-0', COLOR[element], className)}
      fill={isCryo ? 'none' : 'currentColor'}
      stroke={isCryo ? 'currentColor' : 'none'}
      strokeWidth={isCryo ? 1.8 : undefined}
      strokeLinecap={isCryo ? 'round' : undefined}
      strokeLinejoin={isCryo ? 'round' : undefined}
    >
      <title>{label}</title>
      <path d={ELEMENT_PATHS[element]} />
    </svg>
  )
}
