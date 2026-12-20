import { useCallback, useEffect, useMemo, useState } from 'react'

const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const today = () => new Date().toISOString().slice(0, 10)
const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0))

function Icon({ children, className = 'h-5 w-5' }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}

const icons = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 15h.01"/><path d="M6 5V3h12v2"/></>,
  arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
  down: <><path d="M7 7 17 17M17 7v10H7"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 15H6L5 6m4 4v7m6-7v7"/></>,
}

export default function App() {
  const [entries, setEntries] = useState([])
  const [accounts, setAccounts] = useState([])
  const [summary, setSummary] = useState({ income: 0, expenses: 0, balance: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [month, setMonth] = useState(today().slice(0, 7))
  const [modal, setModal] = useState(null)
  const [saving, setSaving] = useState(false)
  const [editingAccount, setEditingAccount] = useState(null)

  const refresh = useCallback(async () => {
    setError('')
    try {
      const params = `?month=${encodeURIComponent(month)}`
      const [entryResponse, summaryResponse, accountResponse] = await Promise.all([fetch(`${API_URL}/api/entries${params}`), fetch(`${API_URL}/api/summary${params}`), fetch(`${API_URL}/api/accounts`)])
      if (!entryResponse.ok || !summaryResponse.ok || !accountResponse.ok) throw new Error('The API could not load your records.')
      setEntries(await entryResponse.json())
      setSummary(await summaryResponse.json())
      setAccounts(await accountResponse.json())
    } catch (err) {
      setError(`${err.message} Check that the FastAPI server is running and VITE_API_URL is set correctly.`)
    } finally { setLoading(false) }
  }, [month])

  useEffect(() => { refresh() }, [refresh])

  const visibleEntries = useMemo(() => entries.filter((entry) => {
    const matchesType = filter === 'all' || entry.kind === filter
    const term = search.trim().toLowerCase()
    return matchesType && (!term || `${entry.category} ${entry.description}`.toLowerCase().includes(term))
  }), [entries, filter, search])

  async function saveEntry(event) {
    event.preventDefault()
    setSaving(true)
    const data = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const isAccount = modal === 'account'
      const response = await fetch(isAccount ? `${API_URL}/api/accounts${editingAccount ? `/${editingAccount.id}` : ''}` : `${API_URL}/api/entries/${modal}`, { method: isAccount ? (editingAccount ? 'PATCH' : 'POST') : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isAccount ? { ...data, opening_balance: Number(data.opening_balance) } : { ...data, amount: Number(data.amount), account_id: Number(data.account_id) }) })
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}))
        throw new Error(detail.detail || 'Could not save this entry.')
      }
      setModal(null)
      setEditingAccount(null)
      await refresh()
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }

  async function removeEntry(id) {
    try {
      const response = await fetch(`${API_URL}/api/entries/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Could not delete this entry.')
      await refresh()
    } catch (err) { setError(err.message) }
  }

  async function removeAccount(account) {
    if (!window.confirm(`Remove ${account.name}? Accounts with transactions cannot be removed.`)) return
    try {
      const response = await fetch(`${API_URL}/api/accounts/${account.id}`, { method: 'DELETE' })
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}))
        throw new Error(detail.detail || 'Could not remove this account.')
      }
      await refresh()
    } catch (err) { setError(err.message) }
  }

  return <div className="min-h-screen bg-[#f7f8fa] text-slate-900">
    <aside className="fixed inset-y-0 left-0 z-10 hidden w-[248px] border-r border-slate-200/80 bg-white px-5 py-7 lg:flex lg:flex-col">
      <a href="#top" className="mb-12 flex items-center gap-3 px-2"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-600 text-white"><Icon>{icons.wallet}</Icon></span><span className="text-lg font-bold tracking-tight">pocket<span className="text-emerald-600">ledger</span></span></a>
      <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">Workspace</p>
      <a href="#overview" className="flex items-center gap-3 rounded-xl bg-emerald-50 px-3 py-3 text-sm font-semibold text-emerald-700"><Icon>{icons.grid}</Icon>Overview</a>
      <a href="#transactions" className="mt-1 flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"><Icon>{icons.calendar}</Icon>Transactions</a>
      <div className="mt-auto rounded-2xl bg-[#f4f8f5] p-4"><div className="mb-3 grid h-9 w-9 place-items-center rounded-xl bg-white text-emerald-600 shadow-sm"><Icon>{icons.wallet}</Icon></div><p className="text-xs font-semibold">A little more clarity.</p><p className="mt-1 text-[11px] leading-5 text-slate-500">Your money, organized in one place.</p></div>
    </aside>

    <main id="top" className="mx-auto max-w-[1440px] px-5 pb-12 pt-6 sm:px-8 lg:ml-[248px] lg:px-10 lg:pt-9">
      <header className="mb-9 flex flex-wrap items-center justify-between gap-4"><div><p className="mb-1 text-xs font-medium text-slate-400">Your finances at a glance</p><h1 className="text-2xl font-bold tracking-tight">Overview <span className="text-slate-400">/</span> <span className="font-medium text-slate-500">Dashboard</span></h1></div><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-slate-400"><Icon className="h-4 w-4">{icons.calendar}</Icon><span className="sr-only">Select month</span><input aria-label="Select month" type="month" value={month} onChange={(event) => setMonth(event.target.value || today().slice(0, 7))} className="bg-transparent text-xs font-semibold text-slate-700 outline-none" /></label><button onClick={() => setModal('expense')} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700"><Icon className="h-4 w-4">{icons.plus}</Icon>Add expense</button></div></header>

      {error && <div role="alert" className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')} className="font-bold">×</button></div>}

      <section id="overview" aria-label="Monthly summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <SummaryCard label="Monthly balance" amount={summary.balance} icon={icons.wallet} accent="emerald" note="Income minus expenses this month" />
        <SummaryCard label="Monthly income" amount={summary.income} icon={icons.arrow} accent="blue" note="Income recorded this month" />
        <SummaryCard label="Monthly expenses" amount={summary.expenses} icon={icons.down} accent="rose" note="Spending recorded this month" />
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2"><QuickAction type="income" onClick={() => setModal('income')} /><QuickAction type="expense" onClick={() => setModal('expense')} /></section>

      <section className="mt-9"><div className="mb-4 flex items-end justify-between"><div><h2 className="text-base font-bold">Your accounts</h2><p className="mt-1 text-xs text-slate-400">Current balance includes the starting amount and all transactions</p></div><button onClick={() => { setEditingAccount(null); setModal('account') }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-700">+ Add account</button></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{accounts.map((account) => <article key={account.id} className="rounded-2xl border border-slate-200/80 bg-white p-4"><div className="flex items-start justify-between"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Icon>{icons.wallet}</Icon></span><div><p className="text-xs font-bold">{account.name}</p><p className="mt-1 text-[10px] text-slate-400">Starting {money(account.opening_balance)}</p></div></div><div className="flex gap-1"><button aria-label={`Edit ${account.name}`} onClick={() => { setEditingAccount(account); setModal('account') }} className="rounded-md px-2 py-1 text-[10px] font-semibold text-slate-400 hover:bg-slate-50 hover:text-slate-700">Edit</button><button aria-label={`Remove ${account.name}`} onClick={() => removeAccount(account)} className="rounded-md px-2 py-1 text-[10px] font-semibold text-slate-400 hover:bg-rose-50 hover:text-rose-500">Remove</button></div></div><p className="mt-4 text-xl font-bold">{money(account.balance)}</p><p className="mt-1 text-[10px] text-slate-400">Current balance</p></article>)}{!accounts.length && <p className="rounded-xl border border-dashed border-slate-200 p-5 text-xs text-slate-400">No accounts yet. Add one to record transactions.</p>}</div></section>

      <section id="transactions" className="mt-9 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,.025)]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-6"><div><h2 className="text-base font-bold">Recent transactions</h2><p className="mt-1 text-xs text-slate-400">Your latest income and expenses</p></div><label className="flex min-w-[210px] items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-slate-400"><Icon className="h-4 w-4">{icons.search}</Icon><input aria-label="Search transactions" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search transactions" className="w-full bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400" /></label></div>
        <div className="flex items-center gap-1 border-b border-slate-100 px-5 sm:px-6">{[['all', 'All activity'], ['income', 'Income'], ['expense', 'Expenses']].map(([key, label]) => <button key={key} onClick={() => setFilter(key)} className={`border-b-2 px-3 py-3 text-xs font-semibold transition ${filter === key ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-400 hover:text-slate-700'}`}>{label}</button>)}</div>
        <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left"><thead><tr className="bg-slate-50/70 text-[10px] font-bold uppercase tracking-[.12em] text-slate-400"><th className="px-6 py-3">Transaction</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Category / account</th><th className="px-4 py-3 text-right">Amount</th><th className="w-12 px-4 py-3"></th></tr></thead><tbody className="divide-y divide-slate-100">{loading ? <tr><td colSpan="5" className="px-6 py-14 text-center text-sm text-slate-400">Loading your transactions…</td></tr> : visibleEntries.length ? visibleEntries.map((entry) => <tr key={entry.id} className="group transition hover:bg-slate-50/70"><td className="px-6 py-4"><div className="flex items-center gap-3"><span className={`grid h-9 w-9 place-items-center rounded-xl ${entry.kind === 'income' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-500'}`}><Icon className="h-4 w-4">{entry.kind === 'income' ? icons.arrow : icons.down}</Icon></span><div><p className="text-xs font-semibold text-slate-800">{entry.description || entry.category}</p><p className="mt-1 text-[10px] capitalize text-slate-400">{entry.kind}</p></div></div></td><td className="px-4 py-4 text-xs text-slate-500">{new Date(`${entry.entry_date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td><td className="px-4 py-4"><span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-medium text-slate-600">{entry.category}</span><span className="mt-1 block text-[10px] text-slate-400">{entry.account_name}</span></td><td className={`px-4 py-4 text-right text-xs font-bold ${entry.kind === 'income' ? 'text-emerald-600' : 'text-slate-800'}`}>{entry.kind === 'income' ? '+' : '−'}{money(entry.amount)}</td><td className="px-4 py-4"><button onClick={() => removeEntry(entry.id)} aria-label={`Delete ${entry.description || entry.category}`} className="rounded p-1 text-slate-300 opacity-0 transition hover:bg-rose-50 hover:text-rose-500 focus:opacity-100 group-hover:opacity-100"><Icon className="h-4 w-4">{icons.trash}</Icon></button></td></tr>) : <tr><td colSpan="5" className="px-6 py-14 text-center"><span className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-xl bg-slate-50 text-slate-400"><Icon>{icons.calendar}</Icon></span><p className="text-sm font-semibold text-slate-700">No transactions found</p><p className="mt-1 text-xs text-slate-400">Add income or an expense to get started.</p></td></tr>}</tbody></table></div>
        {!loading && visibleEntries.length > 0 && <div className="border-t border-slate-100 px-6 py-3 text-[11px] text-slate-400">Showing {visibleEntries.length} transaction{visibleEntries.length === 1 ? '' : 's'}</div>}
      </section>
      <footer className="mt-6 text-center text-[10px] text-slate-400">Pocket Ledger · Simple money management</footer>
    </main>

    {modal && <div className="fixed inset-0 z-20 grid place-items-center bg-slate-950/35 p-4 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModal(null); setEditingAccount(null) } }}><form onSubmit={saveEntry} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"><div className="mb-5 flex items-start justify-between"><div><p className="text-xs font-medium capitalize text-emerald-600">{modal === 'account' ? (editingAccount ? 'Edit account' : 'New account') : `New ${modal}`}</p><h2 className="mt-1 text-xl font-bold">{modal === 'account' ? (editingAccount ? 'Update account' : 'Add account') : `Add ${modal}`}</h2></div><button type="button" onClick={() => { setModal(null); setEditingAccount(null) }} className="rounded-lg px-2 text-xl text-slate-400 hover:bg-slate-100" aria-label="Close">×</button></div><div className="space-y-4">{modal === 'account' ? <><label className="block text-xs font-semibold text-slate-600">Account name<input name="name" required maxLength="80" defaultValue={editingAccount?.name || ''} placeholder="e.g. Savings account" className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500" /></label><label className="block text-xs font-semibold text-slate-600">Starting balance<div className="mt-1.5 flex items-center rounded-lg border border-slate-200 px-3 focus-within:border-emerald-500"><span className="text-slate-400">₹</span><input name="opening_balance" type="number" min="0" step="0.01" required defaultValue={editingAccount?.opening_balance ?? '0'} className="w-full bg-transparent px-2 py-2.5 text-sm outline-none" /></div><span className="mt-1 block text-[10px] font-normal text-slate-400">Balance in this account before recorded transactions.</span></label></> : <><label className="block text-xs font-semibold text-slate-600">Amount <span className="text-rose-500">*</span><div className="mt-1.5 flex items-center rounded-lg border border-slate-200 px-3 focus-within:border-emerald-500"><span className="text-slate-400">₹</span><input name="amount" type="number" min="0.01" step="0.01" required placeholder="0.00" className="w-full bg-transparent px-2 py-2.5 text-sm outline-none" /></div></label><label className="block text-xs font-semibold text-slate-600">Category <span className="text-rose-500">*</span><input name="category" required maxLength="80" placeholder={modal === 'income' ? 'e.g. Salary' : 'e.g. Groceries'} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500" /></label><label className="block text-xs font-semibold text-slate-600">Account <span className="text-rose-500">*</span><select name="account_id" required defaultValue={accounts[0]?.id || ''} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500">{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {money(account.balance)}</option>)}</select></label><label className="block text-xs font-semibold text-slate-600">Date <span className="text-rose-500">*</span><input name="entry_date" type="date" required defaultValue={today()} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500" /></label><label className="block text-xs font-semibold text-slate-600">Description <span className="font-normal text-slate-400">(optional)</span><input name="description" maxLength="240" placeholder="Add a note" className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500" /></label></>}</div><button disabled={saving || (modal !== 'account' && accounts.length === 0)} className="mt-6 w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold capitalize text-white transition hover:bg-emerald-700 disabled:opacity-60">{saving ? 'Saving…' : `Save ${modal === 'account' ? 'account' : modal}`}</button>{modal !== 'account' && accounts.length === 0 && <p className="mt-2 text-center text-xs text-rose-600">Add an account before recording transactions.</p>}</form></div>}
  </div>
}

function SummaryCard({ label, amount, icon, accent, note }) {
  const styles = { emerald: ['bg-emerald-50 text-emerald-600', 'text-slate-900'], blue: ['bg-blue-50 text-blue-600', 'text-slate-900'], rose: ['bg-rose-50 text-rose-500', 'text-slate-900'] }
  return <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,.025)]"><div className="flex items-start justify-between"><div><p className="text-xs font-medium text-slate-500">{label}</p><p className={`mt-3 text-2xl font-bold tracking-tight ${styles[accent][1]}`}>{money(amount)}</p></div><span className={`grid h-10 w-10 place-items-center rounded-xl ${styles[accent][0]}`}><Icon>{icon}</Icon></span></div><p className="mt-4 border-t border-slate-100 pt-3 text-[10px] text-slate-400">{note}</p></article>
}

function QuickAction({ type, onClick }) {
  const income = type === 'income'
  return <button onClick={onClick} className="group flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-5 py-4 text-left transition hover:border-emerald-200 hover:shadow-sm"><span className="flex items-center gap-3"><span className={`grid h-10 w-10 place-items-center rounded-xl ${income ? 'bg-blue-50 text-blue-600' : 'bg-rose-50 text-rose-500'}`}><Icon>{income ? icons.arrow : icons.down}</Icon></span><span><span className="block text-xs font-bold text-slate-800">Add {type}</span><span className="mt-1 block text-[10px] text-slate-400">Record a {type} transaction</span></span></span><span className="grid h-8 w-8 place-items-center rounded-lg text-slate-300 transition group-hover:bg-emerald-50 group-hover:text-emerald-600"><Icon className="h-4 w-4">{icons.plus}</Icon></span></button>
}
