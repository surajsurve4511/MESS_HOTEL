import React, { useState, useRef, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Search, ChefHat, Clock, IndianRupee, UtensilsCrossed, X, Pencil, Trash2, Camera, Upload, XCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { dishesApi, ingredientsApi, uploadImage } from '@/lib/api'

const API_HOST = import.meta.env.VITE_API_URL?.replace('/api', '') || 'http://localhost:3001'

export default function DishesPage() {
    const queryClient = useQueryClient()
    const [modalState, setModalState] = useState<null | 'create' | { mode: 'edit'; dish: any }>(null)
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
        onError: (err: any) => toast.error(err.message || 'Failed to delete'),
    })

    const handleDelete = (dish: any) => {
        if (window.confirm(`Delete "${dish.name}"? This cannot be undone.`)) {
            deleteMutation.mutate(dish.id)
        }
    }

    const filteredDishes = dishes.filter((d: any) =>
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
                    {filteredDishes.map((dish: any) => (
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
        const host = import.meta.env.VITE_API_URL?.replace('/api', '') || 'http://localhost:3001'
        return `${host}${url}`
    }

    const handleFileUpload = async (file: File) => {
        if (!file) return
        if (file.size > 5 * 1024 * 1024) {
            toast.error('Image must be under 5MB')
            return
        }
        setIsUploading(true)
        try {
            const result = await uploadImage(file)
            onImageChange(result.imageUrl)
            toast.success('Image uploaded!')
        } catch (err: any) {
            toast.error(err.message || 'Upload failed')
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
        } catch (err) {
            toast.error('Camera access denied. Please allow camera permissions.')
        }
    }

    const capturePhoto = useCallback(() => {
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
    }, [])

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
function DishModal({ editDish, onClose }: { editDish: any | null; onClose: () => void }) {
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
    })

    // Recipe state
    const existingRecipe = editDish?.recipe && typeof editDish.recipe === 'string'
        ? JSON.parse(editDish.recipe) : (editDish?.recipe || [])
    const [recipe, setRecipe] = useState<any[]>(
        existingRecipe.filter((r: any) => r.ingredient_id)
    )

    // Load ingredients for the recipe picker
    const { data: ingredients = [] } = useQuery({
        queryKey: ['ingredients'],
        queryFn: ingredientsApi.list,
    })

    const addRecipeItem = () => {
        setRecipe([...recipe, { ingredient_id: '', qty_per_portion: '', unit: 'kg' }])
    }

    const updateRecipeItem = (index: number, field: string, value: any) => {
        const updated = [...recipe]
        updated[index] = { ...updated[index], [field]: value }
        // Auto-set unit from ingredient
        if (field === 'ingredient_id') {
            const ing = ingredients.find((i: any) => i.id === value)
            if (ing) updated[index].unit = ing.unit
        }
        setRecipe(updated)
    }

    const removeRecipeItem = (index: number) => {
        setRecipe(recipe.filter((_: any, i: number) => i !== index))
    }

    const createMutation = useMutation({
        mutationFn: dishesApi.create,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['dishes'] })
            toast.success('Dish added successfully!')
            onClose()
        },
        onError: (err: any) => {
            toast.error(err.message || 'Failed to create dish')
            setIsSubmitting(false)
        },
    })

    const updateMutation = useMutation({
        mutationFn: (data: any) => dishesApi.update(editDish.id, data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['dishes'] })
            toast.success('Dish updated!')
            onClose()
        },
        onError: (err: any) => {
            toast.error(err.message || 'Failed to update dish')
            setIsSubmitting(false)
        },
    })

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.name.trim()) return toast.error('Dish name is required')
        setIsSubmitting(true)
        const cleanRecipe = recipe.filter((r: any) => r.ingredient_id && parseFloat(r.qty_per_portion) > 0)
        if (isEditMode) {
            updateMutation.mutate({ ...formData, recipe: cleanRecipe })
        } else {
            createMutation.mutate({ ...formData, recipe: cleanRecipe })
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
                                        {recipe.map((item: any, idx: number) => {
                                            const ing = ingredients.find((i: any) => i.id === item.ingredient_id)
                                            return (
                                                <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 10px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border-light)' }}>
                                                    <select className="input-field" style={{ flex: 2, fontSize: '0.75rem', padding: '6px 8px' }}
                                                        value={item.ingredient_id} onChange={(e) => updateRecipeItem(idx, 'ingredient_id', e.target.value)}>
                                                        <option value="">Select ingredient</option>
                                                        {ingredients.map((i: any) => (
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
