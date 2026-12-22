interface SaleSectionBadgeProps {
  className?: string
  /** heading：區塊標題旁；filter：品類導覽按鈕內 */
  variant?: 'heading' | 'filter'
}

/** 首頁「活動」旁的閃動 SALE 貼圖 */
export function SaleSectionBadge({
  className = '',
  variant = 'heading',
}: SaleSectionBadgeProps) {
  const sizeClass =
    variant === 'heading'
      ? 'px-1.5 py-0.5 text-[10px] sm:text-xs'
      : 'px-1 py-px text-[9px]'

  return (
    <span
      className={`sale-section-badge pointer-events-none inline-flex shrink-0 items-center rounded-sm bg-amber-glow font-bold leading-none tracking-wider text-void shadow-lg ${sizeClass} ${className}`}
      aria-hidden
    >
      SALE
    </span>
  )
}
