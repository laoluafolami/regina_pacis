import express from 'express'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { readDb, writeDb } from './database.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const UPLOAD_DIR = path.join(__dirname, 'uploads')
const PORT = Number(process.env.PORT || 3001)
const DB_MODE = process.env.DB_MODE || 'local'

console.log(`📂 Database Mode: ${DB_MODE}`)

function loadEnv() {
  const envPath = path.join(__dirname, '.env')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i < 1) continue
    const k = t.slice(0, i).trim()
    const v = t.slice(i + 1).trim()
    if (k && process.env[k] === undefined) process.env[k] = v
  }
}
loadEnv()

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY || ''
const PAYSTACK_PUBLIC_KEY = process.env.PAYSTACK_PUBLIC_KEY || ''
const PAYSTACK_EMAIL = process.env.PAYSTACK_EMAIL || 'adaobi.nwosu@reginapacis.ng'

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const app = express()
app.use(express.json({ limit: '12mb' }))
app.use('/uploads', express.static(UPLOAD_DIR))

// CORS middleware - allow requests from frontend origins
app.use((req, res, next) => {
  const origin = req.headers.origin || req.headers.referer
  const allowedOrigins = [
    'http://localhost:5173',      // Local dev (Vite default)
    'http://localhost:3000',       // Local dev (alternative)
    'http://127.0.0.1:5173',
    'http://127.0.0.1:3000',
    'https://jolly-beach-069f96a10.5.azurestaticapps.net', // Azure Static Web Apps
  ]
  
  if (origin && allowedOrigins.some(o => origin.startsWith(o))) {
    res.header('Access-Control-Allow-Origin', origin.split('?')[0].split('#')[0])
  }
  
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.header('Access-Control-Allow-Credentials', 'true')
  
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200)
  }
  
  next()
})
function id(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function naira(n) {
  const v = Number(n)
  return Number.isFinite(v) ? Math.round(v) : 0
}

function cashRaised(db) {
  const fromCampaigns = db.campaigns.reduce((sum, c) => sum + naira(c.raised), 0)
  const groupOnly = db.gifts
    .filter((g) => !g.campaignId && g.groupId)
    .reduce((sum, g) => sum + naira(g.amount), 0)
  return fromCampaigns + groupOnly
}

function activeMatch(db, at = new Date()) {
  const day = at.toISOString().slice(0, 10)
  return db.matching.find(
    (m) => m.status === 'active' && m.startDate <= day && m.endDate >= day,
  )
}

function fundPayload(db) {
  const match = activeMatch(db)
  const pledgesOutstanding = db.pledges.reduce(
    (sum, p) => sum + Math.max(0, naira(p.amount) - naira(p.fulfilled)),
    0,
  )
  const monthlyProjected = db.partners.reduce((sum, p) => sum + naira(p.amount), 0)
  const inkindAccepted = db.inkind
    .filter((i) => i.status === 'accepted')
    .reduce((sum, i) => sum + naira(i.estimatedValue), 0)
  return {
    parish: db.parish,
    demoParishioner: db.demoParishioner,
    demoLeaderGroupId: db.demoLeaderGroupId,
    cashRaised: cashRaised(db),
    giftCount: db.gifts.length,
    partnerCount: db.partners.length,
    monthlyProjected,
    pledgesOutstanding,
    matchRemaining: match ? Math.max(0, naira(match.cap) - naira(match.matched)) : 0,
    activeMatch: match || null,
    inkindAccepted,
    pendingInkind: db.inkind.filter((i) => i.status === 'pending').length,
  }
}

function applyMatch(db, giftAmount) {
  const match = activeMatch(db)
  if (!match) return 0
  const remaining = Math.max(0, naira(match.cap) - naira(match.matched))
  const applied = Math.min(remaining, naira(giftAmount))
  match.matched = naira(match.matched) + applied
  return applied
}

async function paystack(path, { method = 'GET', body } = {}) {
  if (!PAYSTACK_SECRET_KEY) {
    throw new Error('Paystack is not configured on the parish desk.')
  }
  const res = await fetch(`https://api.paystack.co${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.status === false) {
    throw new Error(data.message || 'Paystack could not complete that request.')
  }
  return data.data
}

function paystackChannel(method) {
  if (method === 'transfer') return ['bank_transfer']
  if (method === 'ussd') return ['ussd']
  return ['card']
}

function campaignById(db, campaignId) {
  return db.campaigns.find((c) => c.id === campaignId)
}

function groupById(db, groupId) {
  return db.groups.find((g) => g.id === groupId)
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, paystack: Boolean(PAYSTACK_SECRET_KEY && PAYSTACK_PUBLIC_KEY), db: DB_MODE })
})

app.get('/api/paystack/config', (_req, res) => {
  res.json({
    publicKey: PAYSTACK_PUBLIC_KEY,
    email: PAYSTACK_EMAIL,
    enabled: Boolean(PAYSTACK_SECRET_KEY && PAYSTACK_PUBLIC_KEY),
  })
})

app.post('/api/paystack/initialize', async (req, res) => {
  const amt = naira(req.body?.amount)
  if (amt <= 0) return res.status(400).json({ error: 'Please enter an amount greater than zero.' })
  const method = ['card', 'transfer', 'ussd'].includes(req.body?.paymentMethod) ? req.body.paymentMethod : 'card'
  try {
    const data = await paystack('/transaction/initialize', {
      method: 'POST',
      body: {
        email: PAYSTACK_EMAIL,
        amount: amt * 100,
        currency: 'NGN',
        channels: paystackChannel(method),
        metadata: {
          parish: 'Regina Pacis Building Fund',
          paymentMethod: method,
          kind: req.body?.kind || 'gift',
        },
      },
    })
    res.json({
      authorizationUrl: data.authorization_url,
      accessCode: data.access_code,
      reference: data.reference,
    })
  } catch (err) {
    res.status(502).json({ error: err.message || 'Could not open Paystack just now. Please try again.' })
  }
})

app.post('/api/paystack/verify', async (req, res) => {
  const reference = String(req.body?.reference || '').trim()
  if (!reference) return res.status(400).json({ error: 'Missing payment reference.' })
  try {
    const data = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`)
    if (data.status !== 'success') {
      return res.status(400).json({ error: 'That payment was not completed.' })
    }
    res.json({
      reference: data.reference,
      amount: Math.round(Number(data.amount || 0) / 100),
      channel: data.channel,
      paidAt: data.paid_at || data.paidAt,
    })
  } catch (err) {
    res.status(502).json({ error: err.message || 'Could not confirm that payment. Please try again.' })
  }
})

app.get('/api/fund', async (_req, res) => {
  try {
    const db = await readDb()
    res.json(fundPayload(db))
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not read fund data.' })
  }
})

app.patch('/api/fund', async (req, res) => {
  try {
    const goalN = naira(req.body?.goal)
    if (goalN <= 0) {
      return res.status(400).json({ error: 'The building-fund goal must be greater than zero.' })
    }
    const db = await readDb()
    db.parish.goal = goalN
    await writeDb(db)
    res.json(fundPayload(db))
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not update fund.' })
  }
})

app.get('/api/state', async (_req, res) => {
  try {
    const db = await readDb()
    res.json({
      fund: fundPayload(db),
      campaigns: db.campaigns,
      groups: db.groups,
      gifts: [...db.gifts].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      pledges: db.pledges,
      partners: db.partners,
      matching: db.matching,
      inkind: db.inkind,
    })
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not read state.' })
  }
})

app.get('/api/campaigns', async (_req, res) => {
  try {
    const db = await readDb()
    res.json(db.campaigns)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not read campaigns.' })
  }
})

app.post('/api/uploads', (req, res) => {
  const { image, name } = req.body || {}
  if (!image || typeof image !== 'string' || !image.startsWith('data:image/')) {
    return res.status(400).json({ error: 'Please choose a picture of this need.' })
  }
  const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
  if (!match) return res.status(400).json({ error: 'That file could not be read as a picture.' })
  const mime = match[1]
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : 'jpg'
  const buf = Buffer.from(match[2], 'base64')
  if (buf.length > 8 * 1024 * 1024) {
    return res.status(400).json({ error: 'Please use a picture smaller than 8 MB.' })
  }
  const file = `${id('photo')}.${ext}`
  fs.writeFileSync(path.join(UPLOAD_DIR, file), buf)
  res.status(201).json({ url: `/uploads/${file}`, name: name || file })
})

app.post('/api/campaigns', async (req, res) => {
  try {
    const { name, category, description, photo, cost, endDate, status } = req.body || {}
    const costN = naira(cost)
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Please give this campaign a name.' })
    }
    if (costN <= 0) {
      return res.status(400).json({ error: 'The cost must be greater than zero.' })
    }
    const db = await readDb()
    const campaign = {
      id: id('camp'),
      name: name.trim(),
      category: (category || 'Need').trim(),
      description: (description || '').trim(),
      photo: photo || 'foundation',
      photoUrl: req.body?.photoUrl || null,
      cost: costN,
      raised: 0,
      status: status === 'paused' || status === 'completed' ? status : 'open',
      endDate: endDate || null,
    }
    db.campaigns.unshift(campaign)
    await writeDb(db)
    res.status(201).json(campaign)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not create campaign.' })
  }
})

app.patch('/api/campaigns/:id', async (req, res) => {
  try {
    const db = await readDb()
    const campaign = campaignById(db, req.params.id)
    if (!campaign) return res.status(404).json({ error: 'Campaign not found.' })
    const { name, category, description, photo, cost, endDate, status } = req.body || {}
    if (name !== undefined) {
      if (!String(name).trim()) return res.status(400).json({ error: 'Please give this campaign a name.' })
      campaign.name = String(name).trim()
    }
    if (category !== undefined) campaign.category = String(category).trim()
    if (description !== undefined) campaign.description = String(description)
    if (photo !== undefined) campaign.photo = photo
    if (req.body?.photoUrl !== undefined) campaign.photoUrl = req.body.photoUrl || null
    if (cost !== undefined) {
      const costN = naira(cost)
      if (costN <= 0) return res.status(400).json({ error: 'The cost must be greater than zero.' })
      campaign.cost = costN
    }
    if (endDate !== undefined) campaign.endDate = endDate || null
    if (status !== undefined) {
      if (!['open', 'paused', 'completed'].includes(status)) {
        return res.status(400).json({ error: 'Status must be open, paused, or completed.' })
      }
      campaign.status = status
    }
    await writeDb(db)
    res.json(campaign)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not update campaign.' })
  }
})

function bookGift(db, body) {
  const {
    amount,
    campaignId,
    groupId,
    fromType,
    giverName,
    dedication,
    shareAttribution,
    personId,
    pledgeId,
    paymentMethod,
    paystackRef,
  } = body || {}
  const amt = naira(amount)
  if (amt <= 0) return { error: 'Please enter an amount greater than zero.', status: 400 }
  const type = fromType === 'society' ? 'society' : 'individual'

  let campaign = null
  if (campaignId) {
    campaign = campaignById(db, campaignId)
    if (!campaign) return { error: 'That campaign could not be found.', status: 404 }
    if (campaign.status !== 'open') {
      return { error: 'Gifts are not being received for this campaign just now.', status: 400 }
    }
  }

  let group = null
  if (groupId) {
    group = groupById(db, groupId)
    if (!group) return { error: 'That parish group could not be found.', status: 404 }
    if (group.status !== 'approved' && type === 'society') {
      return { error: 'This group is not yet approved to give as a society.', status: 400 }
    }
  }

  if (!campaign && !group) {
    return { error: 'Choose a construction need or a parish group.', status: 400 }
  }
  if (type === 'society' && !group) {
    return { error: 'A society gift needs a parish group.', status: 400 }
  }

  const method = ['card', 'transfer', 'ussd'].includes(paymentMethod) ? paymentMethod : 'card'
  const gift = {
    id: id('gift'),
    amount: amt,
    campaignId: campaign ? campaign.id : null,
    groupId: group ? group.id : null,
    fromType: type,
    giverName:
      (giverName && String(giverName).trim()) ||
      (type === 'society' && group ? group.name : db.demoParishioner.name),
    personId: type === 'individual' ? personId || db.demoParishioner.id : null,
    dedication: dedication ? String(dedication).trim() : '',
    shareAttribution: Boolean(shareAttribution),
    paymentMethod: method,
    paystackRef: paystackRef || '',
    createdAt: new Date().toISOString(),
  }

  if (campaign) campaign.raised = naira(campaign.raised) + amt
  if (group && (type === 'society' || !campaign)) group.raised = naira(group.raised) + amt

  const matched = applyMatch(db, amt)
  gift.matched = matched

  if (pledgeId) {
    const pledge = db.pledges.find((p) => p.id === pledgeId)
    if (pledge) {
      pledge.fulfilled = Math.min(naira(pledge.amount), naira(pledge.fulfilled) + amt)
    }
  }

  db.gifts.push(gift)
  return { gift, matched }
}

app.post('/api/gifts', async (req, res) => {
  try {
    if (!req.body?.paystackRef) {
      return res.status(400).json({ error: 'Complete the offertory through Paystack first.' })
    }
    const db = await readDb()
    if (db.gifts.some((g) => g.paystackRef && g.paystackRef === req.body.paystackRef)) {
      return res.status(400).json({ error: 'This payment has already been entered in the parish books.' })
    }
    const result = bookGift(db, req.body)
    if (result.error) return res.status(result.status).json({ error: result.error })
    await writeDb(db)
    res.status(201).json({ gift: result.gift, fund: fundPayload(db), matched: result.matched })
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not record gift.' })
  }
})

app.post('/api/pledges', async (req, res) => {
  try {
    const { amount, plan, instalmentAmount, instalmentCount, dueDate, campaignId, giverName } =
      req.body || {}
    const amt = naira(amount)
    if (amt <= 0) return res.status(400).json({ error: 'Please enter a pledge greater than zero.' })
    const chosen = ['now', 'later', 'instalments'].includes(plan) ? plan : 'later'
    const db = await readDb()
    let fulfilled = 0
    const pledge = {
      id: id('pledge'),
      personId: db.demoParishioner.id,
      giverName: giverName || db.demoParishioner.name,
      amount: amt,
      fulfilled: 0,
      plan: chosen,
      instalmentAmount: naira(instalmentAmount) || 0,
      instalmentCount: Number(instalmentCount) || 0,
      dueDate: dueDate || null,
      campaignId: campaignId || null,
      createdAt: new Date().toISOString(),
    }

    if (chosen === 'now') {
      if (!req.body?.paystackRef) {
        return res.status(400).json({ error: 'Complete the offertory through Paystack first.' })
      }
      if (db.gifts.some((g) => g.paystackRef && g.paystackRef === req.body.paystackRef)) {
        return res.status(400).json({ error: 'This payment has already been entered in the parish books.' })
      }
      const campaign = campaignId ? campaignById(db, campaignId) : db.campaigns.find((c) => c.status === 'open')
      if (campaign && campaign.status !== 'open') {
        return res.status(400).json({ error: 'Gifts are not being received for this campaign just now.' })
      }
      const method = ['card', 'transfer', 'ussd'].includes(req.body?.paymentMethod)
        ? req.body.paymentMethod
        : 'card'
      const gift = {
        id: id('gift'),
        amount: amt,
        campaignId: campaign ? campaign.id : null,
        groupId: null,
        fromType: 'individual',
        giverName: pledge.giverName,
        personId: pledge.personId,
        dedication: '',
        shareAttribution: false,
        paymentMethod: method,
        paystackRef: req.body.paystackRef,
        createdAt: new Date().toISOString(),
        matched: applyMatch(db, amt),
      }
      if (campaign) campaign.raised = naira(campaign.raised) + amt
      db.gifts.push(gift)
      fulfilled = amt
      pledge.fulfilled = amt
    }

    db.pledges.push(pledge)
    await writeDb(db)
    res.status(201).json({ pledge, fund: fundPayload(db), fulfilled })
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not create pledge.' })
  }
})

app.post('/api/pledges/:id/fulfil', async (req, res) => {
  try {
    const amt = naira(req.body?.amount)
    if (amt <= 0) return res.status(400).json({ error: 'Please enter an amount greater than zero.' })
    const db = await readDb()
    const pledge = db.pledges.find((p) => p.id === req.params.id)
    if (!pledge) return res.status(404).json({ error: 'Pledge not found.' })
    const remaining = Math.max(0, naira(pledge.amount) - naira(pledge.fulfilled))
    const apply = Math.min(remaining, amt)
    if (apply <= 0) return res.status(400).json({ error: 'This pledge is already fulfilled.' })

    if (!req.body?.paystackRef) {
      return res.status(400).json({ error: 'Complete the offertory through Paystack first.' })
    }
    if (db.gifts.some((g) => g.paystackRef && g.paystackRef === req.body.paystackRef)) {
      return res.status(400).json({ error: 'This payment has already been entered in the parish books.' })
    }
    const campaign = pledge.campaignId ? campaignById(db, pledge.campaignId) : db.campaigns.find((c) => c.status === 'open')
    if (campaign && campaign.status !== 'open') {
      return res.status(400).json({ error: 'Gifts are not being received for this campaign just now.' })
    }
    const method = ['card', 'transfer', 'ussd'].includes(req.body?.paymentMethod)
      ? req.body.paymentMethod
      : 'card'
    const gift = {
      id: id('gift'),
      amount: apply,
      campaignId: campaign ? campaign.id : null,
      groupId: null,
      fromType: 'individual',
      giverName: pledge.giverName,
      personId: pledge.personId,
      dedication: '',
      shareAttribution: false,
      paymentMethod: method,
      paystackRef: req.body.paystackRef,
      createdAt: new Date().toISOString(),
      matched: applyMatch(db, apply),
    }
    if (campaign) campaign.raised = naira(campaign.raised) + apply
    db.gifts.push(gift)
    pledge.fulfilled = naira(pledge.fulfilled) + apply
    await writeDb(db)
    res.json({ pledge, gift, fund: fundPayload(db) })
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not fulfill pledge.' })
  }
})

app.post('/api/partners', async (req, res) => {
  try {
    const amt = naira(req.body?.amount)
    if (amt <= 0) return res.status(400).json({ error: 'Please enter a monthly amount greater than zero.' })
    const consent = req.body?.consent === 'reminders' ? 'reminders' : 'automatic'
    const phone = String(req.body?.phone || '').trim()
    const email = String(req.body?.email || '').trim()
    if (!phone && !email) {
      return res.status(400).json({ error: 'Please leave a phone number or email so the parish can reach you.' })
    }
    const db = await readDb()
    const existing = db.partners.find((p) => p.personId === db.demoParishioner.id)
    if (existing) {
      existing.amount = amt
      existing.consent = consent
      existing.phone = phone || existing.phone || ''
      existing.email = email || existing.email || ''
      await writeDb(db)
      return res.json(existing)
    }
    const partner = {
      id: id('partner'),
      personId: db.demoParishioner.id,
      giverName: db.demoParishioner.name,
      amount: amt,
      consent,
      phone,
      email,
      lastRemindedAt: null,
      lastCollectedAt: null,
      createdAt: new Date().toISOString(),
    }
    db.partners.push(partner)
    await writeDb(db)
    res.status(201).json(partner)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not create partner.' })
  }
})

app.post('/api/partners/:id/remind', async (req, res) => {
  try {
    const db = await readDb()
    const partner = db.partners.find((p) => p.id === req.params.id)
    if (!partner) return res.status(404).json({ error: 'Partner not found.' })
    partner.lastRemindedAt = new Date().toISOString()
    await writeDb(db)
    res.json(partner)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not remind partner.' })
  }
})

app.post('/api/partners/:id/collect', async (req, res) => {
  try {
    const db = await readDb()
    const partner = db.partners.find((p) => p.id === req.params.id)
    if (!partner) return res.status(404).json({ error: 'Partner not found.' })
    if (partner.consent !== 'automatic') {
      return res.status(400).json({ error: 'This partner asked only to be reminded, not debited.' })
    }
    const campaign = db.campaigns.find((c) => c.status === 'open')
    const amt = naira(partner.amount)
    const gift = {
      id: id('gift'),
      amount: amt,
      campaignId: campaign ? campaign.id : null,
      groupId: null,
      fromType: 'individual',
      giverName: partner.giverName,
      personId: partner.personId,
      dedication: 'Monthly Building Partner',
      shareAttribution: false,
      paymentMethod: 'card',
      createdAt: new Date().toISOString(),
      matched: applyMatch(db, amt),
    }
    if (campaign) campaign.raised = naira(campaign.raised) + amt
    db.gifts.push(gift)
    partner.lastCollectedAt = new Date().toISOString()
    await writeDb(db)
    res.status(201).json({ partner, gift, fund: fundPayload(db) })
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not collect from partner.' })
  }
})

app.get('/api/groups', async (_req, res) => {
  try {
    const db = await readDb()
    res.json(db.groups)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not read groups.' })
  }
})

app.post('/api/groups', async (req, res) => {
  try {
    const { name, shortName, goal, leaderName, status } = req.body || {}
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Please name the parish group.' })
    }
    const goalN = naira(goal)
    if (goalN <= 0) return res.status(400).json({ error: 'The group goal must be greater than zero.' })
    const db = await readDb()
    const group = {
      id: id('group'),
      name: String(name).trim(),
      shortName: (shortName || name).trim().slice(0, 16),
      goal: goalN,
      raised: 0,
      status: status === 'approved' ? 'approved' : 'pending',
      update: '',
      leaderName: (leaderName || '').trim(),
    }
    db.groups.push(group)
    await writeDb(db)
    res.status(201).json(group)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not create group.' })
  }
})

app.patch('/api/groups/:id', async (req, res) => {
  try {
    const db = await readDb()
    const group = groupById(db, req.params.id)
    if (!group) return res.status(404).json({ error: 'Group not found.' })
    const { status, update, goal, name } = req.body || {}
    if (status !== undefined) {
      if (!['approved', 'pending', 'paused'].includes(status)) {
        return res.status(400).json({ error: 'Invalid group status.' })
      }
      group.status = status
    }
    if (update !== undefined) group.update = String(update)
    if (goal !== undefined) {
      const goalN = naira(goal)
      if (goalN <= 0) return res.status(400).json({ error: 'The group goal must be greater than zero.' })
      group.goal = goalN
    }
    if (name !== undefined && String(name).trim()) group.name = String(name).trim()
    await writeDb(db)
    res.json(group)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not update group.' })
  }
})

app.get('/api/matching', async (_req, res) => {
  try {
    const db = await readDb()
    res.json(db.matching)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not read matching programs.' })
  }
})

app.post('/api/matching', async (req, res) => {
  try {
    const { benefactorName, cap, startDate, endDate } = req.body || {}
    const capN = naira(cap)
    if (!benefactorName || !String(benefactorName).trim()) {
      return res.status(400).json({ error: 'Please name the benefactor, even as Anonymous.' })
    }
    if (capN <= 0) return res.status(400).json({ error: 'The match cap must be greater than zero.' })
    if (!startDate || !endDate) return res.status(400).json({ error: 'A matching window needs start and end dates.' })
    const db = await readDb()
    const window = {
      id: id('match'),
      benefactorName: String(benefactorName).trim(),
      cap: capN,
      matched: 0,
      startDate,
      endDate,
      status: 'active',
    }
    db.matching.push(window)
    await writeDb(db)
    res.status(201).json(window)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not create matching program.' })
  }
})

app.post('/api/inkind', async (req, res) => {
  try {
    const { offererName, kind, description, estimatedValue } = req.body || {}
    if (!description || !String(description).trim()) {
      return res.status(400).json({ error: 'Please describe what you are offering.' })
    }
    const db = await readDb()
    const offer = {
      id: id('inkind'),
      offererName: (offererName && String(offererName).trim()) || db.demoParishioner.name,
      kind: ['materials', 'transport', 'professional'].includes(kind) ? kind : 'materials',
      description: String(description).trim(),
      estimatedValue: naira(estimatedValue),
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    db.inkind.unshift(offer)
    await writeDb(db)
    res.status(201).json(offer)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not create in-kind offer.' })
  }
})

app.patch('/api/inkind/:id', async (req, res) => {
  try {
    const db = await readDb()
    const offer = db.inkind.find((i) => i.id === req.params.id)
    if (!offer) return res.status(404).json({ error: 'Offer not found.' })
    const { status } = req.body || {}
    if (!['pending', 'accepted', 'declined'].includes(status)) {
      return res.status(400).json({ error: 'Status must be pending, accepted, or declined.' })
    }
    offer.status = status
    await writeDb(db)
    res.json(offer)
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not update in-kind offer.' })
  }
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Regina Pacis API running on http://0.0.0.0:${PORT}`)
  console.log(`📂 Database Mode: ${DB_MODE}`)
  console.log(`🔗 Health: http://localhost:${PORT}/api/health`)
})

