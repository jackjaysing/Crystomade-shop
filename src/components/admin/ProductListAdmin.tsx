import { useMemo, useState } from 'react'
import {
  CAMPAIGN_SECTION_ID,
  NEW_ARRIVALS_SECTION_ID,
  getProductCategoryLabel,
  PRODUCT_CATEGORIES,
} from '../../constants/categories'
import { getStudioLocationLabel } from '../../constants/studioLocations'
import { isProductSoldOut } from '../../lib/productStock'
import {
  markProductSold,
  setProductHot,
  swapProductOrder,
} from '../../lib/api/products'
import type { ProductShareStats, ProductViewStats } from '../../lib/api/analytics'
import { formatPriceRangeLabel, getProductPriceRange, getProductSalePrice, hasProductDiscount } from '../../lib/productPricing'
import { canSwapProductWithNeighbor, sortProducts } from '../../lib/sortProducts'
import { adminProductThumbAlt } from '../../lib/imageAlt'
import type { Product, ProductCategory } from '../../lib/types'
import { useAdminSession } from '../../hooks/useAdminSession'
import { GlassPanel } from '../ui/GlassPanel'
import { HotProductBadge } from '../products/HotProductBadge'

type AdminCategoryFilter =
  | 'all'
  | typeof CAMPAIGN_SECTION_ID
  | typeof NEW_ARRIVALS_SECTION_ID
  | ProductCategory

const ADMIN_CATEGORY_FILTERS: { id: AdminCategoryFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: CAMPAIGN_SECTION_ID, label: CAMPAIGN_SECTION_ID },
  { id: NEW_ARRIVALS_SECTION_ID, label: NEW_ARRIVALS_SECTION_ID },
  ...PRODUCT_CATEGORIES.map((cat) => ({ id: cat.id, label: cat.label })),
]

interface ProductListAdminProps {
  products: Product[]
  viewStatsByProductId?: Map<string, ProductViewStats>
  shareStatsByProductId?: Map<string, ProductShareStats>
  viewStatsError?: string | null
  shareStatsError?: string | null
  onUpdated: () => void
  onEditProduct: (product: Product) => void
}

/** 後台：現有商品列表、編輯與一鍵設為已售出 */
export function ProductListAdmin({
  products,
  viewStatsByProductId,
  shareStatsByProductId,
  viewStatsError,
  shareStatsError,
  onUpdated,
  onEditProduct,
}: ProductListAdminProps) {
  const { isSuperAdmin } = useAdminSession()
  const [hotUpdatingId, setHotUpdatingId] = useState<string | null>(null)
  const [movingId, setMovingId] = useState<string | null>(null)
  const [activeFilter, setActiveFilter] = useState<AdminCategoryFilter>('all')

  const productsByCategory = useMemo(() => {
    const grouped: Record<ProductCategory, Product[]> = {
      手串: [],
      配飾: [],
      擺件: [],
      礦石: [],
    }

    for (const product of products) {
      grouped[product.category].push(product)
    }

    for (const cat of PRODUCT_CATEGORIES) {
      grouped[cat.id] = sortProducts(grouped[cat.id])
    }

    return grouped
  }, [products])

  const campaignProducts = useMemo(
    () => sortProducts(products.filter((product) => product.in_campaign)),
    [products]
  )

  const newArrivalProducts = useMemo(
    () => sortProducts(products.filter((product) => product.in_new_arrivals)),
    [products]
  )

  const visibleProducts = useMemo(() => {
    if (activeFilter === 'all') {
      return sortProducts(products)
    }
    if (activeFilter === CAMPAIGN_SECTION_ID) {
      return campaignProducts
    }
    if (activeFilter === NEW_ARRIVALS_SECTION_ID) {
      return newArrivalProducts
    }
    return productsByCategory[activeFilter]
  }, [
    activeFilter,
    products,
    productsByCategory,
    campaignProducts,
    newArrivalProducts,
  ])

  const handleMarkSold = async (id: string) => {
    if (!confirm('確定將此商品標記為已售出？')) return
    try {
      await markProductSold(id)
      onUpdated()
    } catch (e) {
      alert(e instanceof Error ? e.message : '更新失敗')
    }
  }

  const handleToggleHot = async (product: Product) => {
    setHotUpdatingId(product.id)
    try {
      await setProductHot(product.id, !product.is_hot)
      onUpdated()
    } catch (e) {
      alert(e instanceof Error ? e.message : '更新失敗')
    } finally {
      setHotUpdatingId(null)
    }
  }

  const handleMove = async (
    productId: string,
    direction: 'up' | 'down',
    categoryProducts: Product[]
  ) => {
    setMovingId(productId)
    try {
      await swapProductOrder(productId, direction, categoryProducts)
      onUpdated()
    } catch (e) {
      alert(e instanceof Error ? e.message : '排序失敗')
    } finally {
      setMovingId(null)
    }
  }

  const renderProductRow = (p: Product, categoryProducts: Product[]) => {
    const categoryIndex = categoryProducts.findIndex((item) => item.id === p.id)

    return (
    <li key={p.id} className="flex gap-4 py-4">
      <img
        src={p.image_url}
        alt={adminProductThumbAlt(p.name)}
        className="h-16 w-16 shrink-0 rounded object-cover"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start gap-2">
          <p className="font-medium leading-snug break-words text-white">
            {p.name}
          </p>
          {p.is_hot && <HotProductBadge variant="inline" />}
          {p.in_campaign && (
            <span className="rounded-full border border-amber-glow/40 bg-amber-glow/10 px-2 py-0.5 text-[10px] tracking-wide text-amber-glow">
              活動
            </span>
          )}
          {p.in_new_arrivals && (
            <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-[10px] tracking-wide text-emerald-300">
              新上架
            </span>
          )}
          {(p.requires_courier ||
            p.variants.some((variant) => variant.requires_courier)) && (
            <span className="rounded-full border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 text-[10px] tracking-wide text-sky-300">
              宅配
            </span>
          )}
        </div>
        <p className="text-sm text-amber-glow">
          {(() => {
            const range = getProductPriceRange(p)
            const saleLabel = formatPriceRangeLabel(range.min, range.max)
            if (!hasProductDiscount(p)) {
              return <>{saleLabel}</>
            }
            return (
              <>
                特價 {saleLabel}
                <span className="ml-2 text-xs text-white/40 line-through">
                  原價 {formatPriceRangeLabel(range.minOriginal, range.maxOriginal)}
                </span>
              </>
            )
          })()}
          {p.variants.length > 0 && (
            <span className="ml-2 text-xs text-white/40">
              · {p.variants.length} 規格
            </span>
          )}
        </p>
        <p className="text-xs text-white/40">
          品類內排序 {categoryIndex + 1} · {getProductCategoryLabel(p)} ·{' '}
          {isProductSoldOut(p)
            ? '已售罄'
            : `上架中 · 庫存 ${p.stock} 件`}{' '}
          · {p.is_studio_available ? '實體工作室同步販售中' : '僅線上販售'}{' '}
          · {p.is_private_custom ? '! 已預定' : '一般販售'}{' '}
          · {new Date(p.created_at).toLocaleDateString('zh-TW')}
        </p>
        <p className="text-xs text-white/40">
          分潤歸屬 {getStudioLocationLabel(p.studio_location)}
        </p>
        {isSuperAdmin && (
          <p className="text-xs text-white/40">
            成本 {p.cost > 0 ? `NT$ ${p.cost.toLocaleString()}` : '未填'} · 單件淨利潤{' '}
            <span
              className={
                getProductSalePrice(p) - p.cost >= 0
                  ? 'text-emerald-300/80'
                  : 'text-red-300/80'
              }
            >
              NT$ {(getProductSalePrice(p) - p.cost).toLocaleString()}
            </span>
          </p>
        )}
        {(!viewStatsError || !shareStatsError) && (
          <p className="mt-1 text-xs text-white/35">
            {!viewStatsError && (
              <>
                今日瀏覽{' '}
                <span className="text-amber-glow/80">
                  {(viewStatsByProductId?.get(p.id)?.todayCount ?? 0).toLocaleString('zh-TW')}
                </span>
                {' · '}
                總瀏覽{' '}
                <span className="text-white/55">
                  {(viewStatsByProductId?.get(p.id)?.totalCount ?? 0).toLocaleString('zh-TW')}
                </span>
              </>
            )}
            {!viewStatsError && !shareStatsError && ' · '}
            {!shareStatsError && (
              <>
                今日分享{' '}
                <span className="text-sky-300/80">
                  {(shareStatsByProductId?.get(p.id)?.todayCount ?? 0).toLocaleString('zh-TW')}
                </span>
                {' · '}
                總分享{' '}
                <span className="text-white/55">
                  {(shareStatsByProductId?.get(p.id)?.totalCount ?? 0).toLocaleString('zh-TW')}
                </span>
              </>
            )}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={
              movingId === p.id ||
              !canSwapProductWithNeighbor(categoryProducts, categoryIndex, 'up')
            }
            onClick={() => void handleMove(p.id, 'up', categoryProducts)}
            className="rounded border border-white/15 px-3 py-1.5 text-xs text-white/60 disabled:opacity-30"
          >
            {movingId === p.id ? '…' : '上移'}
          </button>
          <button
            type="button"
            disabled={
              movingId === p.id ||
              !canSwapProductWithNeighbor(categoryProducts, categoryIndex, 'down')
            }
            onClick={() => void handleMove(p.id, 'down', categoryProducts)}
            className="rounded border border-white/15 px-3 py-1.5 text-xs text-white/60 disabled:opacity-30"
          >
            {movingId === p.id ? '…' : '下移'}
          </button>
          <button
            type="button"
            disabled={hotUpdatingId === p.id}
            onClick={() => void handleToggleHot(p)}
            className={`rounded border px-4 py-2 text-xs transition disabled:opacity-50 ${
              p.is_hot
                ? 'border-orange-400/50 bg-orange-400/10 text-orange-200 hover:bg-orange-400/20'
                : 'border-white/20 text-white/70 hover:border-orange-400/40 hover:text-orange-200'
            }`}
          >
            {hotUpdatingId === p.id
              ? '處理中…'
              : p.is_hot
                ? '取消熱門'
                : '設為熱門'}
          </button>
          <button
            type="button"
            onClick={() => onEditProduct(p)}
            className="rounded border border-amber-glow/40 px-4 py-2 text-xs text-amber-glow transition hover:bg-amber-glow/10"
          >
            編輯
          </button>
          {!isProductSoldOut(p) && (
            <button
              type="button"
              onClick={() => handleMarkSold(p.id)}
              className="rounded border border-white/20 px-4 py-2 text-xs text-white/70 transition hover:border-amber-glow/50 hover:text-amber-glow"
            >
              一鍵設為已售出
            </button>
          )}
        </div>
      </div>
    </li>
    )
  }

  return (
    <GlassPanel className="p-6">
      <h3 className="font-display text-xl text-amber-glow">現有商品</h3>
      <p className="mt-1 text-xs text-white/40">
        切換品類／活動／新上架檢視 · 各品類內熱門置頂 · 熱門／一般商品皆可上移／下移
      </p>
      {viewStatsError && (
        <p className="mt-2 text-xs text-amber-glow/80">
          商品瀏覽統計無法載入，請執行 migration-add-product-views.sql
        </p>
      )}
      {shareStatsError && (
        <p className="mt-2 text-xs text-amber-glow/80">
          商品分享統計無法載入，請執行 migration-add-product-shares.sql
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {ADMIN_CATEGORY_FILTERS.map((filter) => {
          const count =
            filter.id === 'all'
              ? products.length
              : filter.id === CAMPAIGN_SECTION_ID
                ? campaignProducts.length
                : filter.id === NEW_ARRIVALS_SECTION_ID
                  ? newArrivalProducts.length
                  : productsByCategory[filter.id].length

          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => setActiveFilter(filter.id)}
              className={`rounded-full border px-4 py-1.5 text-xs tracking-wide transition ${
                activeFilter === filter.id
                  ? 'border-amber-glow/60 bg-amber-glow/10 text-amber-glow'
                  : 'border-white/10 text-white/50 hover:border-white/30 hover:text-white/80'
              }`}
            >
              {filter.label}
              <span className="ml-1 text-white/35">({count})</span>
            </button>
          )
        })}
      </div>

      {visibleProducts.length === 0 ? (
        <p className="mt-6 text-center text-sm text-white/40">
          {activeFilter === CAMPAIGN_SECTION_ID
            ? '目前沒有標記為活動的商品'
            : activeFilter === NEW_ARRIVALS_SECTION_ID
              ? '目前沒有標記為新上架的商品'
              : '此品類尚無商品'}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-white/5">
          {visibleProducts.map((p) =>
            renderProductRow(p, productsByCategory[p.category])
          )}
        </ul>
      )}
    </GlassPanel>
  )
}
