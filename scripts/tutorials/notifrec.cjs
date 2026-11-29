// records the illustrated "turn on notifications" video from notif.html (served locally)
const { chromium } = require('playwright')
const fs = require('fs')
const [L, out] = process.argv.slice(2)
;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  await p.goto(`http://localhost:8765/notif.html?lang=${L}`); await p.waitForLoadState('networkidle'); await p.waitForTimeout(800)
  const frameDir = `${out}/frames-notify-${L}`; fs.mkdirSync(frameDir, { recursive: true })
  const frames = []
  const cdp = await ctx.newCDPSession(p)
  cdp.on('Page.screencastFrame', f => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    const file = `${frameDir}/${String(frames.length).padStart(5, '0')}.jpg`
    fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push({ file, t: f.metadata.timestamp })
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 })
  await p.evaluate(() => window.__start())
  await p.waitForFunction(() => window.__done, null, { timeout: 120000 })
  await p.waitForTimeout(300)
  await cdp.send('Page.stopScreencast')
  await b.close()
  const lines = ['ffconcat version 1.0']
  frames.forEach((f, k) => { const n = frames[k + 1]; lines.push(`file '${f.file}'`, `duration ${Math.max(0.033, n ? n.t - f.t : 1).toFixed(3)}`) })
  lines.push(`file '${frames[frames.length - 1].file}'`)
  fs.writeFileSync(`${frameDir}/list.txt`, lines.join('\n'))
  console.log('recorded notify', L, frames.length)
})()
