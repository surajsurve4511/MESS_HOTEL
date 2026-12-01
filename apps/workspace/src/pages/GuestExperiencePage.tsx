/** Public hospitality AR showcase; all menu and order data is illustrative. Codex, 2026-10-01. */
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, Box, Check, ChefHat, Leaf, Minus, Plus, ScanLine, Search, ShoppingBag, Sparkles, X } from 'lucide-react'
import { demoMenu, filterDemoMenu, formatINR } from '../features/ar/demoMenu'
import type { DemoDish } from '../features/ar/demoMenu'
import '../features/ar/experience.css'

const ARModelViewer = lazy(() => import('../features/ar/ARModelViewer'))
const categories = ['All dishes', 'Mains', 'Desserts', 'Beverages']

/** A self-contained demo that never initializes authentication or sends orders. */
export default function GuestExperiencePage() {
  const [selectedDish, setSelectedDish] = useState(demoMenu[0])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All dishes')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [showCart, setShowCart] = useState(false)
  const [orderReviewed, setOrderReviewed] = useState(false)
  const [notice, setNotice] = useState('')
  const previewRef = useRef<HTMLElement>(null)
  const visibleDishes = filterDemoMenu(query, category)
  const count = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)
  const total = demoMenu.reduce((sum, dish) => sum + dish.price * (cart[dish.id] || 0), 0)

  useEffect(() => { document.title = 'The Courtyard · An AR dining experience | HospitalityOS' }, [])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 2500)
    return () => window.clearTimeout(timer)
  }, [notice])

  const updateCart = (dish: DemoDish, delta: number) => {
    setCart(current => ({ ...current, [dish.id]: Math.max(0, Math.min(20, (current[dish.id] || 0) + delta)) }))
    setOrderReviewed(false)
    if (delta > 0) setNotice(`${dish.name} added to your sample order`)
  }
  const explore = (dish: DemoDish) => {
    setSelectedDish(dish)
    previewRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' })
    previewRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className="experience">
      <div className="exp-demo-strip"><span><span className="exp-live-dot" />HospitalityOS · Interactive demo</span><span>Sample menu. No real orders or payments.</span></div>
      <header className="exp-header">
        <a className="exp-brand" href="/experience" aria-label="The Courtyard demo home"><span className="exp-brand-mark"><Leaf size={25} strokeWidth={1.2} /></span><span>the courtyard<small>A TASTE OF INDIAN HOSPITALITY</small></span></a>
        <nav aria-label="Guest navigation"><a href="#menu" className="exp-nav-menu">Our menu</a><button className="exp-bag" onClick={() => setShowCart(true)} aria-label={`View sample order, ${count} items`}><ShoppingBag size={18} /><span>Your order</span><b>{count}</b></button></nav>
      </header>
      <main>
        <section className="exp-intro">
          <div className="exp-overline"><span />GOOD FOOD. A NEW PERSPECTIVE.</div>
          <h1>A little closer to<br />your next <em>favourite.</em></h1>
          <p>Some things are better seen before they’re served.<br className="exp-desktop-break" /> Explore a dish in 3D. Bring it to your table with AR.</p>
          <a href="#experience-preview" className="exp-explore-link">Take a look around <ArrowDown size={16} /></a>
          <div className="exp-intro-note"><ScanLine size={22} strokeWidth={1.2} /><span>No extra app.<br />Just a little curiosity.</span></div>
        </section>

        <section id="experience-preview" className="exp-preview" ref={previewRef} tabIndex={-1} aria-label="Interactive dish preview">
          <div className="exp-preview-copy">
            <span className="exp-pill"><Sparkles size={13} />THE 3D TASTING TABLE</span>
            <div className="exp-dish-number">0{demoMenu.indexOf(selectedDish) + 1} <span>/ 03</span></div>
            <h2>{selectedDish.name}</h2>
            <p>{selectedDish.description}</p>
            <div className="exp-portion"><Leaf size={15} /><span>Vegetarian</span><span className="exp-separator">·</span><span>{selectedDish.portion}</span></div>
            <div className="exp-preview-bottom"><strong>{formatINR(selectedDish.price)}<small>Illustrative price</small></strong><button className="exp-add-button" onClick={() => updateCart(selectedDish, 1)} disabled={(cart[selectedDish.id] || 0) >= 20}>Add to sample order <Plus size={17} /></button></div>
            <div className="exp-dish-switcher" aria-label="Choose a dish to preview">{demoMenu.map((dish, index) => <button key={dish.id} aria-label={`Preview ${dish.name}`} aria-pressed={selectedDish.id === dish.id} className={selectedDish.id === dish.id ? 'is-selected' : ''} onClick={() => setSelectedDish(dish)}><span>0{index + 1}</span>{dish.category}</button>)}</div>
          </div>
          <div className="exp-preview-canvas"><span className="exp-model-label"><Box size={14} />STYLISED DEMO MODEL</span><Suspense fallback={<div className="exp-viewer-fallback" role="status">Preparing your 3D tasting table…</div>}><ARModelViewer key={selectedDish.id} dish={selectedDish} /></Suspense><p className="exp-model-disclaimer">Illustrative 3D artwork. Real menus use models of the hotel’s actual dishes.</p></div>
        </section>

        <div className="exp-how-it-works"><span><span className="exp-step">01</span>Pick something delicious</span><ArrowRight size={16} /><span><span className="exp-step">02</span>Explore it in 3D or AR</span><ArrowRight size={16} /><span><span className="exp-step">03</span>Make it your order</span></div>

        <section className="exp-menu" id="menu" aria-labelledby="menu-heading">
          <div className="exp-section-heading"><div><span className="exp-overline">FROM OUR SAMPLE KITCHEN</span><h2 id="menu-heading">Made with care.<br className="exp-mobile-break" /> Chosen by you.</h2></div><p>A small menu, with a lot to explore.</p></div>
          <div className="exp-menu-tools"><div className="exp-categories" aria-label="Menu categories">{categories.map(item => <button key={item} aria-pressed={category === item} className={category === item ? 'is-active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div><label className="exp-search"><Search size={17} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Find your favourite…" aria-label="Search sample menu" /></label></div>
          <div className="exp-dish-grid">{visibleDishes.map(dish => <article className="exp-dish-card" key={dish.id}><div className={`exp-dish-art exp-art-${dish.id}`}><DishIllustration kind={dish.id} /><span className="exp-art-label"><Box size={13} />EXPLORE IN 3D</span></div><div className="exp-card-body"><span className="exp-card-category"><span className="exp-veg-mark" />{dish.category}</span><h3>{dish.name}</h3><p>{dish.description}</p><div className="exp-card-meta"><strong>{formatINR(dish.price)}</strong><span>{dish.portion}</span></div><div className="exp-card-actions"><button onClick={() => explore(dish)}>Take a closer look <ArrowUpRight size={17} /></button><button className="exp-card-add" onClick={() => updateCart(dish, 1)} aria-label={`Add ${dish.name} to sample order`} disabled={(cart[dish.id] || 0) >= 20}><Plus size={18} /></button></div></div></article>)}</div>
          {visibleDishes.length === 0 && <div className="exp-empty"><Search size={26} /><h3>No dishes found</h3><p>Try another name or explore the whole menu.</p><button onClick={() => { setQuery(''); setCategory('All dishes') }}>Show all dishes</button></div>}
        </section>
        <aside className="exp-owner-note"><span className="exp-owner-icon"><ChefHat size={25} strokeWidth={1.3} /></span><div><h3>A memorable meal starts before the first bite.</h3><p>Bring this experience to your hotel’s QR menu, connected to your existing HospitalityOS ordering flow.</p></div><a href="/dishes">Set up your menu <ArrowUpRight size={16} /></a></aside>
      </main>
      <footer className="exp-footer"><span className="exp-footer-brand">the courtyard <span>· A sample hotel</span></span><span>Thoughtfully served with <b>HospitalityOS</b></span><a href="/login">Owner sign in <ArrowUpRight size={13} /></a></footer>
      <div className="exp-toast" role="status" aria-live="polite">{notice && <span><Check size={16} />{notice}</span>}</div>
      {showCart && <SampleOrder cart={cart} count={count} total={total} reviewed={orderReviewed} onUpdate={updateCart} onClose={() => setShowCart(false)} onReview={() => setOrderReviewed(true)} />}
    </div>
  )
}

/** Original vector thumbnails; the interactive preview uses actual GLB geometry. */
function DishIllustration({ kind }: { kind: string }) {
  return <svg viewBox="0 0 300 180" role="img" aria-label={`Illustration of ${kind.replaceAll('-', ' ')}`}>
    <ellipse cx="150" cy="141" rx="82" ry="12" fill="#243624" opacity=".07" />
    {kind === 'thali' ? <><ellipse cx="150" cy="90" rx="88" ry="57" fill="#c5ad78" /><ellipse cx="150" cy="86" rx="82" ry="52" fill="#e4cf9b" stroke="#ac925d" strokeWidth="2" /><ellipse cx="151" cy="97" rx="28" ry="18" fill="#fbf6df" />{[[109, 67, '#ba6339'], [154, 57, '#d4a240'], [195, 74, '#718554']].map(([cx, cy, fill]) => <g key={cx}><ellipse cx={cx} cy={Number(cy) + 3} rx="20" ry="15" fill="#9e865a" /><ellipse cx={cx} cy={cy} rx="19" ry="13" fill="#f1dfb2" /><ellipse cx={cx} cy={cy} rx="15" ry="10" fill={String(fill)} /></g>)}<ellipse cx="113" cy="108" rx="19" ry="13" fill="#d9a767" transform="rotate(22 113 108)" /><ellipse cx="188" cy="112" rx="14" ry="10" fill="#bd693a" /></> : kind === 'chai' ? <><ellipse cx="150" cy="125" rx="61" ry="18" fill="#e1d7bd" /><ellipse cx="150" cy="122" rx="49" ry="13" fill="#f3ead7" /><path d="M181 70 C220 57 221 112 181 109" fill="none" stroke="#c7b997" strokeWidth="12" /><path d="M111 65 L118 110 Q150 138 182 110 L189 65Z" fill="#f5ebd5" /><ellipse cx="150" cy="65" rx="39" ry="15" fill="#d2c3a0" /><ellipse cx="150" cy="67" rx="33" ry="11" fill="#ad7949" /><path d="M139 46 Q129 33 141 21 M159 43 Q149 30 163 16" stroke="#9d9d86" strokeWidth="2" fill="none" opacity=".55" /></> : <><ellipse cx="150" cy="105" rx="71" ry="35" fill="#e1d7bd" /><ellipse cx="150" cy="100" rx="67" ry="31" fill="#faf2de" /><ellipse cx="150" cy="103" rx="54" ry="23" fill="#d9ad65" opacity=".6" /><circle cx="129" cy="90" r="24" fill="#a9582e" /><circle cx="174" cy="95" r="24" fill="#b66635" /><ellipse cx="122" cy="80" rx="9" ry="5" fill="#d29256" opacity=".7" /><ellipse cx="167" cy="85" rx="9" ry="5" fill="#e2a262" opacity=".6" /><path d="M120 70 l10 5 M174 77 l-8 5 M141 86 l-5 6" stroke="#879651" strokeWidth="4" strokeLinecap="round" /></>}
  </svg>
}

function SampleOrder({ cart, count, total, reviewed, onUpdate, onClose, onReview }: {
  cart: Record<string, number>; count: number; total: number; reviewed: boolean
  onUpdate: (dish: DemoDish, delta: number) => void; onClose: () => void; onReview: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    dialog?.showModal()
    document.body.style.overflow = 'hidden'
    return () => { dialog?.close(); document.body.style.overflow = overflow; previous?.focus() }
  }, [])
  return <dialog ref={dialogRef} className="exp-order-dialog" aria-labelledby="sample-order-title" onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) onClose() }}><div className="exp-order-content"><header><div><span className="exp-overline">JUST A TASTE OF THE EXPERIENCE</span><h2 id="sample-order-title">Your sample order</h2></div><button autoFocus onClick={onClose} aria-label="Close sample order"><X size={21} /></button></header><p className="exp-order-disclaimer">This is a demo. Nothing is sent to a kitchen and no payment is collected.</p>{count === 0 ? <div className="exp-empty"><ShoppingBag size={32} /><h3>Something delicious awaits.</h3><p>Add a dish from the sample menu.</p></div> : <>{demoMenu.filter(dish => cart[dish.id]).map(dish => <div className="exp-order-line" key={dish.id}><div><h3>{dish.name}</h3><small>{formatINR(dish.price)} each · {dish.allergens}</small></div><div className="exp-qty"><button onClick={() => onUpdate(dish, -1)} aria-label={`Remove one ${dish.name}`}><Minus size={14} /></button><span>{cart[dish.id]}</span><button disabled={cart[dish.id] >= 20} onClick={() => onUpdate(dish, 1)} aria-label={`Add one ${dish.name}`}><Plus size={14} /></button></div></div>)}<div className="exp-order-total"><span>Sample subtotal</span><strong>{formatINR(total)}</strong></div><p className="exp-order-disclaimer">Illustrative prices only. No taxes or service charges are calculated in this demo.</p>{reviewed ? <p className="exp-reviewed" role="status"><Check size={20} />Demo complete. In a configured hotel, ordering continues through its QR menu.</p> : <button className="exp-add-button exp-full-width" onClick={onReview}>Finish sample experience <ArrowRight size={17} /></button>}</>}</div></dialog>
}
