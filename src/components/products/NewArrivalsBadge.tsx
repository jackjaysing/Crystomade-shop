interface NewArrivalsBadgeProps {
  className?: string
  /** heading：區塊標題旁；filter：品類導覽按鈕內 */
  variant?: 'heading' | 'filter'
}

/** 首頁「新上架」旁的閃動 NEW 貼圖 */
export function NewArrivalsBadge({
  className = '',
  variant = 'heading',
}: NewArrivalsBadgeProps) {
  const sizeClass =
    variant === 'heading'
      ? 'px-1.5 py-0.5 text-[10px] sm:text-xs'
      : 'px-1 py-px text-[9px]'

  return (
    <span
      className={`new-arrivals-badge pointer-events-none inline-flex shrink-0 items-center rounded-sm bg-red-500 font-bold leading-none tracking-wider text-white shadow-lg ${sizeClass} ${className}`}
      aria-hidden
    >
      NEW
    </span>
  )
}
