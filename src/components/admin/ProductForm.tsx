import { useEffect, useRef, useState, type FormEvent, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { createProduct } from '../../lib/api/products'
import {
  BRACELET_STYLES,
  DEFAULT_BRACELET_STYLE,
} from '../../constants/braceletStyles'
import { defaultSubcategoryForCategory } from '../../constants/productSubcategories'
import { PRODUCT_CATEGORIES } from '../../constants/categories'
import { CRYSTAL_COLOR_FILTERS } from '../../constants/crystalColors'
import { ALL_PRODUCT_TAGS } from '../../constants/tags'
import type { BraceletStyle, ProductCategory, ProductFormData } from '../../lib/types'
import { AdminFiveElementsPicker } from './AdminFiveElementsPicker'
import { AdminProductSubcategoryPicker } from './AdminProductSubcategoryPicker'
import { AdminProductGalleryEditor } from './AdminProductGalleryEditor'
import { AdminProductPricingFields } from './AdminProductPricingFields'
import { AdminProductStudioPicker } from './AdminProductStudioPicker'
import { AdminProductVariantsEditor } from './AdminProductVariantsEditor'
import { WatermarkedImageDownloadButton } from './WatermarkedImageDownloadButton'
import { downloadWatermarkedImage } from '../../lib/downloadWatermarkedImage'
import { moveListItem } from '../../lib/reorderList'
import { useAdminSession } from '../../hooks/useAdminSession'
import { GlassPanel } from '../ui/GlassPanel'
import { IntegerField } from '../ui/IntegerField'
import { parseIntegerInput } from '../../lib/parseIntegerInput'
import { productPhotoAlt } from '../../lib/imageAlt'

interface ProductFormProps {
  open: boolean
  onClose: () => void
  onCreated: () => void
}

const initialForm: ProductFormData = {
  name: '',
  category: '手串',
  bracelet_style: DEFAULT_BRACELET_STYLE,
  subcategory: null,
  price: 0,
  discount_zhe: null,
  cost: 0,
  studio_location: null,
  stock: 1,
  variants: [],
  is_hot: false,
  in_campaign: false,
  in_new_arrivals: false,
  requires_courier: false,
  is_quick_add: false,
  is_studio_available: false,
  is_private_custom: false,
  generates_soul_card: true,
  tags: [],
  five_elements: [],
  description: '',
  coverFile: null,
  galleryFiles: [],
}

/** 後台：上架新商品表單（彈窗 · 封面 + 多張詳情圖） */
export function ProductForm({ open, onClose, onCreated }: ProductFormProps) {
  const { isSuperAdmin } = useAdminSession()
  const [form, setForm] = useState<ProductFormData>(initialForm)
  const [coverPreview, setCoverPreview] = useState<string | null>(null)
  const [galleryPreviews, setGalleryPreviews] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const stockDraftRef = useRef(String(initialForm.stock))

  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview)
      galleryPreviews.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [coverPreview, galleryPreviews])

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
    const previews = files.map((f) => URL.createObjectURL(f))
    setForm((prev) => ({
      ...prev,
      galleryFiles: [...prev.galleryFiles, ...files],
    }))
    setGalleryPreviews((prev) => [...prev, ...previews])
  }

  const removeGalleryImage = (index: number) => {
    URL.revokeObjectURL(galleryPreviews[index])
    setForm((prev) => ({
      ...prev,
      galleryFiles: prev.galleryFiles.filter((_, i) => i !== index),
    }))
    setGalleryPreviews((prev) => prev.filter((_, i) => i !== index))
  }

  const moveGalleryImage = (index: number, direction: 'up' | 'down') => {
    setForm((prev) => ({
      ...prev,
      galleryFiles: moveListItem(prev.galleryFiles, index, direction),
    }))
    setGalleryPreviews((prev) => moveListItem(prev, index, direction))
  }

  const downloadGalleryImage = async (index: number) => {
    const file = form.galleryFiles[index]
    if (!file) return
    await downloadWatermarkedImage(
      file,
      `${form.name || 'product'}-gallery-${index + 1}`
    )
  }

  const replaceGalleryImage = (index: number, file: File) => {
    URL.revokeObjectURL(galleryPreviews[index])
    setForm((prev) => {
      const files = [...prev.galleryFiles]
      files[index] = file
      return { ...prev, galleryFiles: files }
    })
    setGalleryPreviews((prev) => {
      const urls = [...prev]
      urls[index] = URL.createObjectURL(file)
      return urls
    })
  }

  const resetForm = () => {
    if (coverPreview) URL.revokeObjectURL(coverPreview)
    galleryPreviews.forEach((url) => URL.revokeObjectURL(url))
    setForm(initialForm)
    stockDraftRef.current = String(initialForm.stock)
    setCoverPreview(null)
    setGalleryPreviews([])
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const namedVariants = form.variants.filter((v) => v.name.trim())
    const hasVariants = namedVariants.length > 0

    if (!form.name) {
      setMessage('請填寫名稱')
      return
    }
    if (!hasVariants && form.price <= 0) {
      setMessage('請填寫名稱與價格')
      return
    }
    if (hasVariants) {
      if (namedVariants.some((v) => v.price <= 0)) {
        setMessage('每個規格都需要大於 0 的原價')
        return
      }
      if (namedVariants.some((v) => v.stock < 0)) {
        setMessage('規格庫存不可為負')
        return
      }
    }
    if (form.tags.length === 0) {
      setMessage('請至少勾選一個標籤')
      return
    }
    const stock = hasVariants
      ? namedVariants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
      : parseIntegerInput(stockDraftRef.current, 1)
    if (!hasVariants && stock < 1) {
      setMessage('庫存至少 1 件')
      return
    }
    if (!form.coverFile) {
      setMessage('請上傳封面照片')
      return
    }

    setSubmitting(true)
    setMessage('')
    try {
      await createProduct(
        {
          ...form,
          stock,
          variants: namedVariants,
          price: hasVariants
            ? Math.min(...namedVariants.map((v) => v.price))
            : form.price,
        },
        { updateCost: isSuperAdmin }
      )
      resetForm()
      onCreated()
      onClose()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '上架失敗')
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex animate-fadeIn sm:items-center sm:justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-create-title"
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
            <h3 id="product-create-title" className="font-display text-xl text-amber-glow">
              新增商品
            </h3>
            <p className="mt-1 text-xs text-white/35">上架後前台會立即同步</p>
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
          className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-6 sm:py-6"
        >
          <div className="space-y-4">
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
            已使用規格：上方原價改為區間參考；實際售價與庫存以規格為準。折扣仍套用至各規格。
          </p>
        ) : (
          <IntegerField
            min={1}
            placeholder="庫存件數"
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
            onChange={(e) => setForm({ ...form, is_hot: e.target.checked })}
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
          name="create"
          value={form.studio_location}
          onChange={(studio_location) => setForm({ ...form, studio_location })}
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
                    subcategory: defaultSubcategoryForCategory(category),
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
            <p className="text-xs text-white/50">封面照片（列表與卡片顯示）</p>
            {form.coverFile && (
              <WatermarkedImageDownloadButton
                label="下載封面浮水印圖"
                onDownload={() =>
                  downloadWatermarkedImage(form.coverFile!, `${form.name || 'cover'}-cover`)
                }
              />
            )}
          </div>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-amber-glow/30 py-8 transition hover:border-amber-glow/50">
            {coverPreview ? (
              <img
                src={coverPreview}
                alt={productPhotoAlt(form.name || '新商品封面')}
                className="max-h-48 rounded object-cover"
              />
            ) : (
              <span className="text-sm text-white/40">點擊上傳封面</span>
            )}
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
            詳情相簿（可選，點進商品後可切換瀏覽；可用箭頭調整順序）
          </p>
          <AdminProductGalleryEditor
            productName={form.name || '新商品'}
            items={galleryPreviews.map((url) => ({
              key: url,
              previewSrc: url,
              isNew: true,
            }))}
            onMove={moveGalleryImage}
            onRemove={removeGalleryImage}
            onReplace={replaceGalleryImage}
            onDownload={downloadGalleryImage}
            onAppendFiles={appendGalleryFiles}
            appendLabel="點擊追加相簿照片"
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

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-amber-glow/90 py-3 text-sm tracking-widest text-void disabled:opacity-50"
          >
            {submitting ? '上架中…' : '確認上架'}
          </button>
          </div>
        </form>
      </GlassPanel>
    </div>,
    document.body
  )
}
