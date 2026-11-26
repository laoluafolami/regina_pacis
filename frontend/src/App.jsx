import { useCallback, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

const pageVariants = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
}

const cardVariant = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0 },
}

const motionReduce = { duration: 0, ease: 'linear' }

function Stagger({ className, children }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } } }}
    >
      {children}
    </motion.div>
  )
}

function FadeIn({ children, delay = 0, y = 14 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
      style={{ willChange: 'transform, opacity' }}
    >
      {children}
    </motion.div>
  )
}

const PAGES = {
  parishioner: [
    ['home', 'Home'],
    ['needs', 'Needs'],
    ['give', 'Give'],
    ['partners', 'Partners'],
    ['pledge', 'Pledge'],
    ['giving', 'My giving'],
    ['groups', 'Groups'],
    ['matching', 'Matching'],
    ['inkind', 'Offer support'],
    ['invite', 'Invite'],
  ],
  leader: [
    ['leader', 'My group'],
    ['needs', 'Needs'],
    ['matching', 'Matching'],
  ],
  admin: [
    ['desk', 'Fund desk'],
    ['campaigns', 'Campaigns'],
    ['partnersAdmin', 'Partners'],
    ['groupsAdmin', 'Groups'],
    ['matchingAdmin', 'Matching'],
    ['inkindAdmin', 'In-kind'],
  ],
}

function naira(n) {
  const v = Number(n) || 0
  return `NGN ${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function stamp(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function dayKey(iso) {
  const d = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function dayHeading(key) {
  const today = dayKey(new Date())
  const yest = dayKey(new Date(Date.now() - 86400000))
  if (key === today) return 'Today'
  if (key === yest) return 'Yesterday'
  const d = new Date(`${key}T12:00:00`)
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function timeLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'RP'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function csvCell(v) {
  const s = String(v ?? '')
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function exportLedgerCsv(rows) {
  const header = ['Date', 'Time', 'Who', 'What', 'Amount', 'Status']
  const lines = [header.join(',')]
  for (const r of rows) {
    const d = new Date(r.at)
    lines.push([
      csvCell(d.toLocaleDateString('en-GB')),
      csvCell(timeLabel(r.at)),
      csvCell(r.who),
      csvCell(r.sentence),
      csvCell(r.amount ? naira(r.amount) : ''),
      csvCell(r.statusLabel || ''),
    ].join(','))
  }
  const blob = new Blob([`${lines.join('\n')}\n`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'regina-pacis-parish-ledger.csv'
  a.click()
  URL.revokeObjectURL(url)
}

const ACTIVITY_CHIPS = [
  ['all', 'All'],
  ['gifts', 'Gifts'],
  ['pledges', 'Pledges'],
  ['partners', 'Partners'],
  ['inkind', 'In-kind'],
  ['approvals', 'Approvals'],
]

const ADMIN_HEAD = {
  desk: {
    kicker: 'Parish Admin · Fund desk',
    title: 'Parish ledger',
    lede: 'Every gift, pledge, partnership, and in-kind offer — newest first.',
  },
  campaigns: {
    kicker: 'Parish Admin · Campaigns',
    title: 'Needs and stages of the house',
    lede: 'Open a construction need, set its cost, and parishioners can give toward it at once.',
  },
  partnersAdmin: {
    kicker: 'Parish Admin · Partners',
    title: 'Monthly Building Partners',
    lede: 'Remind-me partners are reached by WhatsApp or email. Automatic partners have consented to a monthly debit.',
  },
  groupsAdmin: {
    kicker: 'Parish Admin · Groups',
    title: 'Societies and families',
    lede: 'Approve a society or family campaign so members can give together toward the new church.',
  },
  matchingAdmin: {
    kicker: 'Parish Admin · Matching',
    title: 'A gift that doubles another',
    lede: 'Open a window and a benefactor doubles what comes in, up to the cap.',
  },
  inkindAdmin: {
    kicker: 'Parish Admin · In-kind',
    title: 'Materials and hands',
    lede: 'Cement, haulage, drawings, or labour. Accept what the building committee can use.',
  },
}

function campaignName(campaigns, id) {
  if (!id) return 'the building fund'
  return campaigns.find((c) => c.id === id)?.name || 'the building fund'
}

function buildActivity(state) {
  const campaigns = state?.campaigns || []
  const events = []
  for (const g of state?.gifts || []) {
    const toward = campaignName(campaigns, g.campaignId)
    const verb = g.fromType === 'society' ? 'laid a society gift' : 'laid a gift'
    events.push({
      id: g.id,
      kind: 'gifts',
      chips: ['gifts'],
      at: g.createdAt,
      who: g.giverName,
      amount: g.amount,
      status: 'open',
      statusLabel: g.fromType || 'gift',
      sentence: `${g.giverName} ${verb} of ${naira(g.amount)} toward ${toward}.`,
    })
  }
  for (const p of state?.pledges || []) {
    const done = Number(p.fulfilled) >= Number(p.amount)
    events.push({
      id: p.id,
      kind: 'pledges',
      chips: ['pledges'],
      at: p.createdAt,
      who: p.giverName,
      amount: p.amount,
      status: done ? 'completed' : 'pending',
      statusLabel: done ? 'fulfilled' : 'outstanding',
      sentence: `${p.giverName} pledged ${naira(p.amount)}.`,
    })
  }
  for (const p of state?.partners || []) {
    events.push({
      id: `${p.id}-join`,
      kind: 'partners',
      chips: ['partners'],
      at: p.createdAt,
      who: p.giverName,
      amount: p.amount,
      status: p.consent === 'automatic' ? 'automatic' : 'remind',
      statusLabel: p.consent === 'automatic' ? 'automatic' : 'remind me',
      sentence: `${p.giverName} joined the Monthly Building Partners at ${naira(p.amount)} each month.`,
    })
    if (p.lastRemindedAt) {
      events.push({
        id: `${p.id}-remind`,
        kind: 'partners',
        chips: ['partners'],
        at: p.lastRemindedAt,
        who: p.giverName,
        amount: 0,
        status: 'remind',
        statusLabel: 'reminded',
        sentence: `${p.giverName} was sent a reminder for the monthly partnership.`,
      })
    }
    if (p.lastCollectedAt) {
      events.push({
        id: `${p.id}-collect`,
        kind: 'partners',
        chips: ['partners'],
        at: p.lastCollectedAt,
        who: p.giverName,
        amount: p.amount,
        status: 'accepted',
        statusLabel: 'collected',
        sentence: `This month’s gift was entered for ${p.giverName}.`,
      })
    }
  }
  for (const o of state?.inkind || []) {
    events.push({
      id: o.id,
      kind: 'inkind',
      chips: ['inkind', 'approvals'],
      at: o.createdAt,
      who: o.offererName,
      amount: o.estimatedValue,
      status: o.status,
      statusLabel: o.status,
      sentence: `${o.offererName} offered ${o.description}.`,
    })
  }
  return events
    .filter((e) => e.at)
    .sort((a, b) => (a.at < b.at ? 1 : -1))
}

function inRange(iso, range) {
  if (range === 'all') return true
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return false
  const days = range === '7' ? 7 : 30
  return t >= Date.now() - days * 86400000
}

function parseMoney(value) {
  if (value === '' || value === null || value === undefined) return 0
  const n = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}

function formatMoneyInput(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return ''
  return v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function MoneyField({ value, onChange, placeholder }) {
  const [text, setText] = useState(() => (value === '' || value === null || value === undefined ? '' : formatMoneyInput(value)))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) {
      if (value === '' || value === null || value === undefined) setText('')
      else setText(formatMoneyInput(value))
    }
  }, [value, focused])

  return (
    <input
      className="amount-input"
      inputMode="decimal"
      placeholder={placeholder || '0.00'}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value.replace(/[^\d.,]/g, '')
        setText(next)
        onChange(parseMoney(next))
      }}
      onBlur={() => {
        setFocused(false)
        const n = parseMoney(text)
        setText(text.trim() === '' ? '' : formatMoneyInput(n))
        onChange(n)
      }}
    />
  )
}

function pct(raised, cost) {
  if (!cost) return 0
  return Math.min(100, Math.round((Number(raised) / Number(cost)) * 1000) / 10)
}

function Rose({ className }) {
  return (
    <svg className={className} viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="90" fill="none" stroke="#e0c57a" strokeWidth="1.2" />
      <circle cx="100" cy="100" r="58" fill="none" stroke="#e0c57a" strokeWidth="1.2" />
      <circle cx="100" cy="100" r="18" fill="none" stroke="#fbf7ef" strokeWidth="1.4" />
      {Array.from({ length: 12 }).map((_, i) => {
        const a = (i * Math.PI) / 6
        return (
          <line
            key={i}
            x1="100"
            y1="100"
            x2={100 + Math.cos(a) * 90}
            y2={100 + Math.sin(a) * 90}
            stroke="#e0c57a"
            strokeWidth="0.8"
          />
        )
      })}
    </svg>
  )
}

const CHURCH_PHOTOS = {
  foundation: { src: '/church/foundation.jpg', alt: 'Proposed church and grounds at Sango Tedo' },
  roofing: { src: '/church/roofing.jpg', alt: 'Afternoon view of the proposed church roof and nave' },
  windows: { src: '/church/windows.jpg', alt: 'Night rendering of stained-glass windows' },
  flooring: { src: '/church/flooring.jpg', alt: 'Front approach to the proposed church' },
  electrical: { src: '/church/electrical.jpg', alt: 'Night rendering with the facade lit' },
  pews: { src: '/church/pews.jpg', alt: 'Long nave of the proposed church' },
  sanctuary: { src: '/church/sanctuary.jpg', alt: 'Main facade, rose window, and grotto' },
  hero: { src: '/church/sanctuary.jpg', alt: 'Proposed Regina Pacis Catholic Church' },
}

function NeedPicture({ kind, src, name }) {
  const uploaded = src && (src.startsWith('/uploads/') || src.startsWith('data:image/') || src.startsWith('http'))
  const photo = uploaded
    ? { src, alt: name || 'Picture of this campaign' }
    : CHURCH_PHOTOS[kind] || CHURCH_PHOTOS.foundation
  return (
    <div className="mosaic">
      <img src={photo.src} alt={photo.alt} />
    </div>
  )
}

function Crest() {
  return <img className="crest" src="/logo.png" alt="Regina Pacis Catholic Church" />
}

function methodLabel(id) {
  if (id === 'transfer') return 'bank transfer'
  if (id === 'ussd') return 'USSD'
  return 'card'
}

function statusClass(status) {
  if (status === 'paused' || status === 'declined') return 'paused'
  if (status === 'completed' || status === 'accepted' || status === 'automatic' || status === 'active') {
    if (status === 'automatic') return 'automatic'
    if (status === 'accepted') return 'accepted'
    if (status === 'active') return 'active'
    return 'completed'
  }
  if (status === 'pending') return 'pending'
  if (status === 'approved') return 'approved'
  if (status === 'reminders' || status === 'remind me' || status === 'remind') return 'remind'
  return 'open'
}

function barFillClass(status) {
  if (status === 'paused' || status === 'declined') return 'fill-rose'
  if (status === 'completed' || status === 'accepted' || status === 'automatic' || status === 'active' || status === 'pending') return 'fill-gold'
  return 'fill-green'
}

function StatusPill({ status, label }) {
  return <span className={`pill ${statusClass(status)}`}>{label || status}</span>
}

function ProgressBar({ raised, cost, status, light = true }) {
  return (
    <div className={`bar ${light ? 'light' : ''} ${barFillClass(status)}`}>
      <span style={{ width: `${pct(raised, cost)}%` }} />
    </div>
  )
}

function ActionIcon({ name }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round' }
  if (name === 'edit') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 20h4l11-11-4-4L4 16v4z" {...common} />
        <path d="M13 7l4 4" {...common} />
      </svg>
    )
  }
  if (name === 'pause') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="6" y="5" width="4" height="14" rx="1" {...common} />
        <rect x="14" y="5" width="4" height="14" rx="1" {...common} />
      </svg>
    )
  }
  if (name === 'approve' || name === 'accept') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8" {...common} />
        <path d="M8 12.5l2.6 2.6L16.5 9" {...common} />
      </svg>
    )
  }
  if (name === 'open') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12h14M13 6l6 6-6 6" {...common} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" {...common} />
      <path d="M9 9l6 6M15 9l-6 6" {...common} />
    </svg>
  )
}

function ActionBtn({ kind, children, ...props }) {
  return (
    <button type="button" className={`act act-${kind}`} {...props}>
      <span className="act-ico"><ActionIcon name={kind} /></span>
      <span>{children}</span>
    </button>
  )
}

function VestryIcon({ name }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: '1.7', strokeLinecap: 'round', strokeLinejoin: 'round' }
  if (name === 'desk') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="14" rx="2" {...common} />
        <path d="M3 10h18" {...common} />
      </svg>
    )
  }
  if (name === 'campaigns') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 20V8l8-4 8 4v12" {...common} />
        <path d="M9 20v-6h6v6" {...common} />
      </svg>
    )
  }
  if (name === 'partnersAdmin') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="9" cy="8" r="3" {...common} />
        <path d="M3.5 19a5.5 5.5 0 0 1 11 0" {...common} />
        <circle cx="17" cy="9" r="2.4" {...common} />
        <path d="M16 19a4.5 4.5 0 0 1 5-4.4" {...common} />
      </svg>
    )
  }
  if (name === 'groupsAdmin') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="8" cy="8" r="2.5" {...common} />
        <circle cx="16" cy="8" r="2.5" {...common} />
        <circle cx="12" cy="14.5" r="2.5" {...common} />
        <path d="M4 19.5a4 4 0 0 1 8 0M12 19.5a4 4 0 0 1 8 0" {...common} />
      </svg>
    )
  }
  if (name === 'matchingAdmin') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 12h10M12 7v10" {...common} />
        <circle cx="12" cy="12" r="8" {...common} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 18V8l4 3 4-5 4 5 4-3v10H4z" {...common} />
    </svg>
  )
}

function GiftRing({ percent, count }) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0))
  const r = 54
  const c = 2 * Math.PI * r
  const dash = (p / 100) * c
  return (
    <div className="gift-ring" aria-hidden="true">
      <svg viewBox="0 0 140 140">
        <circle cx="70" cy="70" r={r} fill="none" stroke="rgba(18,32,24,0.08)" strokeWidth="10" />
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          stroke="#c4a35a"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
        />
      </svg>
      <div className="gift-ring-label">
        <strong>{count}</strong>
        <span>gifts this season</span>
      </div>
    </div>
  )
}

function groupActivity(rows) {
  const groups = []
  for (const row of rows) {
    const key = dayKey(row.at)
    const last = groups[groups.length - 1]
    if (!last || last.key !== key) groups.push({ key, rows: [row] })
    else last.rows.push(row)
  }
  return groups
}

function ActivityLog({ events }) {
  const [chip, setChip] = useState('all')
  const [query, setQuery] = useState('')
  const [range, setRange] = useState('30')
  const ranged = events.filter((e) => inRange(e.at, range))
  const counts = ACTIVITY_CHIPS.reduce((acc, [id]) => {
    acc[id] = id === 'all' ? ranged.length : ranged.filter((e) => e.chips.includes(id)).length
    return acc
  }, {})
  const q = query.trim().toLowerCase()
  const filtered = ranged.filter((e) => {
    if (chip !== 'all' && !e.chips.includes(chip)) return false
    if (!q) return true
    return `${e.who} ${e.sentence}`.toLowerCase().includes(q)
  })
  const grouped = groupActivity(filtered)
  return (
    <>
      <div className="activity-toolbar">
        <div className="activity-chips">
          {ACTIVITY_CHIPS.map(([id, label]) => (
            <button key={id} type="button" className={`activity-chip ${chip === id ? 'on' : ''}`} onClick={() => setChip(id)}>
              {label}
              <em>{counts[id] || 0}</em>
            </button>
          ))}
        </div>
        <div className="activity-tools">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this log"
            aria-label="Search this log"
          />
          <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Date range">
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="all">All</option>
          </select>
          <button type="button" className="btn quiet" onClick={() => exportLedgerCsv(filtered)} disabled={!filtered.length}>
            Export CSV
          </button>
        </div>
      </div>
      <section className="activity-panel">
        {filtered.length === 0 && <p className="muted" style={{ padding: 16 }}>No entries in this range.</p>}
        {grouped.map((g) => (
          <div key={g.key}>
            <div className="activity-day">{dayHeading(g.key)}</div>
            {g.rows.map((row, i) => (
              <div className={`activity-row ${g.key === grouped[0].key && i === 0 ? 'fresh' : ''}`} key={row.id}>
                <div className="activity-time">{timeLabel(row.at)}</div>
                <div className="activity-avatar">{initials(row.who)}</div>
                <div className="activity-copy">
                  {g.key === grouped[0].key && i === 0 && <span className="fresh-dot" />}
                  <strong>{row.who}</strong>
                  <p>{row.sentence}</p>
                </div>
                <div className="activity-meta">
                  {row.amount ? <div className="money">{naira(row.amount)}</div> : null}
                  <StatusPill status={row.status} label={row.statusLabel} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </section>
    </>
  )
}

function DeskAside({ fund, campaigns, busy, onSaveGoal }) {
  const [goal, setGoal] = useState(fund.parish.goal)
  useEffect(() => {
    setGoal(fund.parish.goal)
  }, [fund.parish.goal])
  const p = pct(fund.cashRaised, fund.parish.goal)
  return (
    <>
      <div className="thermo paper">
        <div className="thermo-top">
          <div>Raised<br /><strong>{naira(fund.cashRaised)}</strong></div>
          <div style={{ textAlign: 'right' }}>Goal<br /><strong>{naira(fund.parish.goal)}</strong></div>
        </div>
        <div className="bar light fill-gold"><span style={{ width: `${p}%` }} /></div>
        <div className="thermo-top">
          <span>{p}% of the parish goal</span>
          <span>{fund.giftCount} gifts this season</span>
        </div>
      </div>
      <div className="vestry-card">
        <div className="meta">This season</div>
        <GiftRing percent={p} count={fund.giftCount} />
      </div>
      <div className="vestry-card">
        <div className="meta">The books</div>
        <h3>At a glance</h3>
        <div className="aside-kpi"><span className="muted">Monthly partners</span><div className="money">{fund.partnerCount}</div></div>
        <div className="aside-kpi"><span className="muted">Expected / month</span><div className="money">{naira(fund.monthlyProjected)}</div></div>
        <div className="aside-kpi"><span className="muted">Pledges outstanding</span><div className="money">{naira(fund.pledgesOutstanding)}</div></div>
        <div className="aside-kpi"><span className="muted">Match remaining</span><div className="money">{naira(fund.matchRemaining)}</div></div>
        <div className="aside-kpi"><span className="muted">In-kind accepted</span><div className="money">{naira(fund.inkindAccepted)}</div></div>
      </div>
      <div className="vestry-card">
        <div className="meta">Needs</div>
        <h3>Campaign progress</h3>
        {campaigns.map((c) => (
          <div key={c.id} style={{ marginBottom: 12 }}>
            <div className="need-head">
              <strong>{c.name}</strong>
              <StatusPill status={c.status} />
            </div>
            <ProgressBar raised={c.raised} cost={c.cost} status={c.status} />
            <div className="muted">{naira(c.raised)} / {naira(c.cost)}</div>
          </div>
        ))}
      </div>
      <section className="vestry-card">
        <div className="meta">Overall campaign</div>
        <h3>Building-fund goal</h3>
        <p className="muted">This figure is the thermometer on every parishioner page.</p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            onSaveGoal(parseMoney(goal))
          }}
        >
          <label className="amount-focus">
            Goal (NGN)
            <MoneyField value={goal} onChange={setGoal} />
          </label>
          <button className="btn ink" disabled={busy}>Save goal</button>
        </form>
      </section>
    </>
  )
}

function CampaignsAside({ campaigns }) {
  const open = campaigns.filter((c) => c.status === 'open').length
  const paused = campaigns.filter((c) => c.status === 'paused').length
  const done = campaigns.filter((c) => c.status === 'completed').length
  const raised = campaigns.reduce((s, c) => s + Number(c.raised || 0), 0)
  return (
    <div className="vestry-card">
      <div className="meta">Campaigns</div>
      <h3>At a glance</h3>
      <div className="aside-kpi"><span className="muted">Open</span><div className="money">{open}</div></div>
      <div className="aside-kpi"><span className="muted">Paused</span><div className="money">{paused}</div></div>
      <div className="aside-kpi"><span className="muted">Completed</span><div className="money">{done}</div></div>
      <div className="aside-kpi"><span className="muted">Raised across needs</span><div className="money">{naira(raised)}</div></div>
    </div>
  )
}

function PartnersAside({ partners, fund }) {
  const list = partners || []
  const auto = list.filter((p) => p.consent === 'automatic')
  const remind = list.filter((p) => p.consent !== 'automatic')
  return (
    <div className="vestry-card">
      <div className="meta">Partners</div>
      <h3>At a glance</h3>
      <div className="aside-kpi"><span className="muted">Partners</span><div className="money">{list.length}</div></div>
      <div className="aside-kpi"><span className="muted">Expected each month</span><div className="money">{naira(fund.monthlyProjected)}</div></div>
      <div className="aside-kpi"><span className="muted">Automatic debit</span><div className="money">{auto.length}</div></div>
      <div className="aside-kpi"><span className="muted">Remind only</span><div className="money">{remind.length}</div></div>
    </div>
  )
}

function GroupsAside({ groups }) {
  const approved = groups.filter((g) => g.status === 'approved').length
  const pending = groups.filter((g) => g.status === 'pending').length
  const paused = groups.filter((g) => g.status === 'paused').length
  const raised = groups.reduce((s, g) => s + Number(g.raised || 0), 0)
  return (
    <div className="vestry-card">
      <div className="meta">Groups</div>
      <h3>At a glance</h3>
      <div className="aside-kpi"><span className="muted">Approved</span><div className="money">{approved}</div></div>
      <div className="aside-kpi"><span className="muted">Pending</span><div className="money">{pending}</div></div>
      <div className="aside-kpi"><span className="muted">Paused</span><div className="money">{paused}</div></div>
      <div className="aside-kpi"><span className="muted">Raised together</span><div className="money">{naira(raised)}</div></div>
    </div>
  )
}

function MatchingAside({ matching, fund }) {
  const openWindow = (matching || []).find((m) => m.status === 'active') || (matching || [])[0]
  return (
    <div className="vestry-card">
      <div className="meta">Matching</div>
      <h3>At a glance</h3>
      <div className="aside-kpi"><span className="muted">Match remaining</span><div className="money">{naira(fund.matchRemaining)}</div></div>
      {openWindow && (
        <>
          <div className="aside-kpi"><span className="muted">Matched</span><div className="money">{naira(openWindow.matched)}</div></div>
          <div className="aside-kpi"><span className="muted">Cap</span><div className="money">{naira(openWindow.cap)}</div></div>
          <ProgressBar raised={openWindow.matched} cost={openWindow.cap} status="active" />
        </>
      )}
    </div>
  )
}

function InKindAside({ offers, fund }) {
  const pending = (offers || []).filter((o) => o.status === 'pending').length
  return (
    <div className="vestry-card">
      <div className="meta">In-kind</div>
      <h3>At a glance</h3>
      <div className="aside-kpi"><span className="muted">Accepted</span><div className="money">{naira(fund.inkindAccepted)}</div></div>
      <div className="aside-kpi"><span className="muted">Pending review</span><div className="money">{pending}</div></div>
    </div>
  )
}

function CampaignThumb({ campaign }) {
  const uploaded = campaign.photoUrl && (campaign.photoUrl.startsWith('/uploads/') || campaign.photoUrl.startsWith('data:image/') || campaign.photoUrl.startsWith('http'))
  const src = uploaded ? campaign.photoUrl : (CHURCH_PHOTOS[campaign.photo] || CHURCH_PHOTOS.foundation).src
  return (
    <div className="thumb">
      <img src={src} alt="" />
    </div>
  )
}

function PaymentSheet({ open, amount, title, subtitle, busy, onClose, onPay }) {
  const [method, setMethod] = useState('card')
  const [phase, setPhase] = useState('form')
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    if (open) {
      setPhase('form')
      setLocalError('')
    }
  }, [open])

  if (!open) return null

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.1, delayChildren: 0.15 }
    }
  }

  const item = {
    hidden: { opacity: 0, y: 18 },
    show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 20 } }
  }

  const amountPop = {
    hidden: { opacity: 0, y: 18, scale: 0.9 },
    show: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 320, damping: 18 } }
  }

  async function submit() {
    if (!(Number(amount) > 0)) {
      setLocalError('Please enter an amount greater than zero.')
      return
    }
    setLocalError('')
    setPhase('wait')
    try {
      const init = await api('/api/paystack/initialize', {
        method: 'POST',
        body: JSON.stringify({ amount, paymentMethod: method }),
      })
      const reference = await new Promise((resolve, reject) => {
        if (!window.PaystackPop) {
          reject(new Error('Could not open the offertory. Please refresh and try again.'))
          return
        }
        const popup = new window.PaystackPop()
        popup.resumeTransaction(init.accessCode, {
          onSuccess: (tranx) => resolve(tranx.reference || init.reference),
          onCancel: () => reject(new Error('The offertory was not completed.')),
          onError: (err) => reject(new Error(err?.message || 'Could not complete this offertory. Please try again.')),
        })
      })
      const verified = await api('/api/paystack/verify', {
        method: 'POST',
        body: JSON.stringify({ reference }),
      })
      await onPay(method, { paystackRef: reference, amount: verified.amount })
      setPhase('done')
    } catch (err) {
      setPhase('form')
      setLocalError(err.message || 'Could not record this gift. Please try again.')
    }
  }

  return (
    <motion.div
      className="pay-veil"
      onClick={onClose}
      role="presentation"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        className="pay-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        initial={{ y: '100%', scale: 0.95 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: '100%', scale: 0.95 }}
        transition={{ type: 'spring', stiffness: 280, damping: 24 }}
      >
        <motion.div variants={container} initial="hidden" animate="show">
          <motion.div variants={item} className="pay-head">
            <div>
              <div className="eyebrow">Parish offertory</div>
              <div className="meta">{title}</div>
            </div>
            <button className="btn quiet" type="button" onClick={onClose}>Close</button>
          </motion.div>

          <motion.div variants={amountPop} className="pay-amount" style={{ willChange: 'transform, opacity' }}>{naira(amount)}</motion.div>

          {phase === 'done' ? (
            <motion.div variants={item}>
              <p className="muted">This gift has been received into the building fund.</p>
              <p className="ok">Received with thanks. It is entered in the parish books.</p>
              <button className="btn ink" type="button" onClick={onClose}>Return to the parish</button>
            </motion.div>
          ) : (
            <>
              <motion.p variants={item} className="muted">{subtitle}</motion.p>
              <motion.div variants={item} className="methods">
                {[
                  ['card', 'Card', 'Visa / Verve / Mastercard'],
                  ['transfer', 'Transfer', 'Parish building account'],
                  ['ussd', 'USSD', 'Bank USSD'],
                ].map(([id, label, hint]) => (
                  <button
                    key={id}
                    type="button"
                    className={`method ${method === id ? 'on' : ''}`}
                    onClick={() => setMethod(id)}
                  >
                    <strong>{label}</strong>
                    {hint}
                  </button>
                ))}
              </motion.div>

              {method === 'card' && (
                <motion.div variants={item} className="card-face">
                  <div className="meta">Regina Pacis · Offertory</div>
                  <div className="card-pan">PAY WITH CARD</div>
                  <div className="card-row">
                    <span>Visa · Verve · Mastercard</span>
                    <span>Paystack</span>
                  </div>
                </motion.div>
              )}
              {method === 'transfer' && (
                <motion.div variants={item} className="card">
                  <div className="meta">Bank transfer</div>
                  <p className="muted">Paystack will show a parish account and the amount. Transfer from your bank, then wait for confirmation.</p>
                </motion.div>
              )}
              {method === 'ussd' && (
                <motion.div variants={item} className="card">
                  <div className="meta">USSD</div>
                  <p className="muted">Paystack will give a short code for your bank. Dial it from the phone that holds the account.</p>
                </motion.div>
              )}

              {localError && <motion.p variants={item} className="error">{localError}</motion.p>}

              <motion.div variants={item} className="row" style={{ marginTop: 12 }}>
                <button className="btn ink pay-btn" type="button" disabled={busy || phase === 'wait'} onClick={submit}>
                  {phase === 'wait' ? (
                    <span className="pay-btn-loading">
                      <motion.span animate={{ rotate: 360 }} transition={{ repeat: Infinity, ease: 'linear', duration: 1 }} className="spin-small" />
                      Opening…
                    </span>
                  ) : `Pay ${naira(amount)} by ${methodLabel(method)}`}
                </button>
              </motion.div>
              <motion.p variants={item} className="muted">Regina Pacis Building Fund · Queen of Peace</motion.p>
            </>
          )}
        </motion.div>
      </motion.div>
    </motion.div>
  )
}

async function api(path, options) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Could not complete that request. Please try again.')
  return data
}

export default function App() {
  const [mode, setMode] = useState('parishioner')
  const [page, setPage] = useState('home')
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [selectedCampaign, setSelectedCampaign] = useState(null)
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [editingCampaign, setEditingCampaign] = useState(null)
  const [checkout, setCheckout] = useState(null)
  const [drawer, setDrawer] = useState(false)

  const load = useCallback(async () => {
    try {
      const data = await api('/api/state')
      setState(data)
      setError('')
    } catch (err) {
      setError(err.message || 'Could not reach the parish desk.')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const allowed = PAGES[mode].map((p) => p[0])
    if (!allowed.includes(page)) setPage(allowed[0])
    setDrawer(false)
  }, [mode, page])

  const fund = state?.fund
  const campaigns = state?.campaigns || []
  const groups = state?.groups || []
  const gifts = state?.gifts || []
  const openCampaigns = campaigns.filter((c) => c.status === 'open')
  const approvedGroups = groups.filter((g) => g.status === 'approved')
  const leaderGroup = groups.find((g) => g.id === fund?.demoLeaderGroupId) || approvedGroups[0]
  const myPledges = (state?.pledges || []).filter((p) => p.personId === fund?.demoParishioner?.id)
  const myPartners = (state?.partners || []).filter((p) => p.personId === fund?.demoParishioner?.id)
  const myGifts = gifts.filter((g) => g.personId === fund?.demoParishioner?.id)
  const activeMatch = fund?.activeMatch
  const featured = campaigns.slice(0, 3)

  function go(next, extras = {}) {
    setNotice('')
    setError('')
    setDrawer(false)
    if (extras.campaign) setSelectedCampaign(extras.campaign)
    if (extras.group) setSelectedGroup(extras.group)
    setPage(next)
  }

  async function run(fn, success) {
    setBusy(true)
    setError('')
    try {
      await fn()
      await load()
      if (success) setNotice(success)
    } catch (err) {
      setError(err.message)
      throw err
    } finally {
      setBusy(false)
    }
  }

  async function act(fn, success) {
    try {
      await run(fn, success)
    } catch {
      /* error already shown */
    }
  }

  function openPay(draft) {
    setError('')
    setNotice('')
    setCheckout(draft)
  }

  async function completePay(method, extras = {}) {
    if (!checkout) return
    const paid = extras.amount || checkout.amount
    const extra = { paymentMethod: method, paystackRef: extras.paystackRef }
    if (checkout.kind === 'gift') {
      await run(
        () => api('/api/gifts', { method: 'POST', body: JSON.stringify({ ...checkout.body, amount: paid, ...extra }) }),
        'Gift recorded. The parish books have been updated.',
      )
    } else if (checkout.kind === 'pledge') {
      await run(
        () => api('/api/pledges', { method: 'POST', body: JSON.stringify({ ...checkout.body, amount: paid, ...extra }) }),
        checkout.body.plan === 'now'
          ? 'Pledge received and the first gift has been booked.'
          : 'Your pledge has been received with thanks.',
      )
    } else if (checkout.kind === 'fulfil') {
      await run(
        () => api(`/api/pledges/${checkout.pledgeId}/fulfil`, { method: 'POST', body: JSON.stringify({ amount: paid, ...extra }) }),
        'Instalment recorded.',
      )
    }
  }

  if (!state) {
    return (
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <Crest />
            <div className="brand-text">
              <div className="brand-kicker">Catholic Church</div>
              <div className="brand-name">Regina Pacis</div>
            </div>
          </div>
        </header>
        <main>
          <p className="muted">{error || 'Opening the parish books…'}</p>
        </main>
      </div>
    )
  }

  const admin = mode === 'admin'
  const head = ADMIN_HEAD[page]
  const activity = admin ? buildActivity(state) : []

  const screens = (
        <>
        {page === 'home' && (
          <Home
            fund={fund}
            featured={featured}
            activeMatch={activeMatch}
            go={go}
          />
        )}
        {page === 'needs' && (
          <Needs campaigns={campaigns} go={go} mode={mode} />
        )}
        {page === 'give' && (
          <Give
            campaigns={openCampaigns}
            groups={approvedGroups}
            selectedCampaign={selectedCampaign}
            selectedGroup={selectedGroup}
            activeMatch={activeMatch}
            onGive={(body) =>
              openPay({
                kind: 'gift',
                amount: body.amount,
                title: 'Give toward the new church',
                subtitle: 'Choose how this offertory should be received.',
                body,
              })
            }
          />
        )}
        {page === 'partners' && (
          <Partners
            mine={myPartners[0]}
            busy={busy}
            onSave={(body) =>
              act(
                () => api('/api/partners', { method: 'POST', body: JSON.stringify(body) }),
                'You are listed among the Monthly Building Partners.',
              )
            }
          />
        )}
        {page === 'pledge' && (
          <PledgeForm
            campaigns={openCampaigns}
            selectedCampaign={selectedCampaign}
            busy={busy}
            onSave={(body) => {
              if (body.plan === 'now') {
                openPay({
                  kind: 'pledge',
                  amount: body.amount,
                  title: 'Fulfil this pledge now',
                  subtitle: 'Pay the pledged amount through the parish offertory.',
                  body,
                })
              } else {
                act(
                  () => api('/api/pledges', { method: 'POST', body: JSON.stringify(body) }),
                  'Your pledge has been received with thanks.',
                )
              }
            }}
          />
        )}
        {page === 'giving' && (
          <MyGiving
            person={fund.demoParishioner}
            gifts={myGifts}
            pledges={myPledges}
            partners={myPartners}
            campaigns={campaigns}
            busy={busy}
            onFulfil={(id, amount) =>
              openPay({
                kind: 'fulfil',
                amount,
                pledgeId: id,
                title: 'Pay an instalment',
                subtitle: 'This payment reduces what remains on your pledge.',
              })
            }
          />
        )}
        {page === 'groups' && (
          <Groups
            groups={approvedGroups}
            gifts={gifts}
            go={go}
            selectedGroup={selectedGroup}
            setSelectedGroup={setSelectedGroup}
          />
        )}
        {page === 'matching' && <Matching matching={state.matching} />}
        {page === 'inkind' && (
          <InKindForm
            busy={busy}
            onSave={(body) =>
              act(
                () => api('/api/inkind', { method: 'POST', body: JSON.stringify(body) }),
                'Offered to the building committee for review.',
              )
            }
          />
        )}
        {page === 'invite' && (
          <Invite
            campaigns={openCampaigns}
            groups={approvedGroups}
            selectedCampaign={selectedCampaign}
            busy={busy}
            onSample={(body) =>
              openPay({
                kind: 'gift',
                amount: body.amount,
                title: 'A gift from a shared link',
                subtitle: 'This is how a friend would complete the offertory.',
                body,
              })
            }
          />
        )}
        {page === 'leader' && leaderGroup && (
          <Leader
            group={leaderGroup}
            campaigns={openCampaigns}
            gifts={gifts.filter((g) => g.groupId === leaderGroup.id)}
            fund={fund}
            busy={busy}
            onUpdate={(update) =>
              act(
                () => api(`/api/groups/${leaderGroup.id}`, { method: 'PATCH', body: JSON.stringify({ update }) }),
                'Members will see this note on the group page.',
              )
            }
            onSocietyGive={(body) =>
              openPay({
                kind: 'gift',
                amount: body.amount,
                title: `Society gift · ${leaderGroup.name}`,
                subtitle: 'The society treasurer completes this offertory for the group.',
                body,
              })
            }
          />
        )}
        {page === 'desk' && <ActivityLog events={activity} />}
        {page === 'partnersAdmin' && (
          <AdminPartners
            partners={state.partners}
            busy={busy}
            onRemind={(id) =>
              act(
                () => api(`/api/partners/${id}/remind`, { method: 'POST', body: JSON.stringify({}) }),
                'Reminder marked as sent.',
              )
            }
            onCollect={(id) =>
              act(
                () => api(`/api/partners/${id}/collect`, { method: 'POST', body: JSON.stringify({}) }),
                'This month’s gift has been entered in the parish books.',
              )
            }
          />
        )}
        {page === 'campaigns' && (
          <AdminCampaigns
            campaigns={campaigns}
            editing={editingCampaign}
            setEditing={setEditingCampaign}
            busy={busy}
            onCreate={(body) =>
              act(
                () => api('/api/campaigns', { method: 'POST', body: JSON.stringify(body) }),
                'Campaign opened. Parishioners can give toward it now.',
              )
            }
            onPatch={(id, body, msg) =>
              act(
                () => api(`/api/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
                msg || 'Campaign updated.',
              )
            }
          />
        )}
        {page === 'groupsAdmin' && (
          <AdminGroups
            groups={groups}
            busy={busy}
            onCreate={(body) =>
              act(
                () => api('/api/groups', { method: 'POST', body: JSON.stringify(body) }),
                'Group campaign saved.',
              )
            }
            onPatch={(id, body, msg) =>
              act(
                () => api(`/api/groups/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
                msg || 'Group updated.',
              )
            }
          />
        )}
        {page === 'matchingAdmin' && (
          <AdminMatching
            matching={state.matching}
            busy={busy}
            onCreate={(body) =>
              act(
                () => api('/api/matching', { method: 'POST', body: JSON.stringify(body) }),
                'Matching window opened.',
              )
            }
          />
        )}
        {page === 'inkindAdmin' && (
          <AdminInKind
            offers={state.inkind}
            busy={busy}
            onPatch={(id, status) =>
              act(
                () => api(`/api/inkind/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
                status === 'accepted' ? 'Offer accepted.' : 'Offer declined.',
              )
            }
          />
        )}
        </>
  )

  return (
    <div className={`app ${admin ? 'admin-app' : ''}`}>
      <header className="topbar">
        <div className="brand">
          {admin && (
            <button type="button" className="vestry-menu" aria-label={drawer ? 'Close parish books' : 'Open parish books'} onClick={() => setDrawer((open) => !open)}>
              <span /><span /><span />
            </button>
          )}
          <Crest />
          <div className="brand-text">
            <div className="brand-kicker">Building Fund</div>
            <div className="brand-name">Regina Pacis</div>
          </div>
        </div>
        <div className="view-as">
          <span>View as</span>
          <div className="seg">
            {[
              ['parishioner', 'Parishioner'],
              ['leader', 'Group Leader'],
              ['admin', 'Parish Admin'],
            ].map(([id, label]) => (
              <button
                key={id}
                className={mode === id ? 'on' : ''}
                onClick={() => {
                  setMode(id)
                  setPage(PAGES[id][0][0])
                  setDrawer(false)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {!admin && (
      <nav className="nav">
        {PAGES[mode].map(([id, label]) => (
          <button key={id} className={page === id ? 'on' : ''} onClick={() => go(id)}>
            {label}
          </button>
        ))}
      </nav>
      )}

      {admin ? (
        <div className="vestry">
          {drawer && <button type="button" className="vestry-veil" aria-label="Close parish books" onClick={() => setDrawer(false)} />}
          <aside className={`vestry-side ${drawer ? 'open' : ''}`}>
            <div className="vestry-side-brand">
              <span>Building Fund</span>
              <strong>Vestry</strong>
            </div>
            <div className="vestry-section">Parish books</div>
            {PAGES.admin.map(([id, label]) => (
              <button key={id} type="button" className={`vestry-link ${page === id ? 'on' : ''}`} onClick={() => go(id)}>
                <VestryIcon name={id} />
                {label}
              </button>
            ))}
            <div className="vestry-side-foot">
              Regina Pacis Catholic Church
              <br />
              Queen of Peace
            </div>
          </aside>
          <div className="vestry-body">
            <aside className="vestry-aside">
              {page === 'desk' && (
                <DeskAside
                  fund={fund}
                  campaigns={campaigns}
                  busy={busy}
                  onSaveGoal={(goal) =>
                    act(
                      () => api('/api/fund', { method: 'PATCH', body: JSON.stringify({ goal }) }),
                      'The parish building-fund goal has been updated.',
                    )
                  }
                />
              )}
              {page === 'campaigns' && <CampaignsAside campaigns={campaigns} />}
              {page === 'partnersAdmin' && <PartnersAside partners={state.partners} fund={fund} />}
              {page === 'groupsAdmin' && <GroupsAside groups={groups} />}
              {page === 'matchingAdmin' && <MatchingAside matching={state.matching} fund={fund} />}
              {page === 'inkindAdmin' && <InKindAside offers={state.inkind} fund={fund} />}
            </aside>
            <main className="vestry-main">
              {(error || notice) && (
                <div className="notice vestry-notice" style={notice && !error ? { background: 'rgba(42,74,56,0.1)', color: '#2a4a38' } : undefined}>
                  {error || notice}
                </div>
              )}
              {head && (
                <header className="vestry-head">
                  <div className="eyebrow">{head.kicker}</div>
                  <h1>{head.title}</h1>
                  <p className="muted">{head.lede}</p>
                </header>
              )}
              <AnimatePresence mode="wait">
                <motion.div
                  key={page}
                  variants={pageVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  style={{ willChange: 'transform, opacity' }}
                >
                  {screens}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </div>
      ) : (
        <>
      {(error || notice) && (
        <div className="notice" style={notice && !error ? { background: 'rgba(42,74,56,0.1)', color: '#2a4a38' } : undefined}>
          {error || notice}
        </div>
      )}
      <main>
        <AnimatePresence mode="wait">
          <motion.div
            key={page}
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            style={{ willChange: 'transform, opacity' }}
          >
            {screens}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="footer">
        Regina Pacis Catholic Church · Queen of Peace
        <br />
        A house of prayer for this generation and the next
      </footer>
        </>
      )}

      <AnimatePresence>
        <PaymentSheet
          key="payment"
          open={Boolean(checkout)}
          amount={checkout?.amount}
          title={checkout?.title}
          subtitle={checkout?.subtitle}
          busy={busy}
          onClose={() => setCheckout(null)}
          onPay={completePay}
        />
      </AnimatePresence>
    </div>
  )
}

function Home({ fund, featured, activeMatch, go }) {
  const p = pct(fund.cashRaised, fund.parish.goal)
  return (
    <>
      <section className="hero">
        <motion.div
          className="rose"
          animate={{ rotate: [0, 8, 0, -8, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          style={{ willChange: 'transform' }}
        >
          <Rose className="rose-svg" />
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
        >
          <div className="eyebrow">{fund.parish.patron} · Sango Tedo</div>
          <h1>Help us build Regina Pacis.</h1>
          <p className="lede">{fund.parish.tagline}. Roof, pew, window, and altar — each gift lays a stone.</p>
        </motion.div>
        <div className="hero-actions">
          <button className="btn" onClick={() => go('give')}>Give now</button>
          <button className="btn ghost" onClick={() => go('pledge')}>Make a pledge</button>
          <button className="btn ghost" onClick={() => go('partners')}>Become a partner</button>
        </div>
        <div className="thermo">
          <div className="thermo-top">
            <div>
              Raised
              <br />
              <strong>{naira(fund.cashRaised)}</strong>
            </div>
            <div style={{ textAlign: 'right' }}>
              Goal
              <br />
              <strong>{naira(fund.parish.goal)}</strong>
            </div>
          </div>
          <div className="bar fill-gold"><span style={{ width: `${p}%` }} /></div>
          <div className="thermo-top">
            <span>{p}% of the new church</span>
            <span>{fund.giftCount} gifts · {fund.partnerCount} monthly partners</span>
          </div>
        </div>
      </section>

      {activeMatch && (
        <div className="banner">
          <div>
            <div className="eyebrow">Matching window</div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 22 }}>
              Every gift is doubled until {naira(activeMatch.cap)}
            </div>
            <div className="muted" style={{ color: 'rgba(251,247,239,0.75)' }}>
              {naira(activeMatch.matched)} matched · {naira(Math.max(0, activeMatch.cap - activeMatch.matched))} remaining · until {activeMatch.endDate}
            </div>
          </div>
          <button className="btn" onClick={() => go('matching')}>See the match</button>
        </div>
      )}

      <FadeIn>
        <div className="page-intro">
          <h2>Sponsor a need</h2>
        </div>
      </FadeIn>
      <Stagger className="grid cards">
        {featured.map((c) => (
          <motion.article
            className="card"
            key={c.id}
            variants={cardVariant}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            whileTap={{ scale: 0.98 }}
          >
            <NeedPicture kind={c.photo || 'foundation'} src={c.photoUrl} name={c.name} />
            <div className="need-head">
              <div className="meta">{c.category}</div>
              <StatusPill status={c.status} />
            </div>
            <h3>{c.name}</h3>
            <p className="muted">{c.description}</p>
            <ProgressBar raised={c.raised} cost={c.cost} status={c.status} />
            <div className="muted">{naira(c.raised)} of {naira(c.cost)}</div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn ink" onClick={() => go('give', { campaign: c.id })}>Give toward this</button>
              <button className="btn quiet" onClick={() => go('needs')}>All needs</button>
            </div>
          </motion.article>
        ))}
      </Stagger>
    </>
  )
}

function Needs({ campaigns, go, mode }) {
  return (
    <>
      <FadeIn>
        <div className="page-intro">
          <h2>Construction needs</h2>
          <p className="muted">Each card is a real cost on the new church. Give as yourself, or as a society.</p>
        </div>
      </FadeIn>
      <Stagger className="grid cards">
        {campaigns.map((c) => (
          <motion.article
            className="card"
            key={c.id}
            variants={cardVariant}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            whileTap={{ scale: 0.98 }}
          >
            <NeedPicture kind={c.photo || 'foundation'} src={c.photoUrl} name={c.name} />
            <div className="need-head">
              <div className="meta">{c.category}</div>
              <StatusPill status={c.status} />
            </div>
            <h3>{c.name}</h3>
            <p className="muted">{c.description}</p>
            <ProgressBar raised={c.raised} cost={c.cost} status={c.status} />
            <div className="money">{naira(c.raised)}</div>
            <div className="muted">of {naira(c.cost)}</div>
            {c.status === 'open' && mode !== 'admin' && (
              <button className="btn ink" style={{ marginTop: 12 }} onClick={() => go('give', { campaign: c.id })}>
                Give
              </button>
            )}
          </motion.article>
        ))}
      </Stagger>
    </>
  )
}

function Give({ campaigns, groups, selectedCampaign, selectedGroup, activeMatch, onGive }) {
  const [amount, setAmount] = useState(50000)
  const [campaignId, setCampaignId] = useState(selectedCampaign || (selectedGroup ? '' : campaigns[0]?.id || ''))
  const [fromType, setFromType] = useState('individual')
  const [groupId, setGroupId] = useState(selectedGroup || groups[0]?.id || '')
  const [dedication, setDedication] = useState('')
  const remaining = activeMatch ? Math.max(0, activeMatch.cap - activeMatch.matched) : 0
  const matchPreview = remaining ? Math.min(remaining, Number(amount) || 0) : 0

  useEffect(() => {
    if (selectedCampaign) setCampaignId(selectedCampaign)
  }, [selectedCampaign])

  return (
    <div className="two">
      <section className="card sheet">
        <div className="meta">Offertory</div>
        <h3>Lay a stone</h3>
        <p className="muted">Your gift is received into the parish building fund and applied to the need you choose.</p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            onGive({
              amount: parseMoney(amount),
              campaignId: campaignId || null,
              fromType,
              groupId: fromType === 'society' ? groupId : selectedGroup || null,
              dedication,
            })
          }}
        >
          <label className="amount-focus">
            Amount (NGN)
            <MoneyField value={amount} onChange={setAmount} />
          </label>
          <label>
            Construction need
            <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
              {selectedGroup && <option value="">This group page only</option>}
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label>
            Giving as
            <select value={fromType} onChange={(e) => setFromType(e.target.value)}>
              <option value="individual">Myself — an individual</option>
              <option value="society">A parish society</option>
            </select>
          </label>
          {fromType === 'society' && (
            <label>
              Society
              <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Dedication (optional)
            <input value={dedication} onChange={(e) => setDedication(e.target.value)} placeholder="In thanksgiving, or for a soul" />
          </label>
          {activeMatch && (
            <p className="muted">
              Matching is open. Your {naira(Number(amount) || 0)} can draw {naira(matchPreview)} more from the benefactor.
            </p>
          )}
          <button className="btn ink">Continue to payment</button>
        </form>
      </section>
      <aside className="card">
        <div className="meta">Many givers, one need</div>
        <h3>How it adds up</h3>
        <p className="muted">
          Individuals and societies may each give to the same campaign. The raised total is the sum. The gift list names every giver.
        </p>
      </aside>
    </div>
  )
}

function consentLabel(consent) {
  return consent === 'automatic'
    ? 'Give automatically each month'
    : 'Remind me each month — I will give myself'
}

function Partners({ mine, busy, onSave }) {
  const [amount, setAmount] = useState(mine?.amount || 10000)
  const [consent, setConsent] = useState(mine?.consent || 'automatic')
  const [phone, setPhone] = useState(mine?.phone || '')
  const [email, setEmail] = useState(mine?.email || '')
  return (
    <div className="two">
      <section className="card sheet">
        <div className="meta">Monthly Building Partners</div>
        <h3>Give every month toward the new church</h3>
        <p className="muted">Choose how much you will give each month, leave a number the parish can reach, and say whether we may collect it automatically or should only send a reminder.</p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            onSave({ amount: parseMoney(amount), consent, phone, email })
          }}
        >
          <label className="amount-focus">
            Monthly amount (NGN)
            <MoneyField value={amount} onChange={setAmount} />
          </label>
          <label>
            Phone (WhatsApp)
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 000 0000" />
          </label>
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
          </label>
          <label>
            How shall we collect it?
            <select value={consent} onChange={(e) => setConsent(e.target.value)}>
              <option value="automatic">Give automatically each month — I consent to a debit from my card or bank</option>
              <option value="reminders">Remind me each month by WhatsApp or email — I will give myself</option>
            </select>
          </label>
          <button className="btn ink" disabled={busy}>{mine ? 'Update partnership' : 'Become a partner'}</button>
        </form>
      </section>
      <aside className="card">
        <div className="meta">Your partnership</div>
        {mine ? (
          <>
            <h3>{naira(mine.amount)}</h3>
            <p className="muted">each month</p>
            <p>{consentLabel(mine.consent)}</p>
            <p className="muted">{mine.phone || 'No phone yet'}{mine.email ? ` · ${mine.email}` : ''}</p>
            <p className="muted">Joined {mine.createdAt ? mine.createdAt.slice(0, 10) : ''}.</p>
          </>
        ) : (
          <>
            <h3>Not yet a partner</h3>
            <p className="muted">When you confirm, the parish will see your name, monthly amount, how to reach you, and how you wish to give.</p>
          </>
        )}
      </aside>
    </div>
  )
}

function PledgeForm({ campaigns, selectedCampaign, busy, onSave }) {
  const [amount, setAmount] = useState(300000)
  const [plan, setPlan] = useState('instalments')
  const [instalmentAmount, setInstalmentAmount] = useState(100000)
  const [instalmentCount, setInstalmentCount] = useState('3')
  const [dueDate, setDueDate] = useState('2027-03-01')
  const [campaignId, setCampaignId] = useState(selectedCampaign || campaigns[0]?.id || '')
  return (
    <section className="card sheet">
      <div className="meta">Pledge</div>
      <h3>Promise what you will bring</h3>
      <p className="muted">When the purse is not ready today, a pledge still lets the building committee plan.</p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          onSave({
            amount: parseMoney(amount),
            plan,
            instalmentAmount: parseMoney(instalmentAmount),
            instalmentCount: Number(instalmentCount),
            dueDate,
            campaignId,
          })
        }}
      >
        <label className="amount-focus">
          Pledge amount (NGN)
          <MoneyField value={amount} onChange={setAmount} />
        </label>
        <label>
          Toward
          <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label>
          Fulfilment
          <select value={plan} onChange={(e) => setPlan(e.target.value)}>
            <option value="now">Pay now</option>
            <option value="later">Pay later, on a date</option>
            <option value="instalments">Instalments</option>
          </select>
        </label>
        {plan === 'later' && (
          <label>
            Due date
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
        )}
        {plan === 'instalments' && (
          <div className="row">
            <label className="amount-focus" style={{ flex: 1 }}>
              Each instalment
              <MoneyField value={instalmentAmount} onChange={setInstalmentAmount} />
            </label>
            <label style={{ flex: 1 }}>
              How many
              <input value={instalmentCount} onChange={(e) => setInstalmentCount(e.target.value)} />
            </label>
          </div>
        )}
        <button className="btn ink" disabled={busy}>Record pledge</button>
      </form>
    </section>
  )
}

function MyGiving({ person, gifts, pledges, partners, campaigns, busy, onFulfil }) {
  return (
    <>
      <div className="page-intro">
        <h2>{person.name}</h2>
        <p className="muted">Your gifts, pledges, and monthly partnership, kept for you alone.</p>
      </div>
      <div className="grid stats">
        <div className="card kpi">
          <div className="meta">Gifts</div>
          <div className="money">{naira(gifts.reduce((s, g) => s + g.amount, 0))}</div>
        </div>
        <div className="card kpi">
          <div className="meta">Pledged remaining</div>
          <div className="money">
            {naira(pledges.reduce((s, p) => s + Math.max(0, p.amount - p.fulfilled), 0))}
          </div>
        </div>
        <div className="card kpi">
          <div className="meta">Monthly</div>
          <div className="money">{naira(partners.reduce((s, p) => s + p.amount, 0))}</div>
          {partners[0] && (
            <div className="muted">{consentLabel(partners[0].consent)}</div>
          )}
        </div>
      </div>
      <div className="two" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="meta">Receipts</div>
          <h3>Recent gifts</h3>
          <div className="list">
            {gifts.length === 0 && <p className="muted">No gifts yet.</p>}
            {gifts.map((g, i) => (
              <div className={`gift-row ${i === 0 ? 'fresh' : ''}`} key={g.id}>
                <div>
                  {i === 0 && <span className="fresh-dot" />}
                  <strong>{naira(g.amount)}</strong>
                  <div className="muted">{campaigns.find((c) => c.id === g.campaignId)?.name || 'Parish fund'} {g.dedication ? `· ${g.dedication}` : ''} {g.paymentMethod ? `· ${methodLabel(g.paymentMethod)}` : ''}</div>
                </div>
                <div>
                  <div className="stamp">{stamp(g.createdAt)}</div>
                  <span className="pill accepted">receipt</span>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="meta">Promises</div>
          <h3>Pledges</h3>
          {pledges.map((p) => {
            const remaining = Math.max(0, p.amount - p.fulfilled)
            return (
              <div key={p.id} style={{ marginBottom: 16 }}>
                <div className="money">{naira(p.amount)}</div>
                <div className="muted">Fulfilled {naira(p.fulfilled)} · remaining {naira(remaining)}</div>
                <ProgressBar raised={p.fulfilled} cost={p.amount} status="active" />
                {remaining > 0 && (
                  <button className="btn quiet" disabled={busy} onClick={() => onFulfil(p.id, p.instalmentAmount || remaining)}>
                    Record an instalment
                  </button>
                )}
              </div>
            )
          })}
        </section>
      </div>
    </>
  )
}

function Groups({ groups, gifts, go, selectedGroup, setSelectedGroup }) {
  const current = groups.find((g) => g.id === selectedGroup) || groups[0]
  if (!current) return <p className="muted">No approved groups yet.</p>
  const groupGifts = gifts.filter((g) => g.groupId === current.id)
  return (
    <div className="two">
      <section>
        <div className="page-intro">
          <h2>Parish groups</h2>
        </div>
        <div className="grid cards">
          {groups.map((g) => (
            <button
              key={g.id}
              className="card"
              style={{ textAlign: 'left', cursor: 'pointer', borderColor: current.id === g.id ? 'var(--gold)' : undefined }}
              onClick={() => setSelectedGroup(g.id)}
            >
              <div className="need-head">
                <div className="meta">{g.shortName}</div>
                <StatusPill status={g.status} />
              </div>
              <h3>{g.name}</h3>
              <ProgressBar raised={g.raised} cost={g.goal} status={g.status} />
              <div className="muted">{naira(g.raised)} of {naira(g.goal)}</div>
            </button>
          ))}
        </div>
      </section>
      <aside className="card">
        <div className="meta">Group page</div>
        <h3>{current.name}</h3>
        <p className="muted">{current.update || 'No leader note yet.'}</p>
        <div className="money">{naira(current.raised)}</div>
        <div className="muted">Leader: {current.leaderName}</div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn ink" onClick={() => go('give', { group: current.id })}>Give with this group</button>
          <button className="btn quiet" onClick={() => go('invite')}>Share</button>
        </div>
        <div className="list" style={{ marginTop: 16 }}>
          {groupGifts.slice(0, 6).map((g, i) => (
            <div className={`gift-row ${i === 0 ? 'fresh' : ''}`} key={g.id}>
              <div>
                {i === 0 && <span className="fresh-dot" />}
                <strong>{g.giverName}</strong>
                <div className="muted">{g.fromType} · {naira(g.amount)}{g.paymentMethod ? ` · ${methodLabel(g.paymentMethod)}` : ''}</div>
              </div>
              <div className="stamp">{stamp(g.createdAt)}</div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  )
}

function Matching({ matching }) {
  return (
    <>
      <div className="page-intro">
        <h2>Matching gifts</h2>
        <p className="muted">A benefactor doubles what comes in, up to a cap, while the window is open.</p>
      </div>
      <div className="grid cards">
        {matching.map((m) => (
          <article className="card" key={m.id}>
            <div className="need-head">
              <div className="meta">{m.startDate} to {m.endDate}</div>
              <StatusPill status={m.status} />
            </div>
            <h3>{m.benefactorName}</h3>
            <ProgressBar raised={m.matched} cost={m.cap} status="active" />
            <div className="muted">{naira(m.matched)} matched of {naira(m.cap)}</div>
          </article>
        ))}
      </div>
    </>
  )
}

function InKindForm({ busy, onSave }) {
  const [kind, setKind] = useState('materials')
  const [description, setDescription] = useState('')
  const [estimatedValue, setEstimatedValue] = useState(0)
  const [offererName, setOffererName] = useState('')
  return (
    <section className="card sheet">
      <div className="meta">Materials and professional support</div>
      <h3>Not only money builds a church</h3>
      <p className="muted">Offer cement, haulage, drawings, or labour. The building committee will accept or decline.</p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          onSave({ kind, description, estimatedValue: parseMoney(estimatedValue) || 0, offererName })
        }}
      >
        <label>
          Kind
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="materials">Materials</option>
            <option value="transport">Transport</option>
            <option value="professional">Professional service</option>
          </select>
        </label>
        <label>
          Your name
          <input value={offererName} onChange={(e) => setOffererName(e.target.value)} placeholder="Optional" />
        </label>
        <label>
          What are you offering?
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="amount-focus">
          Estimated value (NGN), optional
          <MoneyField value={estimatedValue} onChange={setEstimatedValue} />
        </label>
        <button className="btn ink" disabled={busy}>Submit for review</button>
      </form>
    </section>
  )
}

function Invite({ campaigns, groups, selectedCampaign, busy, onSample }) {
  const [target, setTarget] = useState(selectedCampaign || campaigns[0]?.id || '')
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const link = `${origin}/?need=${encodeURIComponent(target)}`
  const message = `Help us raise the new church at Regina Pacis Catholic Church. Give toward this need: ${link}`
  return (
    <section className="card sheet">
      <div className="meta">Invite a friend</div>
      <h3>Carry the appeal beyond Sunday Mass</h3>
      <label>
        Official campaign
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
          {groups.map((g) => (
            <option key={g.id} value={g.id}>{g.name} (group)</option>
          ))}
        </select>
      </label>
      <p className="muted" style={{ marginTop: 12 }}>{link}</p>
      <div className="row">
        <button
          className="btn ink"
          onClick={() => navigator.clipboard.writeText(link).catch(() => {})}
        >
          Copy link
        </button>
        <a className="btn quiet" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          Share on WhatsApp
        </a>
        <button
          className="btn quiet"
          disabled={busy}
          onClick={() =>
            onSample({
              amount: 25000,
              campaignId: campaigns.some((c) => c.id === target) ? target : campaigns[0]?.id,
              fromType: 'individual',
              giverName: 'A friend, via shared link',
              shareAttribution: true,
            })
          }
        >
          Send a gift from this link
        </button>
      </div>
    </section>
  )
}

function Leader({ group, campaigns, gifts, fund, busy, onUpdate, onSocietyGive }) {
  const [update, setUpdate] = useState(group.update || '')
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id || '')
  const [amount, setAmount] = useState(1000000)
  return (
    <>
      <section className="hero hero-night">
        <div className="eyebrow">Group leader · {group.shortName}</div>
        <h1>{group.name}</h1>
        <p className="lede">Your society can raise on its own page and also lay a gift on a construction need.</p>
        <div className="thermo">
          <div className="thermo-top">
            <div>Raised<br /><strong>{naira(group.raised)}</strong></div>
            <div style={{ textAlign: 'right' }}>Group goal<br /><strong>{naira(group.goal)}</strong></div>
          </div>
          <div className="bar fill-gold"><span style={{ width: `${pct(group.raised, group.goal)}%` }} /></div>
          <div className="muted" style={{ color: 'rgba(251,247,239,0.75)' }}>
            Contributes to the parish total of {naira(fund.cashRaised)}
          </div>
        </div>
      </section>
      <div className="two">
        <section className="card sheet">
          <div className="meta">Contribute to a need</div>
          <h3>Give as {group.shortName}</h3>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              onSocietyGive({
                amount: parseMoney(amount),
                campaignId,
                fromType: 'society',
                groupId: group.id,
                giverName: group.name,
              })
            }}
          >
            <label>
              Construction need
              <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} — {naira(c.cost)}</option>
                ))}
              </select>
            </label>
            <label className="amount-focus">
              Society gift (NGN)
              <MoneyField value={amount} onChange={setAmount} />
            </label>
            <button className="btn ink">Continue to payment</button>
          </form>
        </section>
        <section className="card">
          <div className="meta">Member note</div>
          <h3>Update</h3>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              onUpdate(update)
            }}
          >
            <textarea value={update} onChange={(e) => setUpdate(e.target.value)} />
            <button className="btn quiet" disabled={busy}>Publish note</button>
          </form>
          <div className="list" style={{ marginTop: 12 }}>
            {gifts.slice(0, 8).map((g, i) => (
              <div className={`gift-row ${i === 0 ? 'fresh' : ''}`} key={g.id}>
                <div>
                  {i === 0 && <span className="fresh-dot" />}
                  <strong>{g.giverName}</strong>
                  <div className="muted">{naira(g.amount)}</div>
                  <div className="stamp" style={{ textAlign: 'left' }}>{stamp(g.createdAt)}</div>
                </div>
                <span className="pill open">{g.fromType}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}

function waNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('234')) return digits
  if (digits.startsWith('0')) return `234${digits.slice(1)}`
  return digits
}

function AdminPartners({ partners, busy, onRemind, onCollect }) {
  const list = [...(partners || [])].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const newestActivity = [...list].sort((a, b) => {
    const ta = Math.max(a.lastCollectedAt || '', a.lastRemindedAt || '', a.createdAt || '')
    const tb = Math.max(b.lastCollectedAt || '', b.lastRemindedAt || '', b.createdAt || '')
    return ta < tb ? 1 : -1
  })[0]
  return (
    <>
      <section className="card">
        <div className="meta">Roll</div>
        <h3>Who has pledged a monthly gift</h3>
        {list.length === 0 && <p className="muted">No partners yet.</p>}
        {list.map((p) => {
          const msg = `Peace of Christ. This is Regina Pacis Building Fund. Your monthly partnership of ${naira(p.amount)} is due. You may give in the parish app, or transfer to the Building Fund account.`
          const wa = waNumber(p.phone)
          const isFresh = newestActivity && p.id === newestActivity.id
          return (
            <div className={`gift-row ${isFresh ? 'fresh' : ''}`} key={p.id}>
              <div>
                {isFresh && <span className="fresh-dot" />}
                <strong>{p.giverName}</strong>
                <div className="muted">
                  {naira(p.amount)} each month
                  {p.phone ? ` · ${p.phone}` : ''}
                  {p.email ? ` · ${p.email}` : ''}
                </div>
                <div className="muted">
                  {p.lastRemindedAt ? `Last reminded ${p.lastRemindedAt.slice(0, 10)}. ` : ''}
                  {p.lastCollectedAt ? `Last collected ${p.lastCollectedAt.slice(0, 10)}.` : ''}
                </div>
                <div className="row" style={{ marginTop: 8 }}>
                  {p.consent !== 'automatic' && wa && (
                    <a
                      className="btn quiet"
                      href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => onRemind(p.id)}
                    >
                      WhatsApp reminder
                    </a>
                  )}
                  {p.consent !== 'automatic' && p.email && (
                    <a
                      className="btn quiet"
                      href={`mailto:${p.email}?subject=${encodeURIComponent('Regina Pacis monthly partnership')}&body=${encodeURIComponent(msg)}`}
                      onClick={() => onRemind(p.id)}
                    >
                      Email reminder
                    </a>
                  )}
                  {p.consent === 'automatic' && (
                    <button className="btn quiet" disabled={busy} onClick={() => onCollect(p.id)}>
                      Record this month’s gift
                    </button>
                  )}
                </div>
              </div>
              <StatusPill status={p.consent === 'automatic' ? 'automatic' : 'remind'} label={p.consent === 'automatic' ? 'automatic' : 'remind me'} />
            </div>
          )
        })}
      </section>
    </>
  )
}

function AdminCampaigns({ campaigns, editing, setEditing, busy, onCreate, onPatch }) {
  const blank = { name: '', category: 'Need', description: '', photo: 'foundation', photoUrl: '', cost: '', endDate: '', status: 'open' }
  const [form, setForm] = useState(blank)
  const [uploading, setUploading] = useState(false)
  const current = editing ? campaigns.find((c) => c.id === editing) : null

  useEffect(() => {
    if (current) {
      setForm({
        name: current.name,
        category: current.category,
        description: current.description,
        photo: current.photo || 'foundation',
        photoUrl: current.photoUrl || '',
        cost: current.cost,
        endDate: current.endDate || '',
        status: current.status,
      })
    } else {
      setForm(blank)
    }
  }, [current])

  function set(k, v) {
    setForm((f) => ({ ...f, [k]: v }))
  }

  return (
    <>
    <div className="two">
      <section className="card sheet">
        <div className="meta">{current ? 'Edit campaign' : 'New campaign'}</div>
        <h3>{current ? current.name : 'Open a need or stage'}</h3>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            const body = { ...form, cost: parseMoney(form.cost) }
            if (current) onPatch(current.id, body, 'Campaign saved.')
            else onCreate(body)
            setEditing(null)
            setForm(blank)
          }}
        >
          <label>Name<input value={form.name} onChange={(e) => set('name', e.target.value)} /></label>
          <label>
            Need or stage
            <select value={form.category} onChange={(e) => set('category', e.target.value)}>
              <option>Need</option>
              <option>Stage</option>
            </select>
          </label>
          <label>Description<textarea value={form.description} onChange={(e) => set('description', e.target.value)} /></label>
          <label>
            Picture of this need
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files && e.target.files[0]
                if (!file) return
                if (file.size > 8 * 1024 * 1024) {
                  window.alert('Please use a picture smaller than 8 MB.')
                  return
                }
                setUploading(true)
                try {
                  const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader()
                    reader.onload = () => resolve(reader.result)
                    reader.onerror = () => reject(new Error('Could not read that picture.'))
                    reader.readAsDataURL(file)
                  })
                  const saved = await api('/api/uploads', {
                    method: 'POST',
                    body: JSON.stringify({ image: dataUrl, name: file.name }),
                  })
                  setForm((f) => ({ ...f, photoUrl: saved.url }))
                } catch (err) {
                  window.alert(err.message || 'Could not upload that picture.')
                } finally {
                  setUploading(false)
                  e.target.value = ''
                }
              }}
            />
          </label>
          <div className="upload-slot">
            {form.photoUrl ? (
              <img src={form.photoUrl} alt="Campaign picture" />
            ) : (
              <span>Choose a picture of the work this campaign will fund — a drawing, site photo, or the proposed church.</span>
            )}
          </div>
          {form.photoUrl && (
            <button type="button" className="btn quiet" onClick={() => set('photoUrl', '')}>Remove picture</button>
          )}
          {uploading && <p className="muted">Saving the picture…</p>}
          <label>
            Or use a church view
            <select value={form.photo} onChange={(e) => set('photo', e.target.value)}>
              {['foundation', 'roofing', 'windows', 'flooring', 'electrical', 'pews', 'sanctuary'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="amount-focus">Cost (NGN)<MoneyField value={form.cost} onChange={(v) => set('cost', v)} /></label>
          <label>End date<input type="date" value={form.endDate} onChange={(e) => set('endDate', e.target.value)} /></label>
          <label>
            Status
            <select value={form.status} onChange={(e) => set('status', e.target.value)}>
              <option value="open">open</option>
              <option value="paused">paused</option>
              <option value="completed">completed</option>
            </select>
          </label>
          <div className="row">
            <button className="btn ink" disabled={busy || uploading}>{current ? 'Save changes' : 'Create campaign'}</button>
            {current && (
              <button type="button" className="btn quiet" onClick={() => setEditing(null)}>Cancel</button>
            )}
          </div>
        </form>
      </section>
      <section className="card">
        <div className="meta">All campaigns</div>
        <h3>Needs and stages</h3>
        {campaigns.map((c) => (
          <div className="campaign-row" key={c.id}>
            <CampaignThumb campaign={c} />
            <div>
              <div className="need-head">
                <strong>{c.name}</strong>
                <StatusPill status={c.status} />
              </div>
              <ProgressBar raised={c.raised} cost={c.cost} status={c.status} />
              <div className="muted">{naira(c.raised)} of {naira(c.cost)}</div>
            </div>
            <div className="actions">
              <ActionBtn kind="edit" onClick={() => setEditing(c.id)}>Edit</ActionBtn>
              {c.status === 'open' && (
                <ActionBtn kind="pause" disabled={busy} onClick={() => onPatch(c.id, { status: 'paused' }, 'Campaign paused.')}>Pause</ActionBtn>
              )}
              {c.status === 'paused' && (
                <ActionBtn kind="open" disabled={busy} onClick={() => onPatch(c.id, { status: 'open' }, 'Campaign reopened.')}>Open</ActionBtn>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
    </>
  )
}

function AdminGroups({ groups, busy, onCreate, onPatch }) {
  const [name, setName] = useState('')
  const [goal, setGoal] = useState(5000000)
  const [leaderName, setLeaderName] = useState('')
  const ordered = [...groups].sort((a, b) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1
    if (b.status === 'pending' && a.status !== 'pending') return 1
    return 0
  })
  return (
    <>
    <div className="two">
      <section className="card sheet">
        <div className="meta">New group</div>
        <h3>Parish society or family</h3>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            onCreate({ name, goal: parseMoney(goal), leaderName, status: 'pending' })
            setName('')
            setLeaderName('')
          }}
        >
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Leader<input value={leaderName} onChange={(e) => setLeaderName(e.target.value)} /></label>
          <label className="amount-focus">Goal (NGN)<MoneyField value={goal} onChange={setGoal} /></label>
          <button className="btn ink" disabled={busy}>Create pending</button>
        </form>
      </section>
      <section className="card">
        <div className="meta">Approvals</div>
        <h3>Group campaigns</h3>
        {ordered.map((g) => (
          <div className={`gift-row ${g.status === 'pending' ? 'row-pending' : ''}`} key={g.id}>
            <div>
              <div className="need-head">
                <strong>{g.name}</strong>
                <StatusPill status={g.status} />
              </div>
              <ProgressBar raised={g.raised} cost={g.goal} status={g.status} />
              <div className="muted">{naira(g.raised)} of {naira(g.goal)} · {g.leaderName}</div>
            </div>
            <div className="actions">
              {g.status !== 'approved' && (
                <ActionBtn kind="approve" disabled={busy} onClick={() => onPatch(g.id, { status: 'approved' }, 'Group approved.')}>Approve</ActionBtn>
              )}
              {g.status === 'approved' && (
                <ActionBtn kind="pause" disabled={busy} onClick={() => onPatch(g.id, { status: 'paused' }, 'Group paused.')}>Pause</ActionBtn>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
    </>
  )
}

function AdminMatching({ matching, busy, onCreate }) {
  const [benefactorName, setBenefactorName] = useState('Anonymous benefactor')
  const [cap, setCap] = useState(10000000)
  const [startDate, setStartDate] = useState('2026-10-24')
  const [endDate, setEndDate] = useState('2026-12-31')
  const openWindow = matching.find((m) => m.status === 'active') || matching[0]
  return (
    <>
    <div className="two">
      <section className="card sheet">
        <div className="meta">New window</div>
        <h3>Open a match</h3>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            onCreate({ benefactorName, cap: parseMoney(cap), startDate, endDate })
          }}
        >
          <label>Benefactor<input value={benefactorName} onChange={(e) => setBenefactorName(e.target.value)} /></label>
          <label className="amount-focus">Cap (NGN)<MoneyField value={cap} onChange={setCap} /></label>
          <label>Start<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
          <label>End<input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
          <button className="btn ink" disabled={busy}>Open matching window</button>
        </form>
      </section>
      <section className="card">
        <div className="meta">Windows</div>
        <h3>History</h3>
        {openWindow && (
          <div style={{ marginBottom: 16 }}>
            <div className="need-head">
              <strong>{openWindow.benefactorName}</strong>
              <StatusPill status={openWindow.status} />
            </div>
            <ProgressBar raised={openWindow.matched} cost={openWindow.cap} status="active" />
            <div className="muted">{naira(openWindow.matched)} of {naira(openWindow.cap)}</div>
          </div>
        )}
        {matching.filter((m) => !openWindow || m.id !== openWindow.id).map((m) => (
          <div className="gift-row" key={m.id}>
            <div>
              <strong>{m.benefactorName}</strong>
              <div className="muted">{naira(m.matched)} of {naira(m.cap)} · {m.startDate} – {m.endDate}</div>
            </div>
            <StatusPill status={m.status} />
          </div>
        ))}
      </section>
    </div>
    </>
  )
}

function AdminInKind({ offers, busy, onPatch }) {
  const ordered = [...offers].sort((a, b) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1
    if (b.status === 'pending' && a.status !== 'pending') return 1
    return 0
  })
  return (
    <>
    <section className="card">
      <div className="meta">Building committee</div>
      <h3>Materials and services</h3>
      {ordered.map((o) => (
        <div className={`gift-row ${o.status === 'pending' ? 'row-pending' : ''}`} key={o.id}>
          <div>
            <strong>{o.offererName}</strong>
            <div className="muted">{o.kind} · {o.description} {o.estimatedValue ? `· ${naira(o.estimatedValue)}` : ''}</div>
          </div>
          <div className="actions">
            <StatusPill status={o.status} />
            {o.status === 'pending' && (
              <>
                <ActionBtn kind="accept" disabled={busy} onClick={() => onPatch(o.id, 'accepted')}>Accept</ActionBtn>
                <ActionBtn kind="decline" disabled={busy} onClick={() => onPatch(o.id, 'declined')}>Decline</ActionBtn>
              </>
            )}
          </div>
        </div>
      ))}
    </section>
    </>
  )
}
