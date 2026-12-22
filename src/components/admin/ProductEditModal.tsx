import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { updateProduct, deleteProduct } from '../../lib/api/products'
import {
  BRACELET_STYLES,
  DEFAULT_BRACELET_STYLE,
} from '../../constants/braceletStyles'
import { defaultSubcategoryForCategory } from '../../constants/productSubcategories'
import { PRODUCT_CATEGORIES } from '../../constants/categories'
import { CRYSTAL_COLOR_FILTERS } from '../../constants/crystalColors'
import { ALL_PRODUCT_TAGS } from '../../constants/tags'
import type {
  BraceletStyle,
  Product,
  ProductCategory,
  ProductEditData,
} from '../../lib/types'
import { AdminFiveElementsPicker } from './AdminFiveElementsPicker'
import { AdminProductSubcategoryPicker } from './AdminProductSubcategoryPicker'
import { AdminProductGalleryEditor } from './AdminProductGalleryEditor'
import { AdminProductPricingFields } from './AdminProductPricingFields'
import { AdminProductStudioPicker } from './AdminProductStudioPicker'
import { AdminProductVariantsEditor } from './AdminProductVariantsEditor'
import { WatermarkedImageDownloadButton } from './WatermarkedImageDownloadButton'
import { downloadWatermarkedImage } from '../../lib/downloadWatermarkedImage'
import { moveListItem } from '../../lib/reorderList'
import type { ProductGalleryEditItem } from '../../lib/types'
import { useAdminSession } from '../../hooks/useAdminSession'
import { GlassPanel } from '../ui/GlassPanel'
import { IntegerField } from '../ui/IntegerField'
import { parseIntegerInput } from '../../lib/parseIntegerInput'
import { productPhotoAlt } from '../../lib/imageAlt'

interface ProductEditModalProps {
  product: Product
  onClose: () => void
  onSaved: () => void
}

function toEditForm(product: Product): ProductEditData {
  return {
    name: product.name,
    category: product.category,
    bracelet_style: product.bracelet_style,
    subcategory: product.subcategory,
    price: product.price,
    discount_zhe: product.discount_zhe,
    cost: product.cost,
    studio_location: product.studio_location,
    tags: [...product.tags],
    five_elements: [...product.five_elements],
    description: product.description,
    stock: product.stock,
    variants: (product.variants ?? []).map((v) => ({
      id: v.id,
      name: v.name,
      price: v.price,
      stock: v.stock,
      sort_order: v.sort_order,
      requires_courier: v.requires_courier,
    })),
    is_hot: product.is_hot,
    in_campaign: product.in_campaign,
    in_new_arrivals: product.in_new_arrivals,
    requires_courier: product.requires_courier,
    is_quick_add: product.is_quick_add,
    is_studio_available: product.is_studio_available,
    is_private_custom: product.is_private_custom,
    generates_soul_card: product.generates_soul_card,
    coverFile: null,
    galleryItems: product.gallery_urls.map((url) => ({
      kind: 'existing' as const,
      url,
    })),
  }
}

function revokeNewGalleryPreviews(items: ProductGalleryEditItem[]) {
  for (const item of items) {
    if (item.kind === 'new') URL.revokeObjectURL(item.previewUrl)
  }
}

/** 後台：編輯已上架商品 */
export function ProductEditModal({
  product,
  onClose,
  onSaved,
}: ProductEditModalProps) {
  const { isSuperAdmin } = useAdminSession()
  const [form, setForm] = useState<ProductEditData>(() => toEditForm(product))
  const [coverPreview, setCoverPreview] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [message, setMessage] = useState('')
  const stockDraftRef = useRef(String(product.stock))
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  useEffect(() => {
    setForm((prev) => {
      revokeNewGalleryPreviews(prev.galleryItems)
      return toEditForm(product)
    })
    setCoverPreview(null)
    setMessage('')
    stockDraftRef.current = String(product.stock)
    scrollRef.current?.scrollTo({ top: 0 })
  }, [product])

  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview)
    }
  }, [coverPreview])

  const toggleTag = (tag: string) => {
    setForm((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag)
        ? prev.tags.filter((t) => t !== tag)
        : [...prev.tags, tag],
    }))
  }

  const handleCoverChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null
    setForm((prev) => ({ ...prev, coverFile: file }))
    if (coverPreview) URL.revokeObjectURL(coverPreview)
    setCoverPreview(file ? URL.createObjectURL(file) : null)
  }

  const appendGalleryFiles = (files: File[]) => {
    const newItems: ProductGalleryEditItem[] = files.map((file) => ({
      kind: 'new',
      file,
      previewUrl: URL.createObjectURL(file),
    }))
    setForm((prev) => ({
      ...prev,
      galleryItems: [...prev.galleryItems, ...newItems],
    }))
  }

  const removeGalleryItem = (index: number) => {
    setForm((prev) => {
      const removed = prev.galleryItems[index]
      if (removed?.kind === 'new') URL.revokeObjectURL(removed.previewUrl)
      return {
        ...prev,
        galleryItems: prev.galleryItems.filter((_, i) => i !== index),
      }
    })
  }

  const moveGalleryItem = (index: number, direction: 'up' | 'down') => {
    setForm((prev) => ({
      ...prev,
      galleryItems: moveListItem(prev.galleryItems, index, direction),
    }))
  }

  const downloadGalleryItem = async (index: number) => {
    const item = form.galleryItems[index]
    if (!item) return
    const source = item.kind === 'new' ? item.file : item.url
    await downloadWatermarkedImage(
      source,
      `${form.name || product.name}-gallery-${index + 1}`
    )
  }

  const downloadCoverImage = async () => {
    const source = form.coverFile ?? product.image_url
    await downloadWatermarkedImage(
      source,
      `${form.name || product.name}-cover`
    )
  }

  const replaceGalleryItem = (index: number, file: File) => {
    setForm((prev) => {
      const next = [...prev.galleryItems]
      const old = next[index]
      if (old?.kind === 'new') URL.revokeObjectURL(old.previewUrl)
      next[index] = {
        kind: 'new',
        file,
        previewUrl: URL.createObjectURL(file),
      }
      return { ...prev, galleryItems: next }
    })
  }

  const galleryEditorItems = form.galleryItems.map((item) => ({
    key:
      item.kind === 'existing'
        ? `existing-${item.url}`
        : `new-${item.previewUrl}`,
    previewSrc: item.kind === 'existing' ? item.url : item.previewUrl,
    isNew: item.kind === 'new',
  }))

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const namedVariants = form.variants.filter((v) => v.name.trim())
    const hasVariants = namedVariants.length > 0

    if (!form.name.trim()) {
      setMessage('請填寫名稱')
      return
    }
    if (!hasVariants && form.price <= 0) {
      setMessage('請填寫名稱與價格')
      return
    }
    if (hasVariants && namedVariants.some((v) => v.price <= 0)) {
      setMessage('每個規格都需要大於 0 的原價')
      return
    }
    if (form.tags.length === 0) {
      setMessage('請至少勾選一個標籤')
      return
    }
    const stock = hasVariants
      ? namedVariants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
      : parseIntegerInput(stockDraftRef.current, 0)
    if (stock < 0) {
      setMessage('庫存不可為負數')
      return
    }

    setSubmitting(true)
    setMessage('')
    try {
      await updateProduct(
        product.id,
        {
          ...form,
          stock,
          variants: namedVariants,
          price: hasVariants
            ? Math.min(...namedVariants.map((v) => v.price))
            : form.price,
        },
        product.image_url,
        { updateCost: isSuperAdmin }
      )
      onSaved()
      onClose()
      return
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '更新失敗')
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (
      !confirm(
        `確定要刪除「${product.name}」？\n\n商品將移入「已刪除物品」，前台不再顯示。\n若尚有未出貨訂單則無法刪除；已出貨訂單紀錄會保留，之後可重新上架。`
      )
    ) {
      return
    }

    setDeleting(true)
    setMessage('')
    try {
      await deleteProduct(product.id)
      onSaved()
      onClose()
      return
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '刪除失敗')
      setDeleting(false)
    }
  }

  const busy = submitting || deleting

  const coverDisplay = coverPreview ?? product.image_url

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex animate-fadeIn sm:items-center sm:justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-edit-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-void/80 backdrop-blur-sm"
        onClick={onClose}
        aria-label="關閉"
      />

      <GlassPanel className="relative z-10 flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden rounded-none sm:h-auto sm:max-h-[90vh] sm:rounded-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-6">
          <div className="min-w-0 pr-2">
            <h3 id="product-edit-title" className="font-display text-xl text-amber-glow">
              編輯商品
            </h3>
            <p className="mt-1 truncate text-xs text-white/40">{product.name}</p>
            <p className="mt-0.5 text-xs text-white/35">修改後前台會立即同步</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full border border-white/10 p-2 text-white/60 transition hover:text-white"
            aria-label="關閉視窗"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div
            ref={scrollRef}
            className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6"
          >
          <input
            placeholder="水晶名稱"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="input-field"
          />
          <AdminProductPricingFields
            price={form.price}
            discountZhe={form.discount_zhe}
            cost={form.cost}
            showCost={isSuperAdmin}
            onPriceChange={(price) => setForm({ ...form, price })}
            onDiscountChange={(discount_zhe) =>
              setForm({ ...form, discount_zhe })
            }
            onCostChange={(cost) => setForm({ ...form, cost })}
          />
          {form.variants.some((v) => v.name.trim()) ? (
            <p className="text-xs text-white/45">
              已使用規格：上方原價為區間參考；實際售價與庫存以規格為準。折扣仍套用至各規格。
            </p>
          ) : (
            <IntegerField
              min={0}
              placeholder="庫存件數（0 = 售罄）"
              value={form.stock}
              onDraftChange={(text) => {
                stockDraftRef.current = text
              }}
              onChange={(stock) => setForm({ ...form, stock })}
            />
          )}
          <AdminProductVariantsEditor
            variants={form.variants}
            onChange={(variants) => setForm({ ...form, variants })}
          />

          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70">
            <input
              type="checkbox"
              checked={form.is_hot}
              onChange={(e) =>
                setForm({ ...form, is_hot: e.target.checked })
              }
              className="rounded border-white/20 bg-void"
            />
            標記為熱門商品（前台右上角顯示「熱門」）
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70">
            <input
              type="checkbox"
              checked={form.in_campaign}
              onChange={(e) =>
                setForm({ ...form, in_campaign: e.target.checked })
              }
              className="rounded border-white/20 bg-void"
            />
            顯示於活動（前台「活動」專區）
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70">
            <input
              type="checkbox"
              checked={form.in_new_arrivals}
              onChange={(e) =>
                setForm({ ...form, in_new_arrivals: e.target.checked })
              }
              className="rounded border-white/20 bg-void"
            />
            顯示於新上架（前台「新上架」專區）
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70">
            <input
              type="checkbox"
              checked={form.requires_courier}
              onChange={(e) =>
                setForm({ ...form, requires_courier: e.target.checked })
              }
              className="rounded border-white/20 bg-void"
            />
            須走宅配（無規格時套用；有規格請在各規格列勾選）
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70">
            <input
              type="checkbox"
              checked={form.is_quick_add}
              onChange={(e) =>
                setForm({ ...form, is_quick_add: e.target.checked })
              }
              className="rounded border-white/20 bg-void"
            />
            推薦加購（顯示於購物車快捷推薦區）
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70">
            <input
              type="checkbox"
              checked={form.is_studio_available}
              onChange={(e) =>
                setForm({ ...form, is_studio_available: e.target.checked })
              }
              className="rounded border-white/20 bg-void"
            />
            同步於實體工作室販售中
          </label>

          <AdminProductStudioPicker
            name="edit"
            value={form.studio_location}
            onChange={(studio_location) =>
              setForm({ ...form, studio_location })
            }
          />

          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70">
            <input
              type="checkbox"
              checked={form.is_private_custom}
              onChange={(e) =>
                setForm({ ...form, is_private_custom: e.target.checked })
              }
              className="rounded border-white/20 bg-void"
            />
            ! 已預定，非預訂者勿下單
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/70">
            <input
              type="checkbox"
              checked={form.generates_soul_card}
              onChange={(e) =>
                setForm({ ...form, generates_soul_card: e.target.checked })
              }
              className="rounded border-white/20 bg-void"
            />
            出貨後發行水晶魔法身分證（魔導書）
          </label>

          <div>
            <p className="mb-2 text-xs text-white/50">品類</p>
            <div className="flex flex-wrap gap-2">
              {PRODUCT_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    const category = cat.id as ProductCategory
                    setForm({
                      ...form,
                      category,
                      bracelet_style:
                        category === '手串'
                          ? form.bracelet_style ?? DEFAULT_BRACELET_STYLE
                          : null,
                      subcategory:
                        category === '手串'
                          ? null
                          : form.subcategory ??
                            defaultSubcategoryForCategory(category),
                    })
                  }}
                  aria-pressed={form.category === cat.id}
                  className={`rounded-full border px-4 py-2 text-sm transition ${
                    form.category === cat.id
                      ? 'border-amber-glow bg-amber-glow/10 text-amber-glow'
                      : 'border-white/10 text-white/50'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {form.category === '手串' ? (
            <div>
              <p className="mb-2 text-xs text-white/50">手串分類</p>
              <div className="flex flex-wrap gap-2">
                {BRACELET_STYLES.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        bracelet_style: style.id as BraceletStyle,
                      })
                    }
                    aria-pressed={form.bracelet_style === style.id}
                    className={`rounded-full border px-4 py-2 text-sm transition ${
                      form.bracelet_style === style.id
                        ? 'border-amber-glow bg-amber-glow/10 text-amber-glow'
                        : 'border-white/10 text-white/50'
                    }`}
                  >
                    {style.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <AdminProductSubcategoryPicker
              category={form.category}
              value={form.subcategory}
              onChange={(subcategory) => setForm({ ...form, subcategory })}
            />
          )}

          <AdminFiveElementsPicker
            value={form.five_elements}
            onChange={(five_elements) => setForm({ ...form, five_elements })}
          />

          <div>
            <p className="mb-2 text-xs text-white/50">功效標籤</p>
            <div className="flex flex-wrap gap-2">
              {ALL_PRODUCT_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  aria-pressed={form.tags.includes(tag)}
                  className={`rounded-full border px-4 py-2 text-sm transition ${
                    form.tags.includes(tag)
                      ? 'border-amber-glow bg-amber-glow/10 text-amber-glow'
                      : 'border-white/10 text-white/50'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs text-white/50">水晶色</p>
            <div className="flex flex-wrap gap-2">
              {CRYSTAL_COLOR_FILTERS.map((color) => (
                <button
                  key={color.id}
                  type="button"
                  onClick={() => toggleTag(color.label)}
                  aria-pressed={form.tags.includes(color.label)}
                  className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition ${
                    form.tags.includes(color.label)
                      ? 'border-amber-glow bg-amber-glow/10 text-amber-glow'
                      : 'border-white/10 text-white/50'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color.hex }}
                  />
                  {color.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={10}
            placeholder="詳細描述"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="input-field min-h-[220px] resize-y"
          />

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-white/50">
                封面照片（不上傳則保留原圖）
                <span className="mt-1 block text-[11px] text-white/35">
                  手機下載會開啟分享選單，或長按圖片儲存
                </span>
              </p>
              <WatermarkedImageDownloadButton
                key={`${product.id}-cover-download`}
                label="下載封面浮水印圖"
                onDownload={downloadCoverImage}
              />
            </div>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-amber-glow/30 py-8 transition hover:border-amber-glow/50">
              <img
                src={coverDisplay}
                alt={productPhotoAlt(form.name || product.name)}
                className="max-h-48 rounded object-cover"
              />
              <span className="mt-2 text-xs text-white/40">點擊更換封面</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleCoverChange}
              />
            </label>
          </div>

          <div>
            <p className="mb-2 text-xs text-white/50">
              詳情相簿（封面之後的順序，可用箭頭調整）
            </p>
            <AdminProductGalleryEditor
              productName={form.name || product.name}
              items={galleryEditorItems}
              onMove={moveGalleryItem}
              onRemove={removeGalleryItem}
              onReplace={replaceGalleryItem}
              onDownload={downloadGalleryItem}
              onAppendFiles={appendGalleryFiles}
            />
          </div>

            {message && (
              <p
                className={`text-sm ${
                  message.includes('成功') ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {message}
              </p>
            )}

            {isSuperAdmin && (
              <div className="border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={busy}
                  className="w-full rounded-lg border border-red-400/40 py-3 text-sm text-red-400 transition hover:bg-red-500/10 disabled:opacity-50"
                >
                  {deleting ? '刪除中…' : '刪除此商品'}
                </button>
                <p className="mt-2 text-center text-[11px] text-white/35">
                  若已有訂單紀錄則無法刪除
                </p>
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-white/10 bg-black/40 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:px-6">
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="flex-1 rounded-lg border border-white/20 py-3 text-sm text-white/60 transition hover:text-white disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg bg-amber-glow/90 py-3 text-sm tracking-widest text-void disabled:opacity-50"
              >
                {submitting ? '儲存中…' : '儲存更新'}
              </button>
            </div>
          </div>
        </form>
      </GlassPanel>
    </div>,
    document.body
  )
}
