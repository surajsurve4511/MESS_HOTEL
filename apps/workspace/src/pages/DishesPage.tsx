import type { DishRecord, RecipeItem, DishVariant, ModifierGroup } from '@/types/operations'
import { errorMessage } from '@/lib/errorMessage'
import { API_HOST } from '@/lib/apiBase'
import React, { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Search, ChefHat, Clock, IndianRupee, UtensilsCrossed, X, Pencil, Trash2, Camera, Upload, XCircle, Box } from 'lucide-react'
import toast from 'react-hot-toast'
import { dishesApi, ingredientsApi, uploadImage } from '@/lib/api'
import { isModelUrl } from '@/features/ar/arModel'
import { IMAGE_UPLOAD_LIMIT } from '@/lib/imageUpload'

// Use the same deployment origin as authenticated and guest requests.

export default function DishesPage() {
    const queryClient = useQueryClient()
    const [modalState, setModalState] = useState<null | 'create' | { mode: 'edit'; dish: DishRecord }>(null)
    const [searchTerm, setSearchTerm] = useState('')

    const { data: dishes = [], isLoading } = useQuery({
        queryKey: ['dishes'],
        queryFn: dishesApi.list,
    })

    const deleteMutation = useMutation({
        mutationFn: dishesApi.delete,
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['dishes'] })
            toast.success(data.message || 'Dish deleted')
        },
        onError: (err) => toast.error(err.message || 'Failed to delete'),
    })

    const handleDelete = (dish: DishRecord) => {
        if (window.confirm(`Delete "${dish.name}"? This cannot be undone.`)) {
            deleteMutation.mutate(dish.id)
        }
    }

    const filteredDishes = dishes.filter((d) =>
        d.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        d.category?.toLowerCase().includes(searchTerm.toLowerCase())
    )

    const resolveImageUrl = (url: string) => {
        if (!url) return ''
        if (url.startsWith('http')) return url
        return `${API_HOST}${url}`
    }

    return (
        <div className="page-container">
            {/* Header */}
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper">
                        <UtensilsCrossed size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Dish Library</h1>
                        <p className="page-subtitle">Central catalog of recipes for all your messes</p>
                    </div>
                </div>
                <button className="btn-primary" onClick={() => setModalState('create')}>
                    <Plus size={18} />
                    <span>New Dish</span>
                </button>
            </header>

            {/* Search Bar */}
            <div style={{ marginBottom: 28, maxWidth: 480, position: 'relative' }}>
                <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
                <input
                    type="text"
                    placeholder="Search dishes by name or category..."
                    className="input-field"
                    style={{ paddingLeft: 42 }}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
            </div>

            {/* Content */}
            {isLoading ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 80 }}>
                    <div className="spinner spinner-dark spinner-lg" />
                    <p style={{ marginTop: 16, color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Loading dish library...</p>
                </div>
            ) : filteredDishes.length === 0 ? (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '64px 32px', textAlign: 'center', borderStyle: 'dashed' }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--color-primary-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                        <UtensilsCrossed size={32} style={{ color: 'var(--color-primary)', opacity: 0.5 }} />
                    </div>
                    <h3 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: 4 }}>No dishes yet</h3>
                    <p style={{ color: 'var(--color-text-muted)', maxWidth: 380, marginBottom: 24, fontSize: '0.875rem' }}>
                        Your dish library is empty. Start adding recipes to build your weekly menus.
                    </p>
                    <button className="btn-primary" onClick={() => setModalState('create')}>
                        <Plus size={18} /> Add Your First Dish
                    </button>
                </div>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 20 }}>
                    {filteredDishes.map((dish: DishRecord) => (
                        <div className="card" key={dish.id} style={{ padding: 0, overflow: 'hidden' }}>
                            {/* Card Header — Image or Gradient */}
                            <div style={{ height: 130, background: dish.image_url ? 'transparent' : 'linear-gradient(135deg, var(--color-primary-50), var(--color-primary-100))', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }}>
                                {dish.image_url ? (
                                    <img src={resolveImageUrl(dish.image_url)} alt={dish.name}
                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; (e.target as HTMLImageElement).parentElement!.style.background = 'linear-gradient(135deg, var(--color-primary-50), var(--color-primary-100))' }}
                                    />
                                ) : (
                                    <ChefHat size={48} style={{ color: 'var(--color-primary)', opacity: 0.12 }} />
                                )}
                                <div style={{ position: 'absolute', top: 10, right: 10, display: 'flex', gap: 6 }}>
                                    {isModelUrl(dish.ar_model_url, 'glb') && (
                                        <span className="badge badge-primary" title="3D model configured; AR depends on the guest's device">
                                            <Box size={12} aria-hidden="true" /> 3D configured
                                        </span>
                                    )}
                                    <span className="badge badge-primary">{dish.category}</span>
                                </div>
                            </div>

                            {/* Card Body */}
                            <div style={{ padding: '16px 20px 20px' }}>
                                <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, marginBottom: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {dish.name}
                                </h3>
                                <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', minHeight: 36, marginBottom: 14, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                    {dish.notes || 'No description provided.'}
                                </p>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 16, paddingTop: 14, borderTop: '1px solid var(--color-border-light)' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8125rem', color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                        <Clock size={15} style={{ color: 'var(--color-primary)' }} />
                                        {dish.prep_time_mins}m
                                    </div>
                                    <div style={{ width: 1, height: 16, background: 'var(--color-border)' }} />
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8125rem', color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                        <IndianRupee size={15} style={{ color: 'var(--color-success)' }} />
                                        ₹{dish.est_cost_per_portion}/ptn
                                    </div>
                                    {/* Edit & Delete */}
                                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                                        <button onClick={() => setModalState({ mode: 'edit', dish })} title="Edit dish"
                                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4, borderRadius: 4, transition: 'color 0.15s' }}
                                            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--color-primary)')}
                                            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-text-muted)')}>
                                            <Pencil size={15} />
                                        </button>
                                        <button onClick={() => handleDelete(dish)} title="Delete dish"
                                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4, borderRadius: 4, transition: 'color 0.15s' }}
                                            onMouseEnter={(e) => (e.currentTarget.style.color = '#C62828')}
                                            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-text-muted)')}>
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Create / Edit Modal */}
            {modalState && (
                <DishModal
                    editDish={modalState !== 'create' ? modalState.dish : null}
                    onClose={() => setModalState(null)}
                />
            )}
        </div>
    )
}

/* ===== Image Capture / Upload Component ===== */
function ImagePicker({ currentImage, onImageChange }: { currentImage: string; onImageChange: (url: string) => void }) {
    const fileInputRef = useRef<HTMLInputElement>(null)
    const videoRef = useRef<HTMLVideoElement>(null)
    const [isUploading, setIsUploading] = useState(false)
    const [showCamera, setShowCamera] = useState(false)
    const [stream, setStream] = useState<MediaStream | null>(null)

    const resolveUrl = (url: string) => {
        if (!url) return ''
        if (url.startsWith('http')) return url
        return `${API_HOST}${url}`
    }

    const handleFileUpload = async (file: File) => {
        if (!file) return
        if (file.size > IMAGE_UPLOAD_LIMIT.maxBytes) {
            toast.error(`Image must be ${IMAGE_UPLOAD_LIMIT.label} or smaller.`)
            return
        }
        setIsUploading(true)
        try {
            const result = await uploadImage(file)
            onImageChange(result.imageUrl)
            toast.success('Image uploaded!')
        } catch (err) {
            toast.error(errorMessage(err, 'Upload failed'))
        } finally {
            setIsUploading(false)
        }
    }

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (file) handleFileUpload(file)
    }

    const startCamera = async () => {
        try {
            const mediaStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }
            })
            setStream(mediaStream)
            setShowCamera(true)
            // Assign after state update
            setTimeout(() => {
                if (videoRef.current) {
                    videoRef.current.srcObject = mediaStream
                    videoRef.current.play()
                }
            }, 100)
        } catch {
            toast.error('Camera access denied. Please allow camera permissions.')
        }
    }

    const capturePhoto = () => {
        if (!videoRef.current) return
        const canvas = document.createElement('canvas')
        canvas.width = videoRef.current.videoWidth
        canvas.height = videoRef.current.videoHeight
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(videoRef.current, 0, 0)
        canvas.toBlob(async (blob) => {
            if (!blob) return
            const file = new File([blob], `capture-${Date.now()}.jpg`, { type: 'image/jpeg' })
            stopCamera()
            await handleFileUpload(file)
        }, 'image/jpeg', 0.85)
    }

    const stopCamera = () => {
        if (stream) {
            stream.getTracks().forEach(t => t.stop())
            setStream(null)
        }
        setShowCamera(false)
    }

    const removeImage = () => {
        onImageChange('')
        stopCamera()
    }

    return (
        <div>
            {/* Camera View */}
            {showCamera && (
                <div style={{ position: 'relative', borderRadius: 'var(--radius-sm)', overflow: 'hidden', marginBottom: 12, background: '#000' }}>
                    <video ref={videoRef} autoPlay playsInline muted
                        style={{ width: '100%', height: 200, objectFit: 'cover', display: 'block' }} />
                    <div style={{ position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 10 }}>
                        <button type="button" onClick={capturePhoto}
                            style={{ width: 52, height: 52, borderRadius: '50%', border: '3px solid white', background: 'rgba(230,81,0,0.85)', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
                            <Camera size={22} />
                        </button>
                        <button type="button" onClick={stopCamera}
                            style={{ width: 36, height: 36, borderRadius: '50%', border: 'none', background: 'rgba(198,40,40,0.85)', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
                            <X size={16} />
                        </button>
                    </div>
                </div>
            )}

            {/* Preview */}
            {currentImage && !showCamera && (
                <div style={{ position: 'relative', borderRadius: 'var(--radius-sm)', overflow: 'hidden', marginBottom: 12, height: 120 }}>
                    <img src={resolveUrl(currentImage)} alt="Dish preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} />
                    <button type="button" onClick={removeImage}
                        style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: '50%', border: 'none', background: 'rgba(198,40,40,0.85)', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <XCircle size={14} />
                    </button>
                </div>
            )}

            {/* Action Buttons */}
            {!showCamera && (
                <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        style={{
                            flex: 1, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                            background: 'var(--color-bg-secondary)', border: '1.5px dashed var(--color-border)',
                            borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontFamily: 'inherit',
                            fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-text-secondary)',
                            transition: 'all 0.15s',
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--color-primary)'; e.currentTarget.style.color = 'var(--color-primary)' }}
                        onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--color-border)'; e.currentTarget.style.color = 'var(--color-text-secondary)' }}>
                        {isUploading ? <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> : <Upload size={16} />}
                        {isUploading ? 'Uploading...' : 'Upload Photo'}
                    </button>

                    <button type="button" onClick={startCamera}
                        disabled={isUploading}
                        style={{
                            flex: 1, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                            background: 'linear-gradient(135deg, #E65100, #F57C00)', border: 'none',
                            borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontFamily: 'inherit',
                            fontSize: '0.8125rem', fontWeight: 700, color: 'white',
                            boxShadow: '0 2px 8px rgba(230,81,0,0.15)',
                        }}>
                        <Camera size={16} /> Take Photo
                    </button>

                    <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileSelect} style={{ display: 'none' }} />
                </div>
            )}
        </div>
    )
}

/* ===== Create / Edit Dish Modal ===== */
function DishModal({ editDish, onClose }: { editDish: DishRecord | null; onClose: () => void }) {
    const queryClient = useQueryClient()
    const isEditMode = !!editDish
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [formData, setFormData] = useState({
        name: editDish?.name || '',
        category: editDish?.category || 'Main Course',
        prep_time_mins: editDish?.prep_time_mins || 30,
        est_cost_per_portion: editDish?.est_cost_per_portion || 0,
        notes: editDish?.notes || '',
        image_url: editDish?.image_url || '',
        ar_model_url: (editDish?.ar_model_url ?? '') as string,
        ar_ios_model_url: (editDish?.ar_ios_model_url ?? '') as string,
    })
    const arModelUrl = formData.ar_model_url.trim()
    const arIosModelUrl = formData.ar_ios_model_url.trim()
    const hasInvalidModelUrl = !!arModelUrl && !isModelUrl(arModelUrl, 'glb')
    const hasInvalidIosModelUrl = !!arIosModelUrl && !isModelUrl(arIosModelUrl, 'usdz')

    // Recipe state
    const existingRecipe = editDish?.recipe && typeof editDish.recipe === 'string'
        ? JSON.parse(editDish.recipe) : (editDish?.recipe || [])
    const [recipe, setRecipe] = useState<RecipeItem[]>(
        existingRecipe.filter((r: RecipeItem) => r.ingredient_id)
    )

    // Load ingredients for the recipe picker
    const { data: ingredients = [] } = useQuery({
        queryKey: ['ingredients'],
        queryFn: ingredientsApi.list,
    })

    const addRecipeItem = () => {
        setRecipe([...recipe, { ingredient_id: '', qty_per_portion: '', unit: 'kg' }])
    }

    const updateRecipeItem = (index: number, field: string, value: string) => {
        const updated = [...recipe]
        updated[index] = { ...updated[index], [field]: value }
        // Auto-set unit from ingredient
        if (field === 'ingredient_id') {
            const ing = ingredients.find((i) => i.id === value)
            if (ing) updated[index].unit = ing.unit
        }
        setRecipe(updated)
    }

    const removeRecipeItem = (index: number) => {
        setRecipe(recipe.filter((_, i: number) => i !== index))
    }

    const createMutation = useMutation({
        mutationFn: dishesApi.create,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['dishes'] })
            toast.success('Dish added successfully!')
            onClose()
        },
        onError: (err) => {
            toast.error(err.message || 'Failed to create dish')
            setIsSubmitting(false)
        },
    })

    const updateMutation = useMutation({
        mutationFn: (data: unknown) => dishesApi.update(editDish!.id, data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['dishes'] })
            toast.success('Dish updated!')
            onClose()
        },
        onError: (err) => {
            toast.error(err.message || 'Failed to update dish')
            setIsSubmitting(false)
        },
    })

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.name.trim()) return toast.error('Dish name is required')
        if (hasInvalidModelUrl) return toast.error('Use an HTTPS .glb URL or a /models/name.glb path')
        if (hasInvalidIosModelUrl) return toast.error('Use an HTTPS .usdz URL or a /models/name.usdz path')
        setIsSubmitting(true)
        const cleanRecipe = recipe.filter((r) => r.ingredient_id && Number(r.qty_per_portion) > 0)
        const payload = {
            ...formData,
            ar_model_url: arModelUrl || null,
            ar_ios_model_url: arIosModelUrl || null,
            recipe: cleanRecipe,
        }
        if (isEditMode) {
            updateMutation.mutate(payload)
        } else {
            createMutation.mutate(payload)
        }
    }

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 620 }}>
                <div className="modal-header">
                    <h2>{isEditMode ? 'Edit Dish' : 'Add New Dish'}</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6, borderRadius: '50%' }}>
                        <X size={20} />
                    </button>
                </div>

                <div className="modal-body">
                    <form id="dish-form" onSubmit={handleSubmit}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                            {/* Dish Name */}
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="label">Dish Name</label>
                                <input type="text" className="input-field" placeholder="e.g., Paneer Butter Masala" required
                                    value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
                            </div>

                            {/* Category */}
                            <div>
                                <label className="label">Category</label>
                                <select className="input-field" value={formData.category}
                                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}>
                                    <option>Main Course</option>
                                    <option>Dal</option>
                                    <option>Rice/Biryani</option>
                                    <option>Bread/Roti</option>
                                    <option>Sabzi</option>
                                    <option>Breakfast</option>
                                    <option>Snack</option>
                                    <option>Salad</option>
                                    <option>Dessert</option>
                                </select>
                            </div>

                            {/* Prep Time */}
                            <div>
                                <label className="label">Prep Time (mins)</label>
                                <input type="number" className="input-field" min="0"
                                    value={formData.prep_time_mins} onChange={(e) => setFormData({ ...formData, prep_time_mins: parseInt(e.target.value) || 0 })} />
                            </div>

                            {/* Cost */}
                            <div>
                                <label className="label">Est. Cost / Portion (₹)</label>
                                <input type="number" className="input-field" min="0"
                                    value={formData.est_cost_per_portion} onChange={(e) => setFormData({ ...formData, est_cost_per_portion: parseInt(e.target.value) || 0 })} />
                            </div>

                            {/* Notes */}
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="label">Instructions / Notes</label>
                                <textarea className="input-field" rows={3} placeholder="Optional cooking instructions or notes for the chef..."
                                    value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} />
                            </div>

                            {/* Image Upload / Camera Capture */}
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                                    <Camera size={14} /> Dish Photo
                                </label>
                                <ImagePicker
                                    currentImage={formData.image_url}
                                    onImageChange={(url) => setFormData({ ...formData, image_url: url })}
                                />
                            </div>

                            <fieldset className="col-span-2 min-w-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4">
                                <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
                                    <Box size={16} aria-hidden="true" /> 3D &amp; AR preview
                                </legend>
                                <p id="dish-ar-help" className="mb-4 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                                    Add a 3D model so guests can rotate the dish and view it on their table on supported phones.
                                    This is optional. Use a scan of your actual dish, exported at the real portion size in metres.
                                    A photo alone does not create a 3D model.
                                </p>
                                <div className="space-y-4">
                                    <div>
                                        <label htmlFor="dish-ar-model" className="label">3D model URL (.glb)</label>
                                        <input id="dish-ar-model" type="text" inputMode="url" className="input-field" maxLength={2048}
                                            placeholder="https://your-cdn.example.com/paneer.glb"
                                            autoCapitalize="none" spellCheck={false}
                                            aria-describedby="dish-ar-help dish-ar-hosting dish-ar-model-hint"
                                            aria-invalid={hasInvalidModelUrl}
                                            value={formData.ar_model_url}
                                            onChange={(e) => setFormData({ ...formData, ar_model_url: e.target.value })} />
                                        <p id="dish-ar-model-hint" className={`mt-1 text-xs ${hasInvalidModelUrl ? 'text-red-700' : 'text-[var(--color-text-muted)]'}`}>
                                            {hasInvalidModelUrl ? 'Enter an HTTPS .glb URL or a /models/name.glb path.' : 'GLB enables the 3D preview and supported AR viewers.'}
                                        </p>
                                    </div>
                                    <div>
                                        <label htmlFor="dish-ar-ios-model" className="label">iPhone / iPad model URL (.usdz, optional)</label>
                                        <input id="dish-ar-ios-model" type="text" inputMode="url" className="input-field" maxLength={2048}
                                            placeholder="https://your-cdn.example.com/paneer.usdz"
                                            autoCapitalize="none" spellCheck={false}
                                            aria-describedby="dish-ar-ios-hint dish-ar-hosting"
                                            aria-invalid={hasInvalidIosModelUrl}
                                            value={formData.ar_ios_model_url}
                                            onChange={(e) => setFormData({ ...formData, ar_ios_model_url: e.target.value })} />
                                        <p id="dish-ar-ios-hint" className={`mt-1 text-xs ${hasInvalidIosModelUrl ? 'text-red-700' : 'text-[var(--color-text-muted)]'}`}>
                                            {hasInvalidIosModelUrl ? 'Enter an HTTPS .usdz URL or a /models/name.usdz path.' : 'Add a matching USDZ alongside the GLB for Apple Quick Look.'}
                                        </p>
                                    </div>
                                </div>
                                <p id="dish-ar-hosting" className="mt-4 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                                    Host files publicly over HTTPS with CORS enabled for this app, or use a file served from /models/.
                                    Clear a URL and save to remove it. Check the real size and appearance on a phone before sharing with guests.
                                </p>
                            </fieldset>

                            {/* Recipe Ingredients */}
                            <div style={{ gridColumn: 'span 2' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                                    <label className="label" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                                        🧾 Recipe Ingredients
                                        <span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                                            (links to shopping list)
                                        </span>
                                    </label>
                                    <button type="button" onClick={addRecipeItem}
                                        style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-primary)', background: 'var(--color-primary-50)', border: '1px solid var(--color-primary-100)', borderRadius: 'var(--radius-sm)', padding: '4px 10px', cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}>
                                        <Plus size={12} /> Add
                                    </button>
                                </div>

                                {recipe.length === 0 ? (
                                    <div style={{ padding: '20px 16px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--color-border)', textAlign: 'center' }}>
                                        <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: 8 }}>No ingredients added yet.</p>
                                        <button type="button" onClick={addRecipeItem}
                                            style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-primary)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>
                                            + Add first ingredient
                                        </button>
                                    </div>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {recipe.map((item, idx: number) => {
                                            const ing = ingredients.find((i) => i.id === item.ingredient_id)
                                            return (
                                                <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 10px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border-light)' }}>
                                                    <select className="input-field" style={{ flex: 2, fontSize: '0.75rem', padding: '6px 8px' }}
                                                        value={item.ingredient_id} onChange={(e) => updateRecipeItem(idx, 'ingredient_id', e.target.value)}>
                                                        <option value="">Select ingredient</option>
                                                        {ingredients.map((i) => (
                                                            <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                                                        ))}
                                                    </select>
                                                    <input className="input-field" type="number" min="0.001" step="0.001"
                                                        placeholder="Qty" style={{ flex: 1, fontSize: '0.75rem', padding: '6px 8px' }}
                                                        value={item.qty_per_portion} onChange={(e) => updateRecipeItem(idx, 'qty_per_portion', e.target.value)} />
                                                    <span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 600, minWidth: 24 }}>
                                                        {ing?.unit || item.unit || ''}
                                                    </span>
                                                    <button type="button" onClick={() => removeRecipeItem(idx)}
                                                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C62828', padding: 2 }}>
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            )
                                        })}
                                    </div>
                                )}
                                <p style={{ fontSize: '0.625rem', color: 'var(--color-text-muted)', marginTop: 6 }}>
                                    Qty = amount per 1 portion. e.g., Rice: 0.1 kg/portion means 50 portions need 5 kg.
                                </p>
                            </div>

                            {/* ═══ Variants Management (edit mode only) ═══ */}
                            {isEditMode && (
                                <div style={{ gridColumn: 'span 2', marginTop: 8 }}>
                                    <VariantsManager dishId={editDish.id} />
                                </div>
                            )}

                            {/* ═══ Modifier Groups Management (edit mode only) ═══ */}
                            {isEditMode && (
                                <div style={{ gridColumn: 'span 2', marginTop: 8 }}>
                                    <ModifierGroupsManager dishId={editDish.id} />
                                </div>
                            )}
                        </div>
                    </form>
                </div>

                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={isSubmitting} type="button">Cancel</button>
                    <button className="btn-primary" type="submit" form="dish-form" disabled={isSubmitting}>
                        {isSubmitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : (isEditMode ? 'Save Changes' : 'Save Dish')}
                    </button>
                </div>
            </div>
        </div>
    )
}

/* ===== Variants Manager ===== */
function VariantsManager({ dishId }: { dishId: string }) {
    const [variants, setVariants] = useState<DishVariant[]>([])
    const [loading, setLoading] = useState(true)
    const [adding, setAdding] = useState(false)
    const [form, setForm] = useState({ name: '', price: '' })
    const [editId, setEditId] = useState<string | null>(null)

    useEffect(() => {
        dishesApi.getVariants(dishId).then(d => { setVariants(d || []); setLoading(false) }).catch(() => setLoading(false))
    }, [dishId])

    const handleSave = async () => {
        if (!form.name.trim() || !form.price) return toast.error('Name and price required')
        try {
            if (editId) {
                const updated = await dishesApi.updateVariant(dishId, editId, { name: form.name, price: parseFloat(form.price) })
                setVariants(prev => prev.map(v => v.id === editId ? updated : v))
                toast.success('Variant updated')
            } else {
                const created = await dishesApi.createVariant(dishId, { name: form.name, price: parseFloat(form.price), sort_order: variants.length })
                setVariants(prev => [...prev, created])
                toast.success('Variant added')
            }
            setForm({ name: '', price: '' }); setAdding(false); setEditId(null)
        } catch (err) { toast.error(errorMessage(err, 'Failed')) }
    }

    const handleDelete = async (vid: string) => {
        if (!confirm('Delete this variant?')) return
        try {
            await dishesApi.deleteVariant(dishId, vid)
            setVariants(prev => prev.filter(v => v.id !== vid))
            toast.success('Variant deleted')
        } catch (err) { toast.error(errorMessage(err, 'Failed')) }
    }

    const startEdit = (v: DishVariant) => { setEditId(v.id); setForm({ name: v.name, price: String(v.price) }); setAdding(true) }

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <label className="label" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                    🔀 Variants <span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 500 }}>(sizes, flavors)</span>
                </label>
                {!adding && (
                    <button type="button" onClick={() => { setAdding(true); setEditId(null); setForm({ name: '', price: '' }) }}
                        style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-primary)', background: 'var(--color-primary-50)', border: '1px solid var(--color-primary-100)', borderRadius: 'var(--radius-sm)', padding: '4px 10px', cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Plus size={12} /> Add
                    </button>
                )}
            </div>

            {loading ? <p style={{ fontSize: '0.75rem', color: '#999' }}>Loading...</p> : (
                <>
                    {variants.map(v => (
                        <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border-light)', marginBottom: 4 }}>
                            <span style={{ flex: 1, fontWeight: 600, fontSize: '0.8125rem' }}>{v.name}</span>
                            <span style={{ fontWeight: 700, fontSize: '0.8125rem', color: 'var(--color-primary)' }}>₹{v.price}</span>
                            <button type="button" onClick={() => startEdit(v)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 2 }}><Pencil size={13} /></button>
                            <button type="button" onClick={() => handleDelete(v.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C62828', padding: 2 }}><Trash2 size={13} /></button>
                        </div>
                    ))}
                    {adding && (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '8px 10px', background: '#FFF8E1', borderRadius: 'var(--radius-sm)', border: '1px solid #FFCC80', marginTop: 4 }}>
                            <input type="text" placeholder="Variant name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                                className="input-field" style={{ flex: 2, fontSize: '0.75rem', padding: '6px 8px' }} />
                            <input type="number" placeholder="Price" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))}
                                className="input-field" style={{ flex: 1, fontSize: '0.75rem', padding: '6px 8px' }} />
                            <button type="button" onClick={handleSave} style={{ background: '#E65100', color: '#fff', border: 'none', borderRadius: 6, padding: '5px 10px', fontSize: '0.6875rem', fontWeight: 700, cursor: 'pointer' }}>
                                {editId ? 'Save' : 'Add'}
                            </button>
                            <button type="button" onClick={() => { setAdding(false); setEditId(null) }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#999' }}><X size={14} /></button>
                        </div>
                    )}
                    {variants.length === 0 && !adding && (
                        <div style={{ padding: '14px 16px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--color-border)', textAlign: 'center', fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            No variants. Base price used for ordering.
                        </div>
                    )}
                </>
            )}
        </div>
    )
}

/* ===== Modifier Groups Manager ===== */
function ModifierGroupsManager({ dishId }: { dishId: string }) {
    const [groups, setGroups] = useState<ModifierGroup[]>([])
    const [loading, setLoading] = useState(true)
    const [showCreate, setShowCreate] = useState(false)
    const [showLink, setShowLink] = useState(false)
    const [allGroups, setAllGroups] = useState<ModifierGroup[]>([])
    const [newGroup, setNewGroup] = useState({ name: '', selection_type: 'single', is_required: false, min_select: 0, max_select: 1, options: [{ name: '', price_add: 0 }] })

    useEffect(() => {
        dishesApi.getModifiers(dishId).then(d => { setGroups(d || []); setLoading(false) }).catch(() => setLoading(false))
    }, [dishId])

    const handleCreate = async () => {
        if (!newGroup.name.trim()) return toast.error('Group name required')
        const validOpts = newGroup.options.filter(o => o.name.trim())
        if (validOpts.length === 0) return toast.error('Add at least one option')
        try {
            const created = await dishesApi.createModifierGroup(dishId, { ...newGroup, options: validOpts })
            setGroups(prev => [...prev, created])
            setShowCreate(false)
            setNewGroup({ name: '', selection_type: 'single', is_required: false, min_select: 0, max_select: 1, options: [{ name: '', price_add: 0 }] })
            toast.success('Modifier group created')
        } catch (err) { toast.error(errorMessage(err, 'Failed')) }
    }

    const handleUnlink = async (gid: string) => {
        if (!confirm('Remove this modifier group from dish?')) return
        try {
            await dishesApi.unlinkModifierGroup(dishId, gid)
            setGroups(prev => prev.filter(g => g.id !== gid))
            toast.success('Group removed')
        } catch (err) { toast.error(errorMessage(err, 'Failed')) }
    }

    const openLink = async () => {
        try {
            const all = await dishesApi.allModifierGroups()
            const linkedIds = groups.map(g => g.id)
            setAllGroups(all.filter(g => !linkedIds.includes(g.id)))
            setShowLink(true)
        } catch { toast.error('Failed to load groups') }
    }

    const handleLink = async (gid: string) => {
        try {
            await dishesApi.linkModifierGroup(dishId, gid)
            // Refresh
            const updated = await dishesApi.getModifiers(dishId)
            setGroups(updated || [])
            setShowLink(false)
            toast.success('Group linked')
        } catch (err) { toast.error(errorMessage(err, 'Failed')) }
    }

    const addOptRow = () => setNewGroup(g => ({ ...g, options: [...g.options, { name: '', price_add: 0 }] }))
    const updateOpt = (idx: number, field: string, val: string | number) => setNewGroup(g => ({ ...g, options: g.options.map((o, i) => i === idx ? { ...o, [field]: val } : o) }))

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <label className="label" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                    🎛️ Modifier Groups <span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 500 }}>(add-ons, customizations)</span>
                </label>
                <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" onClick={() => setShowCreate(true)}
                        style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-primary)', background: 'var(--color-primary-50)', border: '1px solid var(--color-primary-100)', borderRadius: 'var(--radius-sm)', padding: '4px 10px', cursor: 'pointer', fontFamily: 'inherit' }}>
                        + New
                    </button>
                    <button type="button" onClick={openLink}
                        style={{ fontSize: '0.6875rem', fontWeight: 700, color: '#1565C0', background: '#E3F2FD', border: '1px solid #BBDEFB', borderRadius: 'var(--radius-sm)', padding: '4px 10px', cursor: 'pointer', fontFamily: 'inherit' }}>
                        🔗 Link
                    </button>
                </div>
            </div>

            {loading ? <p style={{ fontSize: '0.75rem', color: '#999' }}>Loading...</p> : (
                <>
                    {groups.map(g => (
                        <div key={g.id} style={{ padding: '10px 12px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border-light)', marginBottom: 6 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                <span style={{ fontWeight: 700, fontSize: '0.8125rem' }}>
                                    {g.name}
                                    <span style={{ fontSize: '0.625rem', marginLeft: 6, color: g.is_required ? '#C62828' : '#888', fontWeight: 600 }}>
                                        ({g.is_required ? 'required' : 'optional'}, {g.selection_type})
                                    </span>
                                </span>
                                <button type="button" onClick={() => handleUnlink(g.id)} title="Remove group"
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C62828', padding: 2 }}><X size={14} /></button>
                            </div>
                            {(g.options || []).map((o) => (
                                <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 8px', fontSize: '0.75rem', color: '#555' }}>
                                    <span>{o.name}</span>
                                    <span style={{ fontWeight: 600, color: o.price_add > 0 ? '#E65100' : '#2E7D32' }}>
                                        {o.price_add > 0 ? `+₹${o.price_add}` : 'Free'}
                                    </span>
                                </div>
                            ))}
                        </div>
                    ))}
                    {groups.length === 0 && !showCreate && (
                        <div style={{ padding: '14px 16px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--color-border)', textAlign: 'center', fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            No modifier groups. Customers order as-is.
                        </div>
                    )}
                </>
            )}

            {/* Create New Group Form */}
            {showCreate && (
                <div style={{ padding: 12, background: '#FFF8E1', borderRadius: 'var(--radius-sm)', border: '1px solid #FFCC80', marginTop: 6 }}>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                        <input type="text" placeholder="Group name (e.g. Spice Level)" value={newGroup.name}
                            onChange={e => setNewGroup(g => ({ ...g, name: e.target.value }))}
                            className="input-field" style={{ flex: 2, fontSize: '0.75rem', padding: '6px 8px' }} />
                        <select value={newGroup.selection_type} onChange={e => setNewGroup(g => ({ ...g, selection_type: e.target.value }))}
                            className="input-field" style={{ flex: 1, fontSize: '0.75rem', padding: '6px 8px' }}>
                            <option value="single">Single</option>
                            <option value="multiple">Multi</option>
                        </select>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.6875rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            <input type="checkbox" checked={newGroup.is_required} onChange={e => setNewGroup(g => ({ ...g, is_required: e.target.checked }))} />
                            Req
                        </label>
                    </div>
                    <div style={{ fontSize: '0.6875rem', fontWeight: 700, marginBottom: 4, color: '#666' }}>Options:</div>
                    {newGroup.options.map((o, i) => (
                        <div key={i} style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
                            <input type="text" placeholder="Option name" value={o.name} onChange={e => updateOpt(i, 'name', e.target.value)}
                                className="input-field" style={{ flex: 2, fontSize: '0.6875rem', padding: '5px 6px' }} />
                            <input type="number" placeholder="₹ extra" value={o.price_add || ''} onChange={e => updateOpt(i, 'price_add', parseFloat(e.target.value) || 0)}
                                className="input-field" style={{ flex: 1, fontSize: '0.6875rem', padding: '5px 6px' }} />
                        </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                        <button type="button" onClick={addOptRow} style={{ fontSize: '0.625rem', fontWeight: 700, color: '#E65100', background: 'none', border: 'none', cursor: 'pointer' }}>+ Add Option</button>
                        <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" onClick={() => setShowCreate(false)} style={{ fontSize: '0.6875rem', padding: '4px 12px', border: '1px solid #ccc', borderRadius: 6, background: '#fff', cursor: 'pointer' }}>Cancel</button>
                            <button type="button" onClick={handleCreate} style={{ fontSize: '0.6875rem', padding: '4px 12px', border: 'none', borderRadius: 6, background: '#E65100', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Create</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Link Existing Group */}
            {showLink && (
                <div style={{ padding: 12, background: '#E3F2FD', borderRadius: 'var(--radius-sm)', border: '1px solid #BBDEFB', marginTop: 6 }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: 6 }}>Link existing group:</div>
                    {allGroups.length === 0 ? (
                        <p style={{ fontSize: '0.6875rem', color: '#666' }}>No other groups available.</p>
                    ) : (
                        allGroups.map(g => (
                            <div key={g.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px', borderRadius: 6, cursor: 'pointer', marginBottom: 2 }}
                                onClick={() => handleLink(g.id)}
                                onMouseEnter={e => (e.currentTarget.style.background = '#BBDEFB')}
                                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                                <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{g.name}</span>
                                <span style={{ fontSize: '0.625rem', color: '#1565C0' }}>{g.selection_type} · {g.is_required ? 'req' : 'opt'}</span>
                            </div>
                        ))
                    )}
                    <button type="button" onClick={() => setShowLink(false)} style={{ marginTop: 6, fontSize: '0.6875rem', padding: '4px 12px', border: '1px solid #90CAF9', borderRadius: 6, background: '#fff', cursor: 'pointer' }}>Close</button>
                </div>
            )}
        </div>
    )
}
