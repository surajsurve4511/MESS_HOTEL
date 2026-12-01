/** Restaurant ingredient and stock workspace with verified same-request retries. Codex, 2026-10-14. */
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/authStore'
import { loadInventory, inventoryNotRecorded, readInventoryDraft, saveInventoryDraft, sendInventoryDraft, ingredientInput, movementInput, type InventoryDraft } from '../inventoryClient'

/** Reset draft and form state whenever actor, business or selected location changes. */
export default function RestaurantInventoryPage() {
  const { user, organization, activeMess } = useAuthStore()
  if (!user || !organization || !activeMess) return <section className="page-container"><h1>Ingredients & Stock</h1><p>Select a restaurant location to manage its inventory.</p></section>
  const scope = `${user.id}:${organization.id}:${activeMess.id}`
  return <InventoryWorkspace key={scope} scope={scope} messId={activeMess.id} name={activeMess.name} />
}

/** Inventory is counted in each ingredient's saved unit; prepared food is not automatically returned to raw stock. */
function InventoryWorkspace({ scope, messId, name }: { scope: string; messId: string; name: string }) {
  const key = `hospitalityos:inventory:${scope}`
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['restaurant-inventory', scope], queryFn: ({ signal }) => loadInventory(messId, signal) })
  const [initial] = useState(() => {
    try { return { draft: readInventoryDraft(sessionStorage, key, messId), error: '' } }
    catch { return { draft: null, error: 'The saved inventory request could not be read. Changes are blocked until retry storage is available.' } }
  })
  const [pending, setPending] = useState<InventoryDraft | null>(initial.draft)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(initial.error)
  const [completed, setCompleted] = useState(false)
  const blocked = busy || !!pending || !!initial.error

  async function submit(draft: InventoryDraft) {
    setBusy(true); setMessage(''); setCompleted(false)
    try {
      const currentScope = () => {
        const current = useAuthStore.getState()
        return `${current.user?.id}:${current.organization?.id}:${current.activeMess?.id}`
      }
      if (currentScope() !== scope) throw Error('Account or selected location changed. Reopen inventory.')
      saveInventoryDraft(sessionStorage, key, draft)
      setPending(draft)
      await sendInventoryDraft(draft)
      if (currentScope() !== scope) throw Error('Account changed while the request was being verified. Reopen the original inventory workspace to retry.')
      setCompleted(true)
      await client.invalidateQueries({ queryKey: ['restaurant-inventory', scope] })
      try {
        sessionStorage.removeItem(key)
        if (sessionStorage.getItem(key) !== null) throw Error('Retry draft remains')
        setPending(null); setMessage('Saved successfully.')
      } catch { setMessage('Saved successfully. Retry storage could not be cleared; verifying the same request is safe.') }
    } catch (error) {
      if (inventoryNotRecorded(error)) {
        try {
          sessionStorage.removeItem(key)
          if (sessionStorage.getItem(key) === null) setPending(null)
        } catch { /* Preserve the saved request when storage cannot be cleared. */ }
        void client.invalidateQueries({ queryKey: ['restaurant-inventory', scope] })
      }
      setMessage(error instanceof Error ? error.message : 'Change could not be verified. Retry the same saved request.')
    }
    finally { setBusy(false) }
  }

  function createIngredient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input = ingredientInput.safeParse({ messId, id: crypto.randomUUID(), name: form.get('name'), unit: form.get('unit'), category: form.get('category') })
    if (!input.success) { setMessage('Enter an ingredient name, unit and category.'); return }
    void submit({ kind: 'ingredient', body: input.data })
  }
  function recordMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input = movementInput.safeParse({ messId, requestId: crypto.randomUUID(), ingredientId: form.get('ingredientId'), qty: Number(form.get('qty')), type: form.get('type') })
    if (!input.success) { setMessage('Choose an ingredient and enter a positive quantity with at most three decimal places.'); return }
    void submit({ kind: 'movement', body: input.data })
  }
  return <main className="page-container restaurant-inventory">
    <header className="page-header"><div><h1>Ingredients & Stock</h1><p>Inventory for {name}. Record quantities in the ingredient's listed unit.</p></div></header>
    {message && <p role={completed ? 'status' : 'alert'}>{message}</p>}
    {pending && <section className="card"><h2>{completed ? 'Verify saved request' : 'Request awaiting verification'}</h2><p>New changes are paused so a retry cannot count the same change twice.</p><button className="btn-primary" disabled={busy || !!initial.error} onClick={() => void submit(pending)}>Retry saved request</button></section>}
    {query.isPending && <p role="status">Loading inventory…</p>}
    {query.isError && <section role="alert"><p>Inventory could not be loaded. Existing stock has not been assumed to be zero.</p><button className="btn-secondary" onClick={() => void query.refetch()}>Retry inventory</button></section>}
    <div className="inventory-forms">
      <form className="card" onSubmit={createIngredient}><h2>Add ingredient</h2><fieldset disabled={blocked || !query.isSuccess}>
        <label>Name<input className="input-field" name="name" required maxLength={100} /></label>
        <label>Stock unit<select className="input-field" name="unit">{['kg','g','L','ml','piece'].map(unit => <option key={unit}>{unit}</option>)}</select></label>
        <label>Category<input className="input-field" name="category" defaultValue="Other" required maxLength={50} /></label>
        <button className="btn-primary" type="submit">Add ingredient</button>
      </fieldset></form>
      <form className="card" onSubmit={recordMovement}><h2>Record stock movement</h2><fieldset disabled={blocked || !query.isSuccess || !query.data?.items.length}>
        <label>Ingredient<select className="input-field" name="ingredientId" required><option value="">Choose ingredient</option>{query.data?.items.map(item => <option key={item.id} value={item.id}>{item.name} ({item.unit ?? 'unit unknown'})</option>)}</select></label>
        <label>Movement<select className="input-field" name="type"><option value="in">Stock received</option><option value="out">Stock used</option><option value="waste">Waste</option></select></label>
        <label>Quantity<input className="input-field" name="qty" type="number" min="0.001" max="1000000" step="0.001" required /></label>
        <button className="btn-primary" type="submit">Record movement</button>
      </fieldset></form>
    </div>
    {query.isSuccess && <section className="card"><h2>Current stock</h2>{!query.data.items.length ? <p>No ingredients yet. Add your first ingredient above.</p> : <div className="inventory-table-scroll"><table><thead><tr><th>Ingredient</th><th>Category</th><th>Stock</th><th>Unit</th></tr></thead><tbody>{query.data.items.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.category ?? 'Other'}</td><td>{item.current_stock === null ? 'Not recorded' : item.current_stock}</td><td>{item.unit ?? 'Unknown'}</td></tr>)}</tbody></table></div>}</section>}
  </main>
}
