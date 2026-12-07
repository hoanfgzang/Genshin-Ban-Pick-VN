import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import { syncDocumentLang, useI18nStore } from '@/i18n'

beforeEach(() => {
  useI18nStore.setState({ locale: 'vi' })
  syncDocumentLang('vi')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  useI18nStore.setState({ locale: 'vi' })
  syncDocumentLang('vi')
})
