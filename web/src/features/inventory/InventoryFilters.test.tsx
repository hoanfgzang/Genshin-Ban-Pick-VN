import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FILTER } from './filter'
import { InventoryFilters } from './InventoryFilters'

describe('features/inventory/InventoryFilters', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('không ghi đè chuỗi tiếng Việt trong lúc đang ghép dấu IME và chỉ sync sau khi kết thúc composition', () => {
    vi.useFakeTimers()
    const onChange = vi.fn()
    render(<InventoryFilters filter={DEFAULT_FILTER} onChange={onChange} />)

    const input = screen.getByRole('searchbox')

    fireEvent.compositionStart(input)
    fireEvent.change(input, { target: { value: 'nhaf' } })
    vi.advanceTimersByTime(300)
    expect(onChange).not.toHaveBeenCalled()
    expect(input).toHaveValue('nhaf')

    fireEvent.compositionEnd(input, { currentTarget: { value: 'nhà' }, target: { value: 'nhà' } })
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_FILTER, q: 'nhà' })
  })
})
