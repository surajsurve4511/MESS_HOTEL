import { useState, useMemo } from 'react'
import { X, Plus, Minus } from 'lucide-react'

// ════════════════════════════════════════════════════════════
// Shared types
// ════════════════════════════════════════════════════════════

interface Variant {
    id: string
    name: string
    price: number
    is_default?: boolean
}

interface ModOption {
    id: string
    name: string
    price_add: number
    is_default?: boolean
}

interface ModGroup {
    id: string
    name: string
    selection_type: 'single' | 'multiple'
    is_required: boolean
    min_select: number
    max_select: number
    options: ModOption[]
}

export interface DishForCustomize {
    id: string
    name: string
    price: number
    is_veg?: boolean
    variants?: Variant[]
    modifierGroups?: ModGroup[]
}

export interface CustomizedItem {
    dishId: string
    dishName: string
    variantId: string | null
    variantName: string | null
    quantity: number
    modifiers: { groupId: string; groupName: string; optionId: string; name: string; priceDelta: number }[]
    unitPrice: number
    totalPrice: number
    notes: string
}

interface Props {
    dish: DishForCustomize
    onAdd: (item: CustomizedItem) => void
    onClose: () => void
    mode?: 'desktop' | 'mobile'  // mobile = bottom sheet style
}

// ════════════════════════════════════════════════════════════
// DishCustomizationModal
// ════════════════════════════════════════════════════════════

const EMPTY_VARIANTS: Variant[] = []
const EMPTY_GROUPS: ModGroup[] = []

export default function DishCustomizationModal({ dish, onAdd, onClose, mode = 'desktop' }: Props) {
    const variants = dish.variants ?? EMPTY_VARIANTS
    const modGroups = dish.modifierGroups ?? EMPTY_GROUPS
    const hasVariants = variants.length > 0

    // State
    const [selectedVariant, setSelectedVariant] = useState<string | null>(
        hasVariants ? (variants.find(v => v.is_default)?.id || variants[0]?.id || null) : null
    )
    const [selectedMods, setSelectedMods] = useState<Record<string, string[]>>(() => {
        const init: Record<string, string[]> = {}
        modGroups.forEach(g => {
            const defaults = g.options.filter(o => o.is_default).map(o => o.id)
            init[g.id] = defaults
        })
        return init
    })
    const [qty, setQty] = useState(1)
    const [notes, setNotes] = useState('')

    // Price calc
    const basePrice = useMemo(() => {
        if (hasVariants && selectedVariant) {
            return variants.find(v => v.id === selectedVariant)?.price ?? dish.price
        }
        return dish.price
    }, [selectedVariant, hasVariants, variants, dish.price])

    const modifierTotal = useMemo(() => {
        let total = 0
        Object.entries(selectedMods).forEach(([gid, optIds]) => {
            const group = modGroups.find(g => g.id === gid)
            if (!group) return
            optIds.forEach(oid => {
                const opt = group.options.find(o => o.id === oid)
                if (opt) total += opt.price_add
            })
        })
        return total
    }, [selectedMods, modGroups])

    const unitPrice = basePrice + modifierTotal
    const totalPrice = unitPrice * qty

    // Modifier selection handlers
    const toggleMod = (groupId: string, optionId: string, selType: 'single' | 'multiple') => {
        setSelectedMods(prev => {
            const current = prev[groupId] || []
            if (selType === 'single') {
                return { ...prev, [groupId]: [optionId] }
            }
            // Multi
            if (current.includes(optionId)) {
                return { ...prev, [groupId]: current.filter(id => id !== optionId) }
            }
            return { ...prev, [groupId]: [...current, optionId] }
        })
    }

    // Validation
    const validationErrors = useMemo(() => {
        const errors: string[] = []
        modGroups.forEach(g => {
            const selected = (selectedMods[g.id] || []).length
            if (g.is_required && selected === 0) {
                errors.push(`"${g.name}" is required`)
            }
            if (g.selection_type === 'multiple' && g.min_select > 0 && selected < g.min_select) {
                errors.push(`Select at least ${g.min_select} from "${g.name}"`)
            }
            if (g.selection_type === 'multiple' && g.max_select > 0 && selected > g.max_select) {
                errors.push(`Select at most ${g.max_select} from "${g.name}"`)
            }
        })
        return errors
    }, [selectedMods, modGroups])

    const canAdd = validationErrors.length === 0

    const handleAdd = () => {
        if (!canAdd) return
        const variantObj = hasVariants ? variants.find(v => v.id === selectedVariant) : null
        const mods: CustomizedItem['modifiers'] = []
        Object.entries(selectedMods).forEach(([gid, optIds]) => {
            const group = modGroups.find(g => g.id === gid)
            if (!group) return
            optIds.forEach(oid => {
                const opt = group.options.find(o => o.id === oid)
                if (opt) mods.push({ groupId: gid, groupName: group.name, optionId: oid, name: opt.name, priceDelta: opt.price_add })
            })
        })

        onAdd({
            dishId: dish.id,
            dishName: dish.name,
            variantId: variantObj?.id || null,
            variantName: variantObj?.name || null,
            quantity: qty,
            modifiers: mods,
            unitPrice,
            totalPrice,
            notes,
        })
    }

    const isMobile = mode === 'mobile'

    return (
        <div className={isMobile ? 'dcm-overlay-mobile' : 'dcm-overlay'} onClick={onClose}>
            <div className={isMobile ? 'dcm-sheet' : 'dcm-modal'} onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="dcm-header">
                    <div>
                        <h3 className="dcm-title">{dish.name}</h3>
                        {!hasVariants && <div className="dcm-base-price">₹{dish.price}</div>}
                    </div>
                    <button className="dcm-close" onClick={onClose}><X size={18} /></button>
                </div>

                <div className="dcm-body">
                    {/* Variants */}
                    {hasVariants && (
                        <div className="dcm-section">
                            <div className="dcm-section-title">Choose Variant <span className="dcm-required">*required</span></div>
                            <div className="dcm-options">
                                {variants.map(v => (
                                    <label key={v.id} className={`dcm-option ${selectedVariant === v.id ? 'selected' : ''}`}>
                                        <input type="radio" name="variant" checked={selectedVariant === v.id}
                                            onChange={() => setSelectedVariant(v.id)} />
                                        <span className="dcm-radio" />
                                        <span className="dcm-opt-name">{v.name}</span>
                                        <span className="dcm-opt-price">₹{v.price}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Modifier Groups */}
                    {modGroups.map(g => {
                        const sel = selectedMods[g.id] || []
                        return (
                            <div key={g.id} className="dcm-section">
                                <div className="dcm-section-title">
                                    {g.name}
                                    {g.is_required && <span className="dcm-required">*required</span>}
                                    {!g.is_required && <span className="dcm-optional">optional</span>}
                                    {g.selection_type === 'multiple' && g.max_select > 0 &&
                                        <span className="dcm-limit">max {g.max_select}</span>}
                                </div>
                                <div className="dcm-options">
                                    {g.options.map(o => {
                                        const isSelected = sel.includes(o.id)
                                        const isRadio = g.selection_type === 'single'
                                        return (
                                            <label key={o.id} className={`dcm-option ${isSelected ? 'selected' : ''}`}>
                                                <input type={isRadio ? 'radio' : 'checkbox'}
                                                    name={`mod-${g.id}`} checked={isSelected}
                                                    onChange={() => toggleMod(g.id, o.id, g.selection_type)} />
                                                <span className={isRadio ? 'dcm-radio' : 'dcm-check'} />
                                                <span className="dcm-opt-name">{o.name}</span>
                                                {o.price_add > 0 && <span className="dcm-opt-price">+₹{o.price_add}</span>}
                                                {o.price_add === 0 && <span className="dcm-opt-price dcm-free">Free</span>}
                                            </label>
                                        )
                                    })}
                                </div>
                            </div>
                        )
                    })}

                    {/* Notes */}
                    <div className="dcm-section">
                        <div className="dcm-section-title">Special Instructions</div>
                        <textarea className="dcm-notes" placeholder="e.g., Less spicy, no onions..."
                            value={notes} onChange={e => setNotes(e.target.value)} rows={2} />
                    </div>
                </div>

                {/* Footer */}
                <div className="dcm-footer">
                    <div className="dcm-qty-row">
                        <button className="dcm-qty-btn" onClick={() => setQty(q => Math.max(1, q - 1))}><Minus size={16} /></button>
                        <span className="dcm-qty-val">{qty}</span>
                        <button className="dcm-qty-btn" onClick={() => setQty(q => Math.min(20, q + 1))}><Plus size={16} /></button>
                    </div>
                    <button className="dcm-add-btn" disabled={!canAdd} onClick={handleAdd}>
                        <span>Add to Order</span>
                        <span>₹{totalPrice}</span>
                    </button>
                </div>

                {validationErrors.length > 0 && (
                    <div className="dcm-errors">
                        {validationErrors.map((e, i) => <div key={i}>{e}</div>)}
                    </div>
                )}
            </div>

            <style>{`
                /* ── Overlay ── */
                .dcm-overlay { position: fixed; inset: 0; z-index: 100; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.5); backdrop-filter: blur(2px); }
                .dcm-overlay-mobile { position: fixed; inset: 0; z-index: 100; display: flex; flex-direction: column; justify-content: flex-end; background: rgba(0,0,0,0.5); }

                /* ── Modal / Sheet ── */
                .dcm-modal { background: #fff; border-radius: 16px; width: 440px; max-width: 95vw; max-height: 85vh; display: flex; flex-direction: column; animation: dcmSlideUp 0.2s ease; }
                .dcm-sheet { background: #fff; border-radius: 20px 20px 0 0; width: 100%; max-height: 90vh; display: flex; flex-direction: column; animation: dcmSlideUp 0.25s ease; }

                .dcm-header { display: flex; justify-content: space-between; align-items: flex-start; padding: 20px 20px 12px; border-bottom: 1px solid #eee; }
                .dcm-title { font-size: 1.125rem; font-weight: 800; margin: 0 0 2px; }
                .dcm-base-price { font-size: 0.875rem; font-weight: 700; color: #E65100; }
                .dcm-close { background: #f5f5f5; border: none; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; color: #666; }

                .dcm-body { flex: 1; overflow-y: auto; padding: 8px 20px 20px; }

                .dcm-section { margin-bottom: 20px; }
                .dcm-section-title { font-size: 0.8125rem; font-weight: 700; margin-bottom: 8px; display: flex; align-items: center; gap: 8px; }
                .dcm-required { font-size: 0.625rem; font-weight: 700; color: #C62828; background: #FFEBEE; padding: 2px 6px; border-radius: 4px; }
                .dcm-optional { font-size: 0.625rem; font-weight: 600; color: #888; background: #f5f5f5; padding: 2px 6px; border-radius: 4px; }
                .dcm-limit { font-size: 0.625rem; font-weight: 600; color: #1565C0; background: #E3F2FD; padding: 2px 6px; border-radius: 4px; }

                .dcm-options { display: flex; flex-direction: column; gap: 4px; }
                .dcm-option { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1.5px solid #eee; cursor: pointer; transition: all 0.15s; font-size: 0.875rem; }
                .dcm-option:hover { border-color: #ddd; background: #fafafa; }
                .dcm-option.selected { border-color: #E65100; background: #FFF3E0; }
                .dcm-option input { display: none; }

                .dcm-radio, .dcm-check { width: 18px; height: 18px; border-radius: 50%; border: 2px solid #ccc; flex-shrink: 0; display: flex; align-items: center; justify-content: center; transition: all 0.15s; }
                .dcm-check { border-radius: 4px; }
                .dcm-option.selected .dcm-radio, .dcm-option.selected .dcm-check { border-color: #E65100; background: #E65100; }
                .dcm-option.selected .dcm-radio::after, .dcm-option.selected .dcm-check::after { content: '✓'; color: white; font-size: 0.625rem; font-weight: 800; }

                .dcm-opt-name { flex: 1; font-weight: 600; }
                .dcm-opt-price { font-weight: 700; color: #333; font-size: 0.8125rem; }
                .dcm-opt-price.dcm-free { color: #2E7D32; }

                .dcm-notes { width: 100%; border: 1.5px solid #eee; border-radius: 10px; padding: 10px 12px; font-family: inherit; font-size: 0.8125rem; resize: none; outline: none; transition: border 0.15s; }
                .dcm-notes:focus { border-color: #E65100; }

                .dcm-footer { display: flex; align-items: center; gap: 12px; padding: 16px 20px; border-top: 1px solid #eee; }
                .dcm-qty-row { display: flex; align-items: center; gap: 12px; }
                .dcm-qty-btn { width: 32px; height: 32px; border-radius: 8px; border: 1.5px solid #ddd; background: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; color: #333; }
                .dcm-qty-btn:hover { background: #f5f5f5; }
                .dcm-qty-val { font-weight: 800; font-size: 1rem; min-width: 20px; text-align: center; }

                .dcm-add-btn { flex: 1; display: flex; justify-content: space-between; align-items: center; padding: 12px 20px; background: #E65100; color: #fff; border: none; border-radius: 12px; font-weight: 700; font-size: 0.9375rem; cursor: pointer; font-family: inherit; transition: background 0.15s; }
                .dcm-add-btn:hover:not(:disabled) { background: #BF360C; }
                .dcm-add-btn:disabled { opacity: 0.5; cursor: not-allowed; }

                .dcm-errors { padding: 8px 20px 12px; }
                .dcm-errors div { font-size: 0.6875rem; color: #C62828; font-weight: 600; }

                @keyframes dcmSlideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
            `}</style>
        </div>
    )
}
