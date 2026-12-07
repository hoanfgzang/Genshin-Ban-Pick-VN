import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/components/ui/toast'
import { useT } from '@/i18n'

const HOYOLAB_EXPORT_SCRIPT = [
  '(() => {',
  '  const toSlug = (name) =>',
  '    name',
  "      .normalize('NFD')",
  "      .replace(/[\\u0300-\\u036f]/g, '')",
  '      .toLowerCase()',
  "      .replace(/[^a-z0-9]+/g, '-')",
  "      .replace(/^-+|-+$/g, '');",
  '',
  '  const rawEntries = [];',
  '',
  "  document.querySelectorAll('.main-container .role-medium').forEach((card) => {",
  "    const name = card.querySelector('.name')?.textContent.trim();",
  '    if (!name) return;',
  '',
  "    const levelText = card.querySelector('.level')?.textContent.trim() || '';",
  "    const rawLevel = parseInt(levelText.replace(/\\D+/g, ''), 10) || 1;",
  '    const level = rawLevel >= 100 ? 100 : rawLevel >= 95 ? 95 : 90;',
  '',
  "    const fateText = card.querySelector('.fate-level')?.textContent.trim() || '0';",
  '    const rawConstellation = parseInt(fateText, 10) || 0;',
  '    const constellation = Math.max(0, Math.min(6, rawConstellation));',
  '',
  '    const slug = toSlug(name);',
  '',
  '    // Xử lý riêng nếu HoYoLAB hiển thị là "Traveler", "Nhà Lữ Hành", "Aether" hoặc "Lumine"',
  "    if (slug === 'traveler' || slug === 'nha-lu-hanh') {",
  "      rawEntries.push(['traveler', { slug: 'traveler', constellation, level }]);",
  "    } else if (slug === 'aether') {",
  "      rawEntries.push(['traveler-boy', { slug: 'traveler-boy', constellation, level }]);",
  "    } else if (slug === 'lumine') {",
  "      rawEntries.push(['traveler-girl', { slug: 'traveler-girl', constellation, level }]);",
  '    } else {',
  '      rawEntries.push([slug, { slug, constellation, level }]);',
  '    }',
  '  });',
  '',
  '  // Sắp xếp theo thứ tự bảng chữ cái (a -> z)',
  '  rawEntries.sort(([a], [b]) => a.localeCompare(b));',
  '',
  '  const characters = Object.fromEntries(rawEntries);',
  '',
  '  const result = {',
  '    version: 1,',
  '    characters,',
  "    updatedAt: new Date().toISOString().replace('Z', '000')",
  '  };',
  '',
  '  const jsonString = JSON.stringify(result, null, 2);',
  '',
  '  // Tạo Blob và kích hoạt tải file JSON',
  "  const blob = new Blob([jsonString], { type: 'application/json' });",
  '  const url = URL.createObjectURL(blob);',
  "  const a = document.createElement('a');",
  "  const dateStr = new Date().toISOString().slice(0, 10); // YYYY-MM-DD",
  '',
  '  a.href = url;',
  '  a.download = `genshin-characters-${dateStr}.json`;',
  '  document.body.appendChild(a);',
  '  a.click();',
  '',
  '  // Dọn dẹp bộ nhớ sau khi tải',
  '  document.body.removeChild(a);',
  '  URL.revokeObjectURL(url);',
  '',
  '  console.log(`✅ Đã lấy ${Object.keys(characters).length} nhân vật và tải xuống file ${a.download}!`);',
  '  return result;',
  '})();',
].join('\n')

interface ImportGuideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenImport?: () => void
}

export function ImportGuideDialog({ open, onOpenChange, onOpenImport }: ImportGuideDialogProps) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(HOYOLAB_EXPORT_SCRIPT)
      setCopied(true)
      toast.success(t('inventory.guide.copiedToast'))
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false)
        copyTimerRef.current = null
      }, 2000)
    } catch {
      toast.error(t('inventory.guide.copyErrorToast'))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('inventory.guide.title')}
      className="max-w-3xl"
      footer={
        <>
          {onOpenImport && (
            <Button
              variant="secondary"
              onClick={() => {
                onOpenChange(false)
                onOpenImport()
              }}
            >
              {t('inventory.importJsonBtn')}
            </Button>
          )}
          <Button variant="primary" onClick={() => onOpenChange(false)}>
            {t('common.close')}
          </Button>
        </>
      }
    >
      <ol className="space-y-4 text-sm leading-relaxed text-text/95">
        <li className="space-y-2">
          <p>
            <strong className="text-gold-strong">{t('inventory.guide.step1Label')}</strong>{' '}
            {t('inventory.guide.step1BeforeLink')}{' '}
            <a
              href="https://www.hoyolab.com/"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-hydro underline hover:text-gold-strong"
            >
              HoYoLAB
            </a>
            {t('inventory.guide.step1AfterLink')}{' '}
            <strong>{t('inventory.guide.step1AllChars')}</strong> {t('inventory.guide.step1End')}
          </p>
          <a
            href="/demo/1.png"
            target="_blank"
            rel="noreferrer"
            className="block overflow-hidden rounded-lg border border-line bg-bg/60 transition hover:border-gold/60"
          >
            <img
              src="/demo/1.png"
              alt={t('inventory.guide.step1ImgAlt')}
              loading="lazy"
              className="w-full object-contain"
            />
          </a>
        </li>

        <li className="space-y-2">
          <p>
            <strong className="text-gold-strong">{t('inventory.guide.step2Label')}</strong>{' '}
            {t('inventory.guide.step2BeforeKey')}{' '}
            <kbd className="rounded border border-line bg-bg px-1.5 py-0.5 text-xs font-semibold">F12</kbd>
            {t('inventory.guide.step2AfterKey')}{' '}
            <strong>{t('inventory.guide.step2Inspect')}</strong> {t('inventory.guide.step2Mid')}{' '}
            <strong>Console</strong> {t('inventory.guide.step2End')}
          </p>
          <a
            href="/demo/2.png"
            target="_blank"
            rel="noreferrer"
            className="block overflow-hidden rounded-lg border border-line bg-bg/60 transition hover:border-gold/60"
          >
            <img
              src="/demo/2.png"
              alt={t('inventory.guide.step2ImgAlt')}
              loading="lazy"
              className="w-full object-contain"
            />
          </a>
        </li>

        <li className="space-y-2">
          <p>
            <strong className="text-gold-strong">{t('inventory.guide.step3Label')}</strong>{' '}
            {t('inventory.guide.step3Text')}
          </p>
          <div className="overflow-hidden rounded-lg border border-line bg-bg/80">
            <div className="flex items-center justify-between border-b border-line/80 bg-panel-2/70 px-3 py-1.5">
              <span className="font-mono text-xs text-muted">Console JavaScript</span>
              <Button size="sm" variant="secondary" onClick={handleCopyCode}>
                {copied ? t('inventory.guide.copiedBtn') : t('inventory.guide.copyBtn')}
              </Button>
            </div>
            <pre className="max-h-72 overflow-auto p-3 font-mono text-xs leading-relaxed text-text">
              <code>{HOYOLAB_EXPORT_SCRIPT}</code>
            </pre>
          </div>
        </li>

        <li>
          <p>
            <strong className="text-gold-strong">{t('inventory.guide.step4Label')}</strong>{' '}
            {t('inventory.guide.step4BeforeCode')}{' '}
            <code className="rounded bg-bg px-1.5 py-0.5 text-xs text-gold-strong">&quot;*.json&quot;</code>
            {t('inventory.guide.step4Mid')}{' '}
            <strong>{t('inventory.importJsonBtn')}</strong> {t('inventory.guide.step4End')}
          </p>
        </li>
      </ol>
    </Dialog>
  )
}
