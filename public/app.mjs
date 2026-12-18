import { BASELINE, VISIBLE, Board, randomBot, tutor, winningDrops } from './engine.mjs'

const get = id => document.getElementById(id)
const boardElement = get('board')
const opponentSelect = get('opponent')
const firstPlayer = get('first-player')
const gameStatus = get('game-status')
const coachTitle = get('coach-title')
const coachNote = get('coach-note')
const hint = get('hint')
const run = get('run')
const seedInput = get('seed')
const runStatus = get('run-status')
const progress = get('progress')
const download = get('download')
const plot = get('plot')
const detail = get('result-detail')
const resultTable = get('result-table')
const description = {
  visible: 'Looks for clear threats among moves with similar evaluations.',
  baseline: 'Looks three moves ahead using fixed board-scoring weights.',
  random: 'Chooses uniformly from the legal columns.',
  evolved: 'Uses the policy selected by the latest experiment.',
}
let board
let human
let last = -1
let suggestion = -1
let pending
let worker
let result
let evolved
let gameOpponent

const columns = Array.from({ length: 7 }, (_, col) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'column'
  const label = document.createElement('span')
  label.className = 'column-label'
  label.textContent = col + 1
  button.append(label)
  const slots = Array.from({ length: 6 }, () => {
    const slot = document.createElement('span')
    slot.className = 'slot'
    slot.setAttribute('aria-hidden', 'true')
    button.append(slot)
    return slot
  })
  button.addEventListener('click', () => playerMove(col))
  boardElement.append(button)
  return { button, slots }
})

function activeView() {
  return location.hash === '#lab' ? 'lab' : 'play'
}

function navigate() {
  const view = activeView()
  for (const name of ['play', 'lab']) {
    get(name).hidden = name !== view
    const link = document.querySelector('[data-view="' + name + '"]')
    if (name === view) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  if (view === 'lab') drawPlot()
  window.scrollTo(0, 0)
}

const say = (title, note) => {
  coachTitle.textContent = title
  coachNote.textContent = note
}

function renderBoard() {
  const yours = board.turn === human
  const legal = board.legal()
  columns.forEach(({ button, slots }, col) => {
    button.setAttribute('aria-disabled', String(!yours || !legal.includes(col)))
    button.classList.toggle('suggested', suggestion === col)
    const contents = []
    slots.forEach((slot, offset) => {
      const index = (5 - offset) * 7 + col
      const piece = board.cells[index]
      slot.className = 'slot'
      if (piece) {
        slot.classList.add(piece === human ? 'player' : 'opponent')
        contents.unshift(piece === human ? 'your disc' : 'tutor disc')
      }
      if (board.line.includes(index)) slot.classList.add('won')
      if (index === last) slot.classList.add('last')
    })
    button.setAttribute('aria-label', 'Column ' + (col + 1) + ', ' + (contents.join(', ') || 'empty'))
  })
  get('move-count').textContent = String(board.moves.length).padStart(2, '0')
  gameStatus.textContent = board.finished
    ? (board.winner ? (board.winner === human ? 'You win!' : 'Tutor wins') : 'It’s a draw')
    : (yours ? 'Your turn' : 'Tutor’s turn')
  hint.disabled = !yours || board.finished
}

function coachAfterMove() {
  if (board.finished) {
    if (board.winner) {
      say('FOUR IN A ROW', board.winner === human ? 'You completed the line highlighted on the board.' : 'The highlighted discs show how the tutor connected four.')
    } else say('BOARD FULL', 'Both players used all 42 spaces. Start a new game to try another strategy.')
    return
  }
  if (board.turn !== human) return
  const wins = winningDrops(board, human)
  const blocks = winningDrops(board, 3 - human)
  if (wins.length) say('A WINNING MOVE', 'You can connect four this turn. Look for three of your discs and an open space.')
  else if (blocks.length) say('WATCH THE THREAT', 'The tutor can connect four on its next turn. Look for a column you can block.')
  else say('LOOK A MOVE AHEAD', 'Before dropping a disc, check which space it opens up for the tutor.')
}

function playMove(col) {
  suggestion = -1
  last = board.play(col)
  renderBoard()
  coachAfterMove()
}

function queueTutor() {
  if (board.finished || board.turn === human) return
  pending = setTimeout(() => {
    playMove(gameOpponent(board, Math.random))
  }, 320)
}

function playerMove(col) {
  if (board.turn !== human || !board.legal().includes(col)) return
  playMove(col)
  queueTutor()
}

function newGame() {
  clearTimeout(pending)
  board = new Board()
  human = Number(firstPlayer.value)
  const type = opponentSelect.value
  gameOpponent = type === 'random' ? randomBot : tutor(type === 'evolved' ? evolved : type === 'visible' ? VISIBLE : BASELINE)
  last = suggestion = -1
  get('opponent-description').textContent = description[type]
  say('START IN THE CENTER', 'The middle column gives your discs more ways to connect four.')
  renderBoard()
  queueTutor()
}

hint.addEventListener('click', () => {
  const wins = winningDrops(board, human)
  const blocks = winningDrops(board, 3 - human)
  suggestion = wins[0] ?? blocks[0] ?? tutor(BASELINE, 4)(board, Math.random)
  const purpose = wins.length ? 'connects four' : blocks.length ? 'blocks an immediate threat' : 'is the minimax suggestion'
  say('TRY COLUMN ' + (suggestion + 1), 'That move ' + purpose + '.')
  renderBoard()
})
get('reset').addEventListener('click', newGame)
opponentSelect.addEventListener('change', newGame)
firstPlayer.addEventListener('change', newGame)
window.addEventListener('keydown', event => {
  if (activeView() !== 'play' || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.matches('input, select, textarea, [contenteditable]')) return
  if (/^[1-7]$/.test(event.key)) playerMove(Number(event.key) - 1)
})
window.addEventListener('hashchange', navigate)

const chart = document.createElement('canvas')
chart.className = 'chart'
chart.setAttribute('role', 'img')
const empty = document.createElement('div')
empty.className = 'plot-empty'
empty.textContent = 'Your results will appear here.'
plot.append(chart, empty)

const percent = value => (100 * value).toFixed(1) + '%'
const points = value => (value > 0 ? '+' : '') + (100 * value).toFixed(1) + ' pp'

function drawPlot() {
  const { width, height } = plot.getBoundingClientRect()
  if (!width) return
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  chart.width = width * ratio
  chart.height = height * ratio
  chart.setAttribute('aria-label', result ? 'Playing strength versus learner improvement. Summary and finalist statistics follow.' : 'Awaiting experiment data')
  empty.hidden = !!result
  const ctx = chart.getContext('2d')
  ctx.scale(ratio, ratio)
  const left = 48, top = 18, right = width - 16, bottom = height - 52
  const data = result ? [...result.candidates, result.control] : []
  const low = Math.floor(Math.min(-.1, ...data.map(item => item.gain)) * 10) / 10
  const high = Math.ceil(Math.max(.2, ...data.map(item => item.gain)) * 10) / 10
  const x = value => left + value * (right - left)
  const y = value => bottom - (value - low) / (high - low) * (bottom - top)
  ctx.font = '11px system-ui'
  ctx.lineWidth = 1
  for (let i = 0; i <= 4; i++) {
    const strength = i / 4
    const gain = low + (high - low) * strength
    ctx.strokeStyle = '#dce5de'
    ctx.beginPath()
    ctx.moveTo(x(strength), top)
    ctx.lineTo(x(strength), bottom)
    ctx.moveTo(left, y(gain))
    ctx.lineTo(right, y(gain))
    ctx.stroke()
    ctx.fillStyle = '#52615b'
    ctx.textAlign = 'center'
    ctx.fillText(Math.round(100 * strength) + '%', x(strength), bottom + 16)
    ctx.textAlign = 'right'
    ctx.fillText(Math.round(100 * gain) + ' pp', left - 6, y(gain) + 3)
  }
  ctx.textAlign = 'center'
  ctx.fillText('Playing strength', (left + right) / 2, height - 12)
  ctx.textAlign = 'left'
  ctx.fillText('Learner improvement', left, 11)
  if (!result) return
  ctx.strokeStyle = '#8b6733'
  ctx.setLineDash([4, 3])
  ctx.beginPath()
  ctx.moveTo(x(result.floor), top)
  ctx.lineTo(x(result.floor), bottom)
  ctx.stroke()
  ctx.setLineDash([])
  const front = [...result.front].sort((a, b) => a.strength - b.strength)
  ctx.strokeStyle = '#268258'
  ctx.lineWidth = 2
  ctx.beginPath()
  front.forEach((policy, i) => {
    if (i === 0) ctx.moveTo(x(policy.strength), y(policy.gain))
    else ctx.lineTo(x(policy.strength), y(policy.gain))
  })
  ctx.stroke()
  const dot = (item, color, radius) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x(item.strength), y(item.gain), radius, 0, Math.PI * 2)
    ctx.fill()
  }
  data.forEach(item => dot(item, '#839b8d99', 3.5))
  front.forEach(item => dot(item, '#20734f', 5))
  dot(result.baseline, '#8a5b18', 5)
}

function tableRow(table, cells, header = false) {
  const row = table.insertRow()
  for (const text of cells) {
    const cell = document.createElement(header ? 'th' : 'td')
    if (header) cell.scope = 'col'
    cell.textContent = text
    row.append(cell)
  }
}

function showResults() {
  const { selected, heldBaseline } = result
  evolved = selected.genome
  opponentSelect.querySelector('[value="evolved"]').disabled = false
  const summary = document.createElement('p')
  summary.textContent = selected.label + ' was selected on the final check. Its score was ' +
    percent(selected.strength) + ' for strength and ' + points(selected.gain) +
    ' for learner improvement. The baseline measured ' + percent(heldBaseline.strength) +
    ' and ' + points(heldBaseline.gain) + ' on the same check.'
  const legend = document.createElement('p')
  legend.className = 'small'
  legend.textContent = 'Green marks the Pareto front. The dashed line marks the strength floor on the search games.'
  const button = document.createElement('button')
  button.className = 'button secondary compact'
  button.textContent = 'Play the selected tutor'
  button.addEventListener('click', () => {
    opponentSelect.value = 'evolved'
    newGame()
    location.hash = 'play'
  })
  detail.replaceChildren(summary, legend, button)
  const table = document.createElement('table')
  tableRow(table.createTHead(), ['Policy · search games', 'Strength', 'Teaching'], true)
  const body = table.createTBody()
  for (const policy of [result.control, result.baseline, result.visible, ...result.front.filter(item => /^Policy /.test(item.label))]) {
    tableRow(body, [policy.label, percent(policy.strength), points(policy.gain)])
  }
  resultTable.replaceChildren(table)
  download.disabled = false
  drawPlot()
}

function stopWorker(message) {
  worker?.terminate()
  worker = undefined
  run.disabled = false
  get('progress-wrap').hidden = true
  runStatus.textContent = message
}

run.addEventListener('click', () => {
  if (!seedInput.reportValidity()) return
  run.disabled = true
  progress.value = 0
  get('progress-wrap').hidden = false
  runStatus.textContent = 'Measuring the baseline policies…'
  try {
    worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (data.progress) {
        progress.value = data.progress.current
        runStatus.textContent = data.progress.phase + '…'
      } else if (data.error) stopWorker(data.error)
      else {
        result = data.result
        stopWorker('Finished · seed ' + result.seed)
        showResults()
      }
    }
    worker.onerror = () => stopWorker('The experiment could not start. Reload the page and try again.')
    worker.postMessage({ seed: seedInput.valueAsNumber })
  } catch {
    stopWorker('The experiment could not start. Reload the page and try again.')
  }
})
get('cancel').addEventListener('click', () => stopWorker('Experiment canceled.'))
download.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'fourfold-' + result.seed + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})
new ResizeObserver(drawPlot).observe(plot)
newGame()
navigate()
