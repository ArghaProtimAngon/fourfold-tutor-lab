export const ROWS = 6
export const COLS = 7
export const ORDER = [3, 2, 4, 1, 5, 0, 6]
export const BASELINE = [.32, .17, .68, .2, .76, .25, .32, 0, 0, 0]
export const VISIBLE = [...BASELINE.slice(0, 7), .7, 0, 0]
const SCALE = [18, 20, 110, 20, 120, 65, 70]
const directions = [[0, 1], [1, 0], [1, 1], [1, -1]]
const windows = []
const byCell = Array.from({ length: 42 }, () => [])
for (let row = 0; row < ROWS; row++) {
  for (let col = 0; col < COLS; col++) {
    for (const [dy, dx] of directions) {
      const endRow = row + 3 * dy
      const endCol = col + 3 * dx
      if (endRow >= ROWS || endCol < 0 || endCol >= COLS) continue
      const line = Array.from({ length: 4 }, (_, i) => (row + i * dy) * COLS + col + i * dx)
      windows.push(line)
      for (const cell of line) byCell[cell].push(line)
    }
  }
}

export function rng(seed) {
  let value = seed >>> 0
  return () => {
    value = (value + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(value ^ (value >>> 15), value | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export class Board {
  cells = new Int8Array(42)
  heights = new Uint8Array(7)
  moves = []
  winner = 0
  line = []
  turn = 1

  constructor(moves = []) {
    for (const col of moves) this.play(col)
  }

  get finished() {
    return this.winner !== 0 || this.moves.length === 42
  }

  legal() {
    return this.finished ? [] : ORDER.filter(col => this.heights[col] < ROWS)
  }

  play(col) {
    if (this.finished || !Number.isInteger(col) || col < 0 || col >= COLS || this.heights[col] >= ROWS) {
      throw new Error('Illegal move')
    }
    const index = this.heights[col]++ * COLS + col
    this.cells[index] = this.turn
    this.moves.push(col)
    for (const line of byCell[index]) {
      if (line.every(cell => this.cells[cell] === this.turn)) {
        this.line = line
        this.winner = this.turn
        break
      }
    }
    this.turn = 3 - this.turn
    return index
  }

  undo() {
    const col = this.moves.pop()
    this.cells[--this.heights[col] * COLS + col] = 0
    this.turn = 3 - this.turn
    this.winner = 0
    this.line = []
  }
}

export function features(board, player) {
  const values = [0, 0, 0, 0, 0, 0, 0]
  for (let row = 0; row < ROWS; row++) {
    const center = board.cells[row * COLS + 3]
    values[0] += center === player ? 1 : center ? -1 : 0
  }
  for (const line of windows) {
    let own = 0
    let other = 0
    let playable = false
    for (const cell of line) {
      const piece = board.cells[cell]
      if (piece === player) own++
      else if (piece) other++
      else if (board.heights[cell % COLS] === Math.floor(cell / COLS)) playable = true
    }
    if (own && other) continue
    if (own === 2) values[1]++
    if (own === 3) values[playable ? 2 : 5]++
    if (other === 2) values[3]--
    if (other === 3) values[playable ? 4 : 6]--
  }
  return values
}

function dot(weights, values) {
  let total = 0
  for (let i = 0; i < values.length; i++) total += weights[i] * values[i]
  return total
}

const MATE = 100000
function search(board, player, depth, weights, alpha, beta) {
  if (board.winner) {
    const score = MATE - board.moves.length
    return board.winner === player ? score : -score
  }
  if (board.finished) return 0
  if (!depth) return dot(weights, features(board, player))
  const maximize = board.turn === player
  let best = maximize ? -Infinity : Infinity
  for (const col of board.legal()) {
    board.play(col)
    const score = search(board, player, depth - 1, weights, alpha, beta)
    board.undo()
    if (maximize) {
      best = Math.max(best, score)
      alpha = Math.max(alpha, best)
    } else {
      best = Math.min(best, score)
      beta = Math.min(beta, best)
    }
    if (beta <= alpha) break
  }
  return best
}

export function tutor(genome = BASELINE, depth = 3) {
  const weights = SCALE.map((scale, i) => scale * genome[i])
  return (board, random = Math.random) => {
    const player = board.turn
    const options = board.legal().map(col => {
      board.play(col)
      const score = search(board, player, depth - 1, weights, -Infinity, Infinity)
      const threats = genome[7] ? features(board, player)[2] : 0
      const immediate = board.winner === player
      board.undo()
      return { col, score, threats, immediate }
    })
    const best = Math.max(...options.map(option => option.score))
    if (best < -MATE / 2) return options.find(option => option.score === best).col
    if (best > MATE / 2) {
      const slower = options.filter(option => !option.immediate && option.score > MATE / 2)
      if (genome[8] && slower.length && random() < genome[8]) {
        return slower.reduce((a, b) => b.score > a.score ? b : a).col
      }
      return options.find(option => option.score === best).col
    }
    const close = options.filter(option => option.score >= best - 24 * genome[7] - 12 * genome[9])
    let choice = close[0]
    let value = -Infinity
    for (const option of close) {
      const score = option.score + 32 * genome[7] * option.threats + (genome[9] ? 20 * genome[9] * random() : 0)
      if (score > value) {
        choice = option
        value = score
      }
    }
    return choice.col
  }
}

export function remember(choose) {
  const cache = new Map()
  return (board, random) => {
    const key = board.cells.join('')
    if (cache.has(key)) return cache.get(key)
    const col = choose(board, random)
    if (cache.size >= 16000) cache.clear()
    cache.set(key, col)
    return col
  }
}

export const randomBot = (board, random) => {
  const legal = board.legal()
  return legal[Math.floor(random() * legal.length)]
}

export const benchmarks = [
  { name: 'Random', choose: randomBot },
  { name: 'Greedy', choose: tutor(BASELINE, 1) },
  { name: 'Minimax · depth 2', choose: tutor(BASELINE, 2) },
  { name: 'Minimax · depth 4', choose: tutor(BASELINE, 4) },
]

export function playGame(first, second, opening, seed) {
  const board = new Board(opening)
  const random = [rng(seed), rng(seed ^ 0xc2b2ae35)]
  while (!board.finished) {
    const index = board.turn - 1
    board.play((index === 0 ? first : second)(board, random[index]))
  }
  return board.winner
}

export function opening(random, length) {
  const board = new Board()
  while (!board.finished && board.moves.length < length) {
    const col = randomBot(board, random)
    board.play(col)
  }
  return board.moves
}

export function winningDrops(board, player) {
  return board.legal().filter(col => {
    const index = board.heights[col] * COLS + col
    return byCell[index].some(line => line.every(cell => cell === index || board.cells[cell] === player))
  })
}

export function learner(seed, heldOut = false) {
  const initializer = rng(seed)
  const weights = Array.from({ length: heldOut ? 8 : 7 }, () => (initializer() - .5) * .08)
  const vector = (board, player) => {
    const values = features(board, player).map(value => value / 6)
    if (heldOut) values.push(winningDrops(board, player).length / 3)
    return values
  }
  const predict = values => 1 / (1 + Math.exp(-dot(weights, values)))
  const update = (previous, target) => {
    const estimate = predict(previous)
    const step = (heldOut ? .65 : .9) * (target - estimate) * estimate * (1 - estimate)
    for (let index = 0; index < weights.length; index++) weights[index] += step * previous[index]
  }
  const choose = (board, random, explore = false) => {
    if (explore && random() < (heldOut ? .26 : .18)) return randomBot(board, random)
    const player = board.turn
    let choice
    let best = -Infinity
    for (const col of board.legal()) {
      board.play(col)
      const score = board.winner ? 2 : board.finished ? 0 : predict(vector(board, player))
      board.undo()
      if (score > best) {
        best = score
        choice = col
      }
    }
    return choice
  }
  const train = (opponent, games, seed) => {
    const random = rng(seed)
    const opponentRandom = rng(seed ^ 0x9e3779b9)
    for (let game = 0; game < games; game++) {
      const player = 1 + (game % 2)
      const board = new Board()
      let previous
      while (!board.finished) {
        if (board.turn !== player) {
          board.play(opponent(board, opponentRandom))
          continue
        }
        board.play(choose(board, random, true))
        if (board.finished) break
        const values = vector(board, player)
        if (previous) update(previous, predict(values))
        previous = values
      }
      if (previous) update(previous, Number(board.winner === player))
    }
  }
  return { choose, train }
}
