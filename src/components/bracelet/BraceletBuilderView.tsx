import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Eraser, GripVertical, Search, Trash2 } from 'lucide-react'
import { FIVE_ELEMENTS, type FiveElement } from '../../constants/fiveElements'
import {
  BEAD_SIZE_DISPLAY_PX,
  BEAD_SIZE_LABELS,
  type BeadSizeCategory,
} from '../../constants/beadSizes'
import { beadMatchesCrystalColorId } from '../../constants/crystalColors'
import { EFFICACY_TAGS } from '../../constants/tags'
import { useCart } from '../../contexts/CartContext'
import { fetchActiveBraceletBeads, type BraceletBead } from '../../lib/api/beads'
import { fetchBraceletShopSettings } from '../../lib/api/braceletShopSettings'
import {
  assessBraceletFit,
  computeBraceletBalance,
  formatBeadElements,
  formatBeadSizeLabel,
  suggestedBeadCount,
  type BraceletConfig,
  type BraceletConfigBead,
} from '../../lib/braceletConfig'
import { formatErrorMessage } from '../../lib/formatError'
import { getProductSalePrice } from '../../lib/productPricing'
import { isProductSoldOut } from '../../lib/productStock'
import { productDetailPath } from '../../lib/productSlug'
import type { Product } from '../../lib/types'
import { BraceletSizePicker } from '../products/BraceletSizePicker'
import { CrystalColorFilter } from '../products/CrystalColorFilter'
import { ProductPriceDisplay } from '../products/ProductPriceDisplay'
import { GlassPanel } from '../ui/GlassPanel'
import { BeadsFitAdjustNotice } from './BeadsFitAdjustNotice'
import { BeadsRestockingNotice } from './BeadsRestockingNotice'
import { BeadThumb } from './BeadThumb'
import { BraceletBeadPreview } from './BraceletBeadPreview'

interface BraceletBuilderViewProps {
  product: Product
}

function toConfigBead(bead: BraceletBead, size: BeadSizeCategory): BraceletConfigBead {
  return {
    bead_id: bead.id,
    name: bead.name,
    elements: [...bead.elements],
    size,
    efficacy_tags: bead.efficacy_tags,
    image_url: bead.image_url,
  }
}

/** 客戶五行平衡手串配置器 */
export function BraceletBuilderView({ product }: BraceletBuilderViewProps) {
  const navigate = useNavigate()
  const { addItem, openCart } = useCart()
  const [catalog, setCatalog] = useState<BraceletBead[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [wristSize, setWristSize] = useState<string | null>(null)
  const [goalElements, setGoalElements] = useState<FiveElement[]>([])
  const [goalEfficacy, setGoalEfficacy] = useState<string[]>([])
  const [selected, setSelected] = useState<BraceletConfigBead[]>([])
  const [filterElement, setFilterElement] = useState<FiveElement | '全部'>('全部')
  const [filterColorId, setFilterColorId] = useState<string | null>(null)
  const [filterEfficacy, setFilterEfficacy] = useState<string | '全部'>('全部')
  const [beadSearch, setBeadSearch] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [sizeError, setSizeError] = useState<string | null>(null)
  const [requestOfficialReview, setRequestOfficialReview] = useState(false)
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null)
  const [beadsRestocking, setBeadsRestocking] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const dragFromRef = useRef<number | null>(null)
  /** 加珠時鎖住視窗捲動，並把珠序列表捲到最新一顆 */
  const lockScrollYRef = useRef<number | null>(null)
  const selectedListRef = useRef<HTMLDivElement>(null)

  const soldOut = isProductSoldOut(product)
  const beadHint = suggestedBeadCount(wristSize)

  useLayoutEffect(() => {
    const y = lockScrollYRef.current
    if (y == null) return
    lockScrollYRef.current = null
    const root = document.scrollingElement ?? document.documentElement
    root.scrollTop = y
    window.scrollTo({ top: y, left: 0, behavior: 'auto' })
    const list = selectedListRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [selected])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void Promise.all([fetchActiveBraceletBeads(), fetchBraceletShopSettings()])
      .then(([rows, settings]) => {
        if (cancelled) return
        setCatalog(rows)
        setBeadsRestocking(settings.beads_restocking)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(formatErrorMessage(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const filteredCatalog = useMemo(() => {
    const q = beadSearch.trim().toLowerCase()
    return catalog.filter((b) => {
      if (filterElement !== '全部' && !b.elements.includes(filterElement)) return false
      if (!beadMatchesCrystalColorId(b, filterColorId)) return false
      if (filterEfficacy !== '全部' && !b.efficacy_tags.includes(filterEfficacy)) return false
      if (q && !b.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [catalog, filterElement, filterColorId, filterEfficacy, beadSearch])

  const balance = useMemo(
    () =>
      computeBraceletBalance({
        goals: { elements: goalElements, efficacy: goalEfficacy },
        beads: selected,
      }),
    [goalElements, goalEfficacy, selected]
  )

  const fit = useMemo(
    () => assessBraceletFit(wristSize, selected),
    [wristSize, selected]
  )

  const canAddBeads = Boolean(wristSize)
  const canCheckout = !soldOut && fit.status === 'ok'
  const checkoutHint = useMemo(() => {
    if (soldOut) return '此商品目前無法下單'
    if (!wristSize) return '請先選擇淨手圍'
    if (fit.status === 'empty') return '請點選珠材加入手串'
    if (fit.status === 'need_wrist') return '請選擇實際淨手圍（勿用手圍未定）後再結帳'
    if (fit.status === 'short') {
      return fit.suggestAdd > 0
        ? `還差約 ${fit.suggestAdd} 顆才合身，請繼續加珠`
        : '串長偏短，請再加珠或改選較大咪數'
    }
    if (fit.status === 'long') {
      return fit.suggestRemove > 0
        ? `建議拿掉約 ${fit.suggestRemove} 顆後再結帳`
        : '串長偏長，請減少珠數或改選較小咪數'
    }
    return null
  }, [soldOut, wristSize, fit])

  const toggleGoalElement = (el: FiveElement) => {
    setGoalElements((prev) =>
      prev.includes(el) ? prev.filter((x) => x !== el) : [...prev, el]
    )
  }

  const toggleGoalEfficacy = (tag: string) => {
    setGoalEfficacy((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]
    )
  }

  const addBead = (bead: BraceletBead, size: BeadSizeCategory) => {
    if (!wristSize) {
      setSizeError('請先選擇淨手圍，再點珠加入')
      setFeedback('請先選擇淨手圍')
      window.setTimeout(() => setFeedback(null), 2200)
      return
    }
    setSizeError(null)
    const root = document.scrollingElement ?? document.documentElement
    lockScrollYRef.current = root.scrollTop
    setSelected((prev) => [...prev, toConfigBead(bead, size)])
  }

  const removeAt = (index: number) => {
    setSelected((prev) => prev.filter((_, i) => i !== index))
  }

  const duplicateAt = (index: number) => {
    setSelected((prev) => {
      const bead = prev[index]
      if (!bead) return prev
      const next = [...prev]
      next.splice(index + 1, 0, { ...bead, elements: [...bead.elements], efficacy_tags: [...bead.efficacy_tags] })
      return next
    })
  }

  const clearSelected = () => {
    setSelected([])
    setDraggingIndex(null)
    dragFromRef.current = null
  }

  const moveBead = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return
    setSelected((prev) => {
      if (from >= prev.length || to >= prev.length) return prev
      const next = [...prev]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item)
      return next
    })
  }

  const findListIndexFromPoint = (clientX: number, clientY: number): number | null => {
    const el = document.elementFromPoint(clientX, clientY)
    if (!el) return null
    const row = el.closest('[data-bead-index]')
    if (!row) return null
    const raw = row.getAttribute('data-bead-index')
    if (raw == null) return null
    const index = Number(raw)
    return Number.isFinite(index) ? index : null
  }

  const onDragHandlePointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    index: number
  ) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragFromRef.current = index
    setDraggingIndex(index)
  }

  const onDragHandlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragFromRef.current == null) return
    const over = findListIndexFromPoint(e.clientX, e.clientY)
    if (over == null || over === dragFromRef.current) return
    const from = dragFromRef.current
    moveBead(from, over)
    dragFromRef.current = over
    setDraggingIndex(over)
  }

  const onDragHandlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    dragFromRef.current = null
    setDraggingIndex(null)
  }

  const handleAddToCart = (goCheckout: boolean) => {
    if (soldOut) return
    if (!wristSize) {
      setSizeError('請先選擇淨手圍')
      return
    }
    if (selected.length === 0) {
      setFeedback('請至少加入一顆珠材')
      return
    }
    if (fit.status !== 'ok') {
      setFeedback(checkoutHint || '請調整珠數至合身後再下單')
      window.setTimeout(() => setFeedback(null), 2800)
      return
    }
    setSizeError(null)
    const config: BraceletConfig = {
      wrist_size: wristSize,
      mode: 'self',
      request_official_review: requestOfficialReview,
      goals: { elements: goalElements, efficacy: goalEfficacy },
      beads: selected,
    }
    addItem(product, {
      quantity: 1,
      selectedSize: wristSize,
      braceletConfig: config,
    })
    if (goCheckout) {
      navigate('/checkout')
      return
    }
    openCart()
    setFeedback('已加入購物車')
    window.setTimeout(() => setFeedback(null), 2200)
  }

  return (
    <div className="min-h-screen pt-24 pb-16">
      <div className="mx-auto max-w-6xl min-w-0 overflow-x-clip px-4 sm:px-6">
        <Link
          to={productDetailPath(product)}
          className="inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-amber-glow"
        >
          <ArrowLeft className="h-4 w-4" />
          返回商品頁
        </Link>

        <GlassPanel className="mt-4 p-5 sm:p-8">
          <p className="text-xs tracking-[0.25em] text-amber-glow/70">BRACELET BUILDER</p>
          <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
            自行配珠
          </h1>
          <p className="mt-2 text-sm text-white/55">
            {product.name} · 固定售價 · 出貨時由晶刻依你排的順序串製
          </p>
          <div className="mt-3">
            <ProductPriceDisplay product={product} variant="detail" />
          </div>
          <p className="mt-2 text-xs text-white/40">
            價格為商品固定售價，不依珠材加減。需要更精準配置可
            <Link
              to={productDetailPath(product)}
              className="mx-1 text-amber-glow/90 underline-offset-2 hover:underline"
            >
              改選官方配珠
            </Link>
            。
          </p>

          {beadsRestocking && <BeadsRestockingNotice className="mt-4" />}
          <BeadsFitAdjustNotice className="mt-4" />
          {soldOut && (
            <p className="mt-4 text-sm text-white/40">此商品目前無法下單，僅供預覽配置。</p>
          )}

          <section className="mt-6 space-y-3">
            <h2 className="text-sm tracking-wider text-amber-glow/80">1. 先選淨手圍</h2>
            <BraceletSizePicker
              value={wristSize}
              onChange={(size) => {
                setWristSize(size)
                setSizeError(null)
              }}
            />
            {sizeError && <p className="text-xs text-red-300/90">{sizeError}</p>}
            <p className="text-xs text-white/40">
              建議珠數（以 8mm 估算）：{beadHint.label}
            </p>
          </section>

          {/* 左預覽固定、右選珠捲動：減少上下來回滑 */}
          <div className="mt-8 grid min-w-0 items-start gap-6 lg:grid-cols-2 [overflow-anchor:none]">
            <aside className="sticky top-20 z-10 max-h-[calc(100dvh-5.5rem)] min-w-0 max-w-full space-y-3 overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-void/95 p-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md sm:p-4 lg:top-24">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm tracking-wider text-amber-glow/80">
                    手串預覽
                  </h2>
                  <p className="mt-0.5 text-xs text-white/40">
                    已選 {selected.length} 顆
                    {wristSize
                      ? ` · 建議約 ${beadHint.min}–${beadHint.max}`
                      : ' · 請先選手圍'}
                  </p>
                </div>
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={clearSelected}
                    className="inline-flex items-center gap-1 rounded border border-white/15 px-2.5 py-1 text-xs text-white/55 transition hover:border-rose-300/40 hover:text-rose-200"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    清空
                  </button>
                )}
              </div>

              <div className="min-w-0 max-w-full">
                <BraceletBeadPreview
                  beads={selected}
                  onReorder={(next) => setSelected(next)}
                  onRemoveAt={removeAt}
                  onDuplicateAt={duplicateAt}
                  onClear={clearSelected}
                  showStrip={false}
                />
              </div>

              <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2.5">
                <p
                  className={`text-sm ${
                    fit.status === 'short' || fit.status === 'long'
                      ? 'text-amber-200'
                      : fit.status === 'ok'
                        ? 'text-emerald-300'
                        : 'text-amber-glow'
                  }`}
                >
                  {fit.headline}
                </p>
                <p className="mt-0.5 text-xs text-white/50">{fit.detail}</p>
                {(fit.suggestAdd > 0 || fit.suggestRemove > 0) && (
                  <p className="mt-1 text-xs text-white/65">
                    {fit.suggestAdd > 0
                      ? `建議再加約 ${fit.suggestAdd} 顆`
                      : `建議拿掉約 ${fit.suggestRemove} 顆`}
                  </p>
                )}
              </div>

              <div>
                <p className="text-xs text-white/40">
                  珠序 · 點圓盤可＋／－，列表可拖曳調序
                </p>
                <div
                  ref={selectedListRef}
                  className="mt-2 max-h-[min(28vh,220px)] overflow-y-auto overscroll-contain rounded-lg border border-white/10 bg-black/25 p-2 [overflow-anchor:none] lg:max-h-[240px]"
                >
                  {selected.length === 0 ? (
                    <p className="py-6 text-center text-sm text-white/40">
                      點珠材加入，預覽會即時更新
                    </p>
                  ) : (
                    <ol className="space-y-1.5">
                      {selected.map((bead, index) => {
                        const px = BEAD_SIZE_DISPLAY_PX[bead.size] ?? 40
                        const isDragging = draggingIndex === index
                        return (
                          <li
                            key={`${bead.bead_id}-${bead.size}-${index}`}
                            data-bead-index={index}
                            className={`flex items-center gap-1.5 rounded border p-1.5 transition ${
                              isDragging
                                ? 'border-amber-glow/50 bg-amber-glow/10 opacity-90'
                                : 'border-white/10 bg-black/25'
                            }`}
                          >
                            <button
                              type="button"
                              aria-label={`拖曳調整第 ${index + 1} 顆順序`}
                              onPointerDown={(e) => onDragHandlePointerDown(e, index)}
                              onPointerMove={onDragHandlePointerMove}
                              onPointerUp={onDragHandlePointerUp}
                              onPointerCancel={onDragHandlePointerUp}
                              className="touch-none cursor-grab rounded border border-white/10 p-1 text-white/50 active:cursor-grabbing hover:text-amber-glow"
                            >
                              <GripVertical className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-5 shrink-0 text-center text-[11px] text-white/35">
                              {index + 1}
                            </span>
                            <BeadThumb
                              imageUrl={bead.image_url}
                              name={bead.name}
                              elements={bead.elements}
                              sizePx={Math.min(px, 36)}
                              className="pointer-events-none"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs text-white">{bead.name}</p>
                              <p className="truncate text-[11px] text-white/40">
                                {formatBeadSizeLabel(bead.size)}
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label="移除"
                              onClick={() => removeAt(index)}
                              className="shrink-0 rounded border border-white/10 p-1 text-white/50 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        )
                      })}
                    </ol>
                  )}
                </div>
              </div>
            </aside>

            <section className="min-w-0 [overflow-anchor:none]">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-sm tracking-wider text-amber-glow/80">
                    2. 點珠子放進圈
                  </h2>
                  <p className="mt-1 text-xs text-white/40">
                    點一下即加入左側預覽
                    {!canAddBeads ? ' · 請先選手圍' : ''}
                  </p>
                </div>
              </div>

              {!canAddBeads && (
                <p className="mt-3 rounded-lg border border-amber-glow/25 bg-amber-glow/5 px-3 py-2 text-sm text-amber-100/90">
                  先確認手圍，再點珠子。
                </p>
              )}

              <label className="relative mt-3 block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                <input
                  type="search"
                  value={beadSearch}
                  onChange={(e) => setBeadSearch(e.target.value)}
                  placeholder="搜尋珠材名稱…"
                  className="w-full rounded-lg border border-white/15 bg-black/30 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-white/35"
                />
              </label>

              <div className="mt-4 space-y-3">
                <div>
                  <p className="mb-1.5 text-xs text-white/40">五行</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFilterElement('全部')}
                      className={`rounded-full border px-2.5 py-1 text-xs ${
                        filterElement === '全部'
                          ? 'border-amber-glow/50 text-amber-glow'
                          : 'border-white/15 text-white/45'
                      }`}
                    >
                      全部
                    </button>
                    {FIVE_ELEMENTS.map((el) => (
                      <button
                        key={el}
                        type="button"
                        onClick={() => setFilterElement(el)}
                        className={`rounded-full border px-2.5 py-1 text-xs ${
                          filterElement === el
                            ? 'border-amber-glow/50 text-amber-glow'
                            : 'border-white/15 text-white/45'
                        }`}
                      >
                        {el}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs text-white/40">顏色</p>
                  <div className="overflow-x-auto pb-1">
                    <CrystalColorFilter
                      activeColorId={filterColorId}
                      onSelect={setFilterColorId}
                    />
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs text-white/40">功效</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFilterEfficacy('全部')}
                      className={`rounded-full border px-2.5 py-1 text-xs ${
                        filterEfficacy === '全部'
                          ? 'border-violet-400/50 text-violet-200'
                          : 'border-white/15 text-white/45'
                      }`}
                    >
                      全部
                    </button>
                    {EFFICACY_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setFilterEfficacy(tag)}
                        className={`rounded-full border px-2.5 py-1 text-xs ${
                          filterEfficacy === tag
                            ? 'border-violet-400/50 text-violet-200'
                            : 'border-white/15 text-white/45'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {loading ? (
                <p className="mt-4 text-sm text-white/40">載入珠材中…</p>
              ) : loadError ? (
                <p className="mt-4 text-sm text-red-300/80">{loadError}</p>
              ) : filteredCatalog.length === 0 ? (
                <p className="mt-4 text-sm text-white/40">
                  {catalog.length === 0
                    ? '尚無可選珠材，請稍後再試或聯絡晶刻。'
                    : '沒有符合篩選／搜尋的珠材，請調整條件。'}
                </p>
              ) : (
                <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                  {filteredCatalog.map((bead) => {
                    const previewSize = bead.sizes[0] ?? '7-9'
                    const px = BEAD_SIZE_DISPLAY_PX[previewSize]
                    return (
                      <li
                        key={bead.id}
                        className="rounded-lg border border-white/10 bg-black/25 p-3"
                      >
                        {bead.image_url || bead.elements ? (
                          <div className="mx-auto w-fit">
                            <BeadThumb
                              imageUrl={bead.image_url}
                              name={bead.name}
                              elements={bead.elements}
                              sizePx={Math.max(36, px)}
                            />
                          </div>
                        ) : null}
                        <p className="mt-2 truncate text-center text-sm text-white">
                          {bead.name}
                        </p>
                        <p className="mt-0.5 text-center text-xs text-white/40">
                          {formatBeadElements(bead.elements)}
                          {bead.efficacy_tags[0] ? ` · ${bead.efficacy_tags[0]}` : ''}
                        </p>
                        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                          {bead.sizes.map((size) => (
                            <button
                              key={size}
                              type="button"
                              disabled={!canAddBeads}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => addBead(bead, size)}
                              className="rounded-full border border-amber-glow/35 bg-amber-glow/10 px-2.5 py-1 text-xs text-amber-glow transition hover:bg-amber-glow/20 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              加入 {BEAD_SIZE_LABELS[size]}
                            </button>
                          ))}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>

          <section className="mt-8">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between rounded-lg border border-white/15 bg-black/20 px-4 py-3 text-left text-sm text-white/70 transition hover:border-amber-glow/35"
              aria-expanded={showAdvanced}
            >
              <span>進階參考：五行／功效目標（可不選）</span>
              <span className="text-xs text-white/40">
                {showAdvanced ? '收合' : '展開'}
              </span>
            </button>
            {showAdvanced && (
              <div className="mt-4 space-y-5 rounded-lg border border-white/10 bg-black/20 p-4">
                <p className="text-xs leading-relaxed text-white/45">
                  以下為規則型參考，非個人命盤精準配置。需要更準確可改選官方配珠，或勾選下方請官方協助確認。
                </p>
                <div className="space-y-3">
                  <h3 className="text-xs tracking-wider text-amber-glow/80">
                    想加強的五行
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {FIVE_ELEMENTS.map((el) => {
                      const on = goalElements.includes(el)
                      return (
                        <button
                          key={el}
                          type="button"
                          onClick={() => toggleGoalElement(el)}
                          className={`rounded-full border px-3 py-1.5 text-sm transition ${
                            on
                              ? 'border-amber-glow/60 bg-amber-glow/20 text-amber-glow'
                              : 'border-white/15 text-white/55 hover:border-amber-glow/35'
                          }`}
                        >
                          {el}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="space-y-3">
                  <h3 className="text-xs tracking-wider text-amber-glow/80">
                    想加強的功效
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {EFFICACY_TAGS.map((tag) => {
                      const on = goalEfficacy.includes(tag)
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleGoalEfficacy(tag)}
                          className={`rounded-full border px-3 py-1.5 text-xs transition ${
                            on
                              ? 'border-violet-400/50 bg-violet-400/15 text-violet-200'
                              : 'border-white/15 text-white/55 hover:border-violet-400/30'
                          }`}
                        >
                          {tag}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/25 p-4">
                  <p className="text-xs tracking-wider text-white/45">
                    參考提示 · 非命盤精算
                  </p>
                  <p className="mt-1 text-base text-amber-glow">{balance.headline}</p>
                  <p className="mt-1 text-sm text-white/55">
                    目前 {balance.total} 珠
                    {wristSize
                      ? ` · 8mm 參考 ${beadHint.min}–${beadHint.max} 顆`
                      : ''}
                  </p>
                  <ul className="mt-3 grid grid-cols-5 gap-2 text-center text-sm">
                    {balance.rows.map((row) => (
                      <li key={row.element}>
                        <p
                          className={
                            row.status === 'weak'
                              ? 'text-rose-300'
                              : row.status === 'strong'
                                ? 'text-amber-200'
                                : 'text-white/70'
                          }
                        >
                          {row.element}
                        </p>
                        <p className="text-white/45">{row.count}</p>
                      </li>
                    ))}
                  </ul>
                  {(balance.efficacyMatched.length > 0 ||
                    balance.efficacyMissing.length > 0) && (
                    <div className="mt-3 space-y-1.5 text-sm">
                      {balance.efficacyMatched.length > 0 && (
                        <p className="text-emerald-300/90">
                          已覆蓋：{balance.efficacyMatched.join('、')}
                        </p>
                      )}
                      {balance.efficacyMissing.length > 0 && (
                        <p className="text-rose-300/90">
                          尚未覆蓋：{balance.efficacyMissing.join('、')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {feedback && (
            <p
              className={`mt-6 text-sm ${
                feedback.includes('已加入') ? 'text-emerald-400' : 'text-amber-200'
              }`}
              role="status"
            >
              {feedback}
            </p>
          )}

          <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-lg border border-violet-400/25 bg-violet-400/5 p-4 text-base text-white/75">
            <input
              type="checkbox"
              checked={requestOfficialReview}
              onChange={(e) => setRequestOfficialReview(e.target.checked)}
              className="mt-1 h-4 w-4 accent-violet-300"
            />
            <span>
              <span className="block text-base text-violet-100">
                下單後請官方協助確認配置是否準確
              </span>
              <span className="mt-1.5 block text-sm leading-relaxed text-white/50">
                勾選後，晶刻會在串製前檢視你的珠序，必要時可與你溝通調整
              </span>
            </span>
          </label>

          {!soldOut && (
            <div className="mt-6 space-y-3">
              {checkoutHint && (
                <p className="text-sm text-amber-200/90">{checkoutHint}</p>
              )}
              <div className="flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  disabled={!canCheckout}
                  onClick={() => handleAddToCart(false)}
                  className="flex-1 rounded-lg border border-amber-glow/50 bg-amber-glow/10 py-4 text-sm tracking-[0.15em] text-amber-glow transition hover:bg-amber-glow/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  加入購物車 · NT$ {getProductSalePrice(product)}
                </button>
                <button
                  type="button"
                  disabled={!canCheckout}
                  onClick={() => handleAddToCart(true)}
                  className="flex-1 rounded-lg bg-amber-glow/90 py-4 text-sm font-medium tracking-[0.15em] text-void transition hover:bg-amber-glow disabled:cursor-not-allowed disabled:opacity-40"
                >
                  立即結帳
                </button>
              </div>
              <p className="text-center text-xs text-white/35">
                合身後才能下單 · 固定售價不隨珠材變動
              </p>
            </div>
          )}
        </GlassPanel>
      </div>
    </div>
  )
}
