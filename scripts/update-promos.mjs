import fs from 'node:fs'
import path from 'node:path'

const CHANNEL = 'tarkov_promo'
const SITE_BASE = 'https://coldvision.github.io'
const OUT_JSON = path.resolve('promos.json')
const IMG_DIR = path.resolve('promos', 'img')
const MAX_PROMOS = 12

function decodeEntities(s) {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
}

function stripTags(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

function parseModes(raw) {
  const s = String(raw || '').toLowerCase()
  const modes = []
  if (/\bpvp\b/.test(s)) modes.push('PVP')
  if (/\bpve\b/.test(s)) modes.push('PVE')
  if (/\bs\b|\bseason\b|сезон/.test(s)) modes.push('SEASON')
  return modes.length ? modes : ['PVP', 'PVE', 'SEASON']
}

function extractEntries(text, codeTags) {
  const found = new Map()
  const patterns = [
    /#(?:промокод|promo|code)\s*(?:\(([^)]*)\))?\s*[:—–-]?\s*([A-Z0-9_-]{4,28})/gi,
    /(?:промокод|promo\s*code|new\s*code|код)\s*(?:\(([^)]*)\))?\s*[:—–-]?\s*([A-Z0-9_-]{4,28})/gi,
  ]
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const code = (m[2] || '').trim().toUpperCase()
      if (code.length >= 4 && !/^(HTTP|HTTPS|TARKOV|ESCAPE|TWITCH|STEAM|UNTAR)$/.test(code)) {
        if (!found.has(code)) found.set(code, parseModes(m[1] || ''))
      }
    }
  }
  for (const c of codeTags) {
    const code = c.trim().toUpperCase()
    if (/^[A-Z0-9_-]{4,28}$/.test(code) && !found.has(code)) {
      const paren = (text.match(/\(([^)]{1,24})\)/) || [])[1] || ''
      found.set(code, parseModes(paren))
    }
  }
  return [...found.entries()].map(([code, modes]) => ({ code, modes }))
}

async function loadPosts(channel) {
  const res = await fetch(`https://t.me/s/${channel}`, {
    signal: AbortSignal.timeout(18000),
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
  })
  if (!res.ok) throw new Error(`Telegram HTTP ${res.status}`)
  const html = await res.text()
  const wraps = html.split('tgme_widget_message_wrap').slice(1)

  const posts = []
  for (const w of wraps) {
    const dt = (w.match(/datetime="([^"]+)"/) || [])[1] || ''
    const ts = dt ? Date.parse(dt) || 0 : 0
    const rawText = (w.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/) || [])[1] || ''
    const text = stripTags(rawText)
    if (!text) continue
    const codeTags = [...rawText.matchAll(/<code[^>]*>([^<]+)<\/code>/gi)].map((m) => decodeEntities(m[1]).trim())
    const photoMatch = w.match(/tgme_widget_message_photo_wrap[^>]*style="[^"]*background-image:url\('([^']+)'\)/)
    const id = w.match(/data-post="[^"/]+\/(\d+)"/)?.[1]
    if (!id || !ts) continue
    posts.push({ id, date: dt, ts, text, codeTags, rawImage: photoMatch?.[1] || '' })
  }
  posts.sort((a, b) => b.ts - a.ts)

  if (!posts.length) throw Error('No dated posts in ' + channel)
  return posts
}

async function updateNews() {
  const channel = 'escapefromtarkovRU'
  const news = (await loadPosts(channel)).slice(0,12).map(({id,date,text}) => {
    const [first,...rest] = text.split(/\n+/)
    const url = 'https://t.me/' + channel + '/' + id
    return {id:url, date, url, source:'Telegram · Escape from Tarkov',
      title:[...first].slice(0,115).join(''), summary:[...rest.join(' ')].slice(0,165).join('')}
  })
  fs.writeFileSync('news.json', JSON.stringify({news},null,2)+'\n')
  console.log('News:', news.length)
}

async function main() {
  const posts = await loadPosts(CHANNEL)
  const promosMap = new Map()
  for (const p of posts) {
    for (const { code, modes } of extractEntries(p.text, p.codeTags)) {
      if (!promosMap.has(code)) {
        promosMap.set(code, { code, date: p.date, ts: p.ts, modes, rawImage: p.rawImage })
      }
    }
  }

  const promos = [...promosMap.values()].sort((a, b) => b.ts - a.ts).slice(0, MAX_PROMOS)
  if (!promos.length) throw Error('No codes, preserving previous mirror')
  fs.mkdirSync(IMG_DIR, { recursive: true })
  const keepFiles = new Set()

  for (const item of promos) {
    let localImageUrl = ''
    if (item.rawImage) {
      const safeName = item.code.replace(/[^A-Z0-9_-]/gi, '') + '.jpg'
      const dest = path.join(IMG_DIR, safeName)
      try {
        const imgRes = await fetch(item.rawImage, { signal: AbortSignal.timeout(6500), headers: { 'User-Agent': 'Mozilla/5.0' } })
        if (imgRes.ok && imgRes.headers.get('content-type')?.startsWith('image/')) {
          fs.writeFileSync(dest, Buffer.from(await imgRes.arrayBuffer()))
          keepFiles.add(safeName)
          localImageUrl = `${SITE_BASE}/promos/img/${safeName}`
        }
      } catch {}
    }
    const existing = item.code + '.jpg'
    if (!localImageUrl && fs.existsSync(path.join(IMG_DIR,existing))) {
      keepFiles.add(existing)
      localImageUrl = SITE_BASE + '/promos/img/' + existing
    }
    item.image = localImageUrl
    delete item.rawImage
  }

  // Remove stale thumbnails no longer in top list
  for (const f of fs.readdirSync(IMG_DIR)) {
    if (/^[A-Z0-9_-]+\.jpg$/.test(f) && !keepFiles.has(f)) {
      try { fs.unlinkSync(path.join(IMG_DIR, f)) } catch {}
    }
  }

  const payload = {
    channelUrl: `https://t.me/${CHANNEL}`,
    promos,
  }
  fs.writeFileSync(OUT_JSON, JSON.stringify(payload, null, 2) + '\n')
  console.log(`Updated promos.json: ${promos.length} promo codes, ${keepFiles.size} thumbnails`)
}

Promise.allSettled([updateNews(),main()]).then(results => {
  for(const r of results) if(r.status === 'rejected') { console.error(r.reason); process.exitCode=1 }
}).catch((err) => {
  console.error(err)
  process.exit(1)
})
