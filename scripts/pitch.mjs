import pptxgen from 'pptxgenjs'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
let dir = 'submission/'
const base = '112F38',
  green = '006D61',
  amber = 'F9C264',
  paper = 'F7F6EF',
  white = 'FFFFFF',
  light = 'A8E9CF',
  grey = '496069'
const esc = (t) =>
  String(t)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const url = 'gali-sanket.vercel.app/demo',
  repo = 'github.com/GauravSRC/gali-sanket'
const registry = JSON.parse(read('apps/web/public/results.json'))
const rows = registry.rows.filter((r) => r.family === 'All')
const lookup = (name) => rows.find((x) => x.policy === name).metrics
const g = lookup('GaliSanket'),
  c = lookup('Complaint first')
const num = (x) => x.toFixed(2),
  pct = (x) => (100 * x).toFixed(1) + '%'
const chartNote =
  'Averaged across settings, the 20% reserve trades immediate findings for more recently observed checkpoints.'
const credit = 'outlier   /   Gaurav Singh   /   IIT (BHU), Varanasi'
const css =
  '<style>@font-face{font-family:Inter;src:url(../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2)}@font-face{font-family:Noto;src:url(../node_modules/@fontsource-variable/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-wght-normal.woff2)}*{box-sizing:border-box}body{margin:0;font-family:Inter,Noto,Arial,sans-serif;color:#112f38}section{position:relative;break-after:page;overflow:hidden}section:last-child{break-after:auto}section>*{position:absolute}div{white-space:pre-line;line-height:1.22} @media screen{body{background:#bbb}section{margin:20px auto}}</style>'
async function print(browser, name, html, width = 1280, height = 720) {
  const file = dir + name + '.html'
  write(
    file,
    '<!doctype html><meta charset="utf-8"><title>GaliSanket · ' +
      name +
      '</title>' +
      css +
      '<style>@page{margin:0;size:' +
      width +
      'px ' +
      height +
      'px}section{width:' +
      width +
      'px;height:' +
      height +
      'px}</style>' +
      html,
  )
  const p = await browser.newPage({ viewport: { width, height } })
  await p.emulateMedia({ media: 'print' })
  const original = read(file, 'utf8')
  write(
    file,
    original.replaceAll(
      '../node_modules/',
      pathToFileURL(resolve('node_modules')).href + '/',
    ),
  )
  await p.goto(pathToFileURL(resolve(file)).href)
  write(file, original)
  await p.evaluate(() => document.fonts.ready)
  if (
    !(await p.evaluate(
      () =>
        [...document.images].every((i) => i.complete && i.naturalWidth > 0) &&
        Array.from(document.fonts).every((f) => f.status !== 'error'),
    ))
  )
    throw Error('Missing images or fonts in ' + name)
  const clipped = await p.evaluate(() =>
    Array.from(document.querySelectorAll('section>div'))
      .filter(
        (el) =>
          el.scrollHeight > el.clientHeight + 2 ||
          el.scrollWidth > el.clientWidth + 2,
      )
      .map((el) => el.innerText.slice(0, 50)),
  )
  if (clipped.length) throw Error('Text overflow in ' + name + ' ' + clipped)
  await p.pdf({
    path: dir + name + '.pdf',
    printBackground: true,
    preferCSSPageSize: true,
  })
  for (const [i, s] of (await p.locator('section').all()).entries()) {
    await s.screenshot({ path: '.cache/pages/' + name + i + '.png' })
    if (name === 'Pitch' && [3, 5].includes(i))
      await s.screenshot({
        path:
          dir +
          'screenshots/' +
          (i === 3 ? '12-architecture' : '13-policy-chart') +
          '.png',
      })
  }
  await p.close()
}
async function deck(browser, short, model) {
  const ppt = new pptxgen()
  ppt.layout = 'LAYOUT_WIDE'
  ppt.author = 'Gaurav Singh'
  ppt.title = 'GaliSanket'
  let html = '',
    page = '',
    slide,
    ink,
    muted,
    signal,
    bg
  function rect(x, y, w, h, color) {
    page +=
      '<span style="left:' +
      x +
      'px;top:' +
      y +
      'px;width:' +
      w +
      'px;height:' +
      h +
      'px;background:#' +
      color +
      '"></span>'
    slide.addShape('rect', {
      x: x / 96,
      y: y / 96,
      w: w / 96,
      h: h / 96,
      line: { transparency: 100 },
      fill: { color },
    })
  }
  function text(x, y, w, h, s, size = 24, color = ink, bold = false) {
    page +=
      '<div style="left:' +
      x +
      'px;top:' +
      y +
      'px;width:' +
      w +
      'px;height:' +
      h +
      'px;font-size:' +
      size +
      'px;font-weight:' +
      (bold ? 720 : 445) +
      ';color:#' +
      color +
      '">' +
      esc(s) +
      '</div>'
    slide.addText(s, {
      x: x / 96,
      y: y / 96,
      w: w / 96,
      h: h / 96,
      margin: 0,
      fontFace: 'Arial',
      fontSize: size * 0.73,
      color,
      bold,
      breakLine: false,
      valign: 'top',
      lineSpacingMultiple: 1,
      fit: 'shrink',
    })
  }
  function image(name, x, y, w) {
    const path = 'screenshots/' + name + '.png'
    page +=
      '<img src="' +
      path +
      '" style="left:' +
      x +
      'px;top:' +
      y +
      'px;width:' +
      w +
      'px"/>'
    slide.addImage({
      path: dir + path,
      x: x / 96,
      y: y / 96,
      w: w / 96,
      h: w / 144,
    })
  }
  function start(n, topic, title, dark = false) {
    slide = ppt.addSlide()
    bg = dark ? base : paper
    slide.background = { color: bg }
    ink = dark ? white : base
    muted = dark ? 'C3D9D6' : grey
    signal = dark ? light : green
    page = '<section style="background:#' + bg + '">'
    rect(60, 42, 24, 8, dark ? amber : green)
    text(
      100,
      32,
      850,
      32,
      'GALISANKET     /     ' + topic.toUpperCase(),
      18,
      signal,
      true,
    )
    text(
      1110,
      32,
      140,
      32,
      '0' + n + '  /  0' + (short ? 2 : 8),
      18,
      muted,
      true,
    )
    text(60, 89, 1160, 88, title, 45, ink, true)
  }
  function finish(note = credit) {
    rect(60, 647, 1160, 1, muted)
    text(60, 663, 1170, 42, note, 16, muted)
    html += page + '</section>'
  }
  function line(y, no, title, detail, width = 520) {
    text(60, y, 46, 42, no, 21, signal, true)
    text(113, y, width - 52, 49, title, 25, ink, true)
    text(113, y + 40, width - 54, 95, detail, 21, muted)
  }
  function flow(y, steps) {
    steps.forEach(([name, detail], i) => {
      const x = 60 + i * 296
      rect(x, y, 268, 152, i === 3 ? green : base)
      text(x + 20, y + 22, 237, 42, name, 23, white, true)
      text(x + 20, y + 65, 236, 80, detail, 19, light)
      if (i < 3) rect(x + 268, y + 68, 28, 7, 'E7A541')
    })
  }
  start(1, 'Street inspections', 'Which street gets the next visit?', true)
  image('02-desk', 553, 173, 663)
  text(60, 186, 455, 120, 'GaliSanket\nगली संकेत', 45, white, true)
  text(
    60,
    334,
    449,
    152,
    'Silence tells us little about a street. One crew must balance reported damage with places nobody has checked recently.',
    25,
    muted,
  )
  text(
    60,
    504,
    455,
    112,
    'Two queues. One shift.\nTravel, visits and return all count.',
    25,
    light,
    true,
  )
  finish(
    credit +
      '     •     Hack Uttar Pradesh 2026     •     Spatial Web & Smart Civic Infrastructure',
  )
  if (!short) {
    start(2, 'Workflow', 'From a repair claim to a recorded decision')
    image('09-outcome', 578, 183, 632)
    line(
      186,
      '01',
      'Resident',
      'Confirm a road concern in English, Hindi or Hinglish. Keep the private pin optional.',
    )
    line(
      330,
      '02',
      'Inspector',
      'The claim has a poor view. Visit Station Road and save what is visible, even offline.',
    )
    line(
      473,
      '03',
      'Reviewer',
      'Read the new evidence. Request action, ask for another view or reopen with reasons.',
    )
    finish(
      'FixMyStreet and DIGIT PGR already support civic reporting workflows. This prototype focuses on allocating limited inspection time.',
    )
    start(3, 'Decision policy', 'Make the cost of exploration visible')
    flow(191, [
      ['01   Frame', 'Linked concerns + old or unknown units'],
      ['02   Reserve', 'Required route first, then seeded audits'],
      ['03   Insert', 'Value per added travel + service minute'],
      ['04   Recheck', 'Recompute directed cost and reject overruns'],
    ])
    text(60, 402, 540, 65, 'What changes at 20%?', 33, green, true)
    text(
      60,
      470,
      525,
      147,
      'The reserve uses time left after mandatory stops. Whole visits can overshoot. The desk names displaced stops at the same budget.',
      24,
    )
    text(664, 402, 530, 65, 'What counts as covered?', 33, green, true)
    text(
      664,
      470,
      515,
      145,
      'Only a completed, scoped observation. Driving past or scheduling a checkpoint leaves its condition unknown.',
      24,
    )
    finish(
      'Version 1 • Directed heuristic with a small exact comparator. Feasibility filtering prevents unbiased prevalence estimates.',
    )
    start(4, 'Architecture', 'Keep the field workflow available offline')
    flow(193, [
      ['React PWA', 'Local fonts, schematic map and list'],
      ['Planner worker', 'Shared TypeScript rules and travel costs'],
      ['IndexedDB', 'Drafts, events and recoverable uploads'],
      ['Human review', 'Revision check and activity history'],
    ])
    text(60, 398, 550, 54, 'Optional private workspace', 31, green, true)
    text(
      60,
      460,
      515,
      165,
      'Supabase Auth, row policies and short-lived media access. A cloud receipt follows both upload and event acceptance.',
      24,
    )
    text(650, 398, 550, 54, 'Optional assistance', 31, green, true)
    text(
      650,
      460,
      540,
      165,
      'Gemini proposes text fields with consent. ONNX runs locally after a validated model is active. Manual entry remains available.',
      24,
    )
    finish(
      'Browser-local public demo • Zero keys required • Separate model and private evidence storage',
    )
    start(5, 'Computer vision', 'Validate the artifact before trusting a score')
    flow(190, [
      ['RDD2022 India', 'Group exact and near duplicates before split'],
      ['SSDLite 320', 'Four labels plus background'],
      ['Calibrate', 'Separate validation, calibration and test'],
      ['Browser gate', 'Pixels, raw heads and box decoding'],
    ])
    text(60, 395, 530, 50, 'Keep the negatives', 32, green, true)
    text(
      60,
      458,
      530,
      153,
      'Valid empty XMLs teach background through a bounded hard-negative term. Missing or unsupported-only cases stay separate.',
      23,
    )
    text(650, 395, 550, 50, 'Current detector status', 32, green, true)
    text(
      650,
      455,
      550,
      184,
      model + ' Verify manually. Scores cannot certify safety.',
      22,
    )
    finish(
      'Arya et al., RDD2022 • doi.org/10.6084/m9.figshare.21431547.v1 • Internal grouped holdout, separate from challenge test',
    )
  }
  start(
    short ? 2 : 6,
    'Measured in simulation',
    'More recent coverage, fewer immediate finds',
  )
  text(
    60,
    170,
    1130,
    68,
    short ? 'React PWA with offline field records. ' + model : chartNote,
    22,
    grey,
  )
  text(60, 255, 270, 35, 'Policy', 18, grey, true)
  text(343, 255, 480, 35, 'Findings / shift   [95% interval]', 18, grey, true)
  text(890, 255, 330, 35, 'Recent coverage', 18, grey, true)
  rows.slice(0, 7).forEach(({ metrics: m, policy }, i) => {
    const y = 298 + i * 41,
      d = m.discoveries,
      v = m.coverage[0],
      highlight = i === 6
    text(60, y, 270, 35, policy, 20, highlight ? green : base, highlight)
    rect(343, y + 5, Math.round(d[0] * 108), 15, highlight ? green : '7CA29E')
    text(
      607,
      y,
      270,
      36,
      num(d[0]) + '   [' + num(d[1]) + ', ' + num(d[2]) + ']',
      19,
      ink,
      highlight,
    )
    rect(890, y + 5, v * 392, 15, highlight ? 'C47814' : 'DDB275')
    text(1110, y, 115, 35, pct(v), 19, ink, highlight)
  })
  text(
    60,
    601,
    1155,
    42,
    '30 paired seeds per setting  /  nine scenarios  /  three budgets  /  bootstrap by seed  /  no field impact claim',
    18,
    green,
    true,
  )
  finish(
    short
      ? credit + '    •    ' + url
      : 'apps/web/public/results.json • ' +
          registry.sha.slice(0, 10) +
          ' • Intervals and reserve sensitivity in /evidence',
  )
  if (!short) {
    start(7, 'Feasibility', 'Start with one consenting facilities team')
    line(
      196,
      '01',
      'Agree on scope',
      'Map short inspection units, confirm access and set retention and escalation rules.',
      570,
    )
    line(
      336,
      '02',
      'Shadow existing shifts',
      'Compare predicted and logged minutes. Review missed concerns and failed visits.',
      570,
    )
    line(
      478,
      '03',
      'Decide with the crew',
      'Measure workload and coverage. Stop if the workflow increases risk or privacy exposure.',
      570,
    )
    rect(690, 185, 515, 419, base)
    text(725, 219, 452, 56, 'Working today', 32, light, true)
    text(
      725,
      286,
      432,
      138,
      'A noncommercial Vercel demo with illustrative streets, browser-local edits and a captioned walkthrough.',
      24,
      white,
    )
    text(
      725,
      449,
      433,
      132,
      'A paying rollout would need validated roads, hosting review, consent and an accountable operator.',
      23,
      light,
    )
    finish(
      'Unvalidated pilot hypothesis • No institutional commitment, real repair savings or government integration claimed.',
    )
    start(8, 'Team outlier', 'Try the shift. Challenge the tradeoff.', true)
    image('04-comparison', 600, 196, 604)
    text(60, 199, 495, 90, 'Gaurav Singh\nIIT (BHU), Varanasi', 32, white, true)
    text(
      60,
      315,
      498,
      130,
      'We are seeking a small, consenting pilot to compare estimated travel, useful findings and actual coverage.',
      24,
      muted,
    )
    text(60, 478, 530, 45, url, 23, light, true)
    text(
      60,
      528,
      530,
      76,
      repo + '\nVideo in submission/GaliSanket.mp4',
      20,
      muted,
    )
    finish(
      'Independent Hack Uttar Pradesh 2026 prototype    /    Spatial Web & Smart Civic Infrastructure',
    )
  }
  const name = short ? 'Summary' : 'Pitch'
  await ppt.writeFile({ fileName: dir + name + '.pptx' })
  await print(browser, name, html)
}
export async function pitch(model, output = 'submission') {
  dir = output + '/'
  mkdirSync('.cache/pages', { recursive: true })
  const browser = await chromium.launch()
  try {
    await deck(browser, false, model)
    await deck(browser, true, model)
    const pages = [
      [
        'A shift is a scarce resource',
        'GaliSanket · गली संकेत',
        'A queue sorted by complaint volume can send a crew repeatedly to a busy corridor. A street with no reports may simply have no recent observation. A supervisor needs to know what fits in one shift, which visits are displaced and what the next inspector should collect.',
        'A concrete workflow',
        'In the illustrative six-zone grid, a resident describes a pothole and confirms the location. Linked reports preserve the original submissions. A supervisor sets minutes and an exploration share. A crew member visits a checkpoint, records the actual scope and can store the result offline. An obstructed view cannot establish the absence of damage. A reviewer records a reason, requests follow-up or reopens the issue.',
        'The contribution',
        'Civic reporting and complaint review already exist in FixMyStreet and DIGIT PGR. GaliSanket combines a queue for known concerns with another for missing evidence. It displays a matched-budget alternative and the explicit cost of randomized inspection. This is a planning aid for a consenting facilities team. No authority receives an automated complaint.',
      ],
      [
        'Method and evidence',
        'A transparent allocation rule',
        'A common frame preserves required tasks and cycles across queues and zones. Directed shortest paths convert metres into estimated minutes. After mandatory travel, service and depot return, a seeded shuffle selects whole audit visits up to a best-effort target. Remaining stops compete on declared value per extra minute. Each proposed reversal is fully recosted. A small exact solver checks toy cases only.',
        'Field architecture',
        'The browser precaches the shell, fonts, schematic network and rules. A worker runs the same TypeScript planner as the evaluator. IndexedDB keeps drafts, observations and outbox state. Authenticated workspaces can reserve private media paths before appending a revision-checked event. Local acknowledgements stay distinct from server receipts.',
        'Image evidence',
        'The India training archive is grouped by exact and perceptual similarity. Four partitions separate fitting, validation, calibration and internal testing. SSDLite uses four surface labels plus background. The app validates preprocessing, logits and decoded boxes in WASM before activation. ' +
          model,
      ],
      [
        'Results and next step',
        'The opportunity cost is measurable',
        'Across the simulated worlds, complaint-first averaged ' +
          num(c.discoveries[0]) +
          ' discoveries per shift and ' +
          pct(c.coverage[0]) +
          ' recently observed checkpoints. The 20% policy averaged ' +
          num(g.discoveries[0]) +
          ' discoveries [' +
          num(g.discoveries[1]) +
          ', ' +
          num(g.discoveries[2]) +
          '] and ' +
          pct(g.coverage[0]) +
          ' coverage. The lower immediate yield matters. Reducing the reserve is reasonable when known concerns dominate.',
        'What the comparison supports',
        'The registry uses 30 paired seeds per scenario and budget with 500 bootstrap resamples. It includes all seven policies and exploration sensitivity. Reporting probabilities, geography and visit completion are simulated. Feasibility filters bias audit inclusion. Neither demographic fairness nor field savings can be inferred.',
        'A testable pilot',
        'Ask one consenting team to define real units, record travel and service time, and compare shadow plans before operational use. Obtain privacy approval and define deletion procedures first. The public PWA requires no account. Auth, storage and optional Gemini need separate configuration. Commercial use needs an appropriate hosting agreement.',
      ],
    ]
    const html = pages
      .map(
        ([label, title, intro, h1, a, h2, b], i) =>
          '<section style="background:white;padding:0"><div style="left:58px;top:54px;width:700px;height:1015px;font-size:19px;line-height:1.46"><b style="color:#006d61">GALISANKET   /   ABSTRACT   /   0' +
          (i + 1) +
          '   •   ' +
          label +
          '</b><h1 style="font-size:36px;line-height:1.2;margin:26px 0">' +
          title +
          '</h1><p>' +
          intro +
          '</p><h3>' +
          h1 +
          '</h3><p>' +
          a +
          '</p>' +
          (i === 1
            ? '<svg width="685" height="74" viewBox="0 0 685 74">' +
              ['Intake', 'Local plan', 'Field log', 'Review']
                .map(
                  (s, j) =>
                    '<rect x="' +
                    j * 173 +
                    '" y="6" width="149" height="56" rx="8" fill="#15373c"/><text x="' +
                    (74 + j * 173) +
                    '" y="41" text-anchor="middle" fill="#fff" font-size="17">' +
                    s +
                    '</text>' +
                    (j === 3
                      ? ''
                      : '<path d="M' +
                        (149 + j * 173) +
                        ' 34h24" stroke="#c88626" stroke-width="5"/>'),
                )
                .join('') +
              '</svg>'
            : '') +
          '<h3>' +
          h2 +
          '</h3><p>' +
          b +
          '</p><p style="font-size:15px;color:#006d61">' +
          [
            credit + ' • Spatial Web & Smart Civic Infrastructure',
            'Arya et al. • RDD2022, Figshare 21431547.v1 • Internal holdout only',
            'Simulation registry ' +
              registry.sha.slice(0, 10) +
              ' • ' +
              repo +
              ' • ' +
              url,
          ][i] +
          '</p></div></section>',
      )
      .join('')
    await print(browser, 'Abstract', html, 816, 1120)
  } finally {
    await browser.close()
  }
}
if (process.argv[1]?.endsWith('pitch.mjs')) {
  const entry = JSON.parse(read('data/manifests/model-result.json'))
  await pitch(
    entry.summaryText ||
      'Development preview only. No evaluated model is active.',
  )
}
