import { BASELINE, VISIBLE, Board, benchmarks, learner, opening, playGame, randomBot, remember, rng, tutor } from './engine.mjs'

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length
const clamp = value => Math.max(0, Math.min(1, value))
export const QUICK = { population: 10, generations: 4, practice: 36, replicas: 3, matches: 8, margin: .05 }
export const FULL = { population: 40, generations: 100, practice: 300, replicas: 5, matches: 24, finalMatches: 1000, margin: .05 }

// Exhaustive backward search is affordable on the final eight empty squares.
function exactResult(board, player, memo) {
  if (board.finished) return board.winner ? (board.winner === player ? 1 : -1) : 0
  const key = board.cells.join('')
  if (memo.has(key)) return memo.get(key)
  const maximizing = board.turn === player
  let best = maximizing ? -1 : 1
  for (const col of board.legal()) {
    board.play(col)
    const result = exactResult(board, player, memo)
    board.undo()
    best = maximizing ? Math.max(best, result) : Math.min(best, result)
    if (best === (maximizing ? 1 : -1)) break
  }
  memo.set(key, best)
  return best
}

export function puzzles(seed, count) {
  const random = rng(seed)
  const result = []
  const seen = new Set()
  for (let attempt = 0; result.length < count && attempt < count * 500; attempt++) {
    const moves = opening(random, 34 + (attempt % 2))
    const board = new Board(moves)
    const key = board.cells.join('')
    if (board.finished || seen.has(key)) continue
    seen.add(key)
    const values = board.legal().map(col => {
      const player = board.turn
      board.play(col)
      const value = exactResult(board, player, new Map())
      board.undo()
      return { col, value }
    })
    const best = Math.max(...values.map(move => move.value))
    const optimal = values.filter(move => move.value === best).map(move => move.col)
    if (optimal.length < values.length) result.push({ moves, optimal })
  }
  if (result.length !== count) throw new Error('Could not generate the endgame assessment.')
  return result
}

function openings(seed, count) {
  const random = rng(seed)
  const positions = [[]]
  const seen = new Set()
  while (positions.length < count) {
    const moves = opening(random, 2 + Math.floor(random() * 6))
    const board = new Board(moves)
    const key = board.cells.join('') + board.turn
    if (board.finished || seen.has(key)) continue
    seen.add(key)
    positions.push(moves)
  }
  return positions
}

function matchScore(choose, opponents, positions, seed, draws) {
  return opponents.map((bot, botIndex) => {
    let points = 0
    for (let i = 0; i < positions.length; i++) {
      const gameSeed = (seed + 31 * i + 101 * botIndex) >>> 0
      const a = playGame(choose, bot.choose, positions[i], gameSeed)
      const b = playGame(bot.choose, choose, positions[i], gameSeed)
      points += Number(a === 1) + Number(b === 2)
      if (draws) points += .5 * (Number(a === 0) + Number(b === 0))
    }
    return { name: bot.name, score: points / (2 * positions.length) }
  })
}

function skill(student, opponents, positions, questions, seed) {
  const wins = average(matchScore(student.choose, opponents, positions, seed, false).map(bot => bot.score))
  const random = rng(seed)
  const optimal = average(questions.map(({ moves, optimal }) => Number(optimal.includes(student.choose(new Board(moves), random)))))
  return { wins, optimal }
}

function evaluator(seed, config, heldOut = false) {
  const opponents = benchmarks.map(bot => bot.choose === randomBot ? bot : { ...bot, choose: remember(bot.choose) })
  if (heldOut) {
    opponents.push({ name: 'Minimax · depth 3', choose: remember(tutor([.24, .55, .82, .38, .96, .35, .38, 0, 0, 0], 3)) })
  }
  const positions = openings(seed + 143, config.matches / 2)
  const skillPositions = openings(seed + 274, heldOut ? 4 : 2)
  const questions = puzzles(seed + 599, heldOut ? 28 : 20)
  const before = Array.from({ length: config.replicas }, (_, index) => {
    const learnerSeed = seed + index * 691
    return skill(learner(learnerSeed, heldOut), opponents, skillPositions, questions, learnerSeed)
  })
  return (label, genome, choose = tutor(genome)) => {
    const byBot = matchScore(choose, opponents, positions, seed, true)
    const gains = before.map((initial, index) => {
      const learnerSeed = seed + index * 691
      const student = learner(learnerSeed, heldOut)
      student.train(choose, config.practice, learnerSeed + 277)
      const after = skill(student, opponents, skillPositions, questions, learnerSeed)
      return { wins: after.wins - initial.wins, optimal: after.optimal - initial.optimal }
    })
    const winGain = average(gains.map(gain => gain.wins))
    const moveGain = average(gains.map(gain => gain.optimal))
    return { label, genome, strength: average(byBot.map(bot => bot.score)), gain: (winGain + moveGain) / 2, winGain, moveGain, byBot }
  }
}

function violation(candidate, floor) {
  return Math.max(0, floor - candidate.strength)
}

function dominates(left, right, floor) {
  const a = violation(left, floor)
  const b = violation(right, floor)
  if (a !== b) return a < b
  return left.strength >= right.strength && left.gain >= right.gain &&
    (left.strength > right.strength || left.gain > right.gain)
}

function rank(population, floor) {
  const pending = new Set(population)
  const fronts = []
  while (pending.size) {
    const front = [...pending].filter(candidate => ![...pending].some(other => dominates(other, candidate, floor)))
    for (const candidate of front) {
      pending.delete(candidate)
      candidate.rank = fronts.length
      candidate.distance = 0
    }
    for (const key of ['strength', 'gain']) {
      const ordered = [...front].sort((a, b) => a[key] - b[key])
      const span = ordered.at(-1)[key] - ordered[0][key]
      if (!span && front.length > 2) continue
      ordered[0].distance = ordered.at(-1).distance = Infinity
      for (let i = 1; i < ordered.length - 1; i++) {
        ordered[i].distance += (ordered[i + 1][key] - ordered[i - 1][key]) / span
      }
    }
    fronts.push(front)
  }
  return fronts
}

const preference = (a, b) => a.rank - b.rank || (a.distance === b.distance ? 0 : b.distance - a.distance)

function breed(left, right, random) {
  return left.map((value, index) => {
    const other = right[index]
    const draw = random()
    const beta = draw < .5 ? (2 * draw) ** (1 / 16) : (1 / (2 * (1 - draw))) ** (1 / 16)
    const direction = random() < .5 ? 1 : -1
    let child = clamp((value + other + direction * beta * (value - other)) / 2)
    if (random() < 1 / left.length) {
      const point = random()
      if (point < .5) {
        child += (2 * point + (1 - 2 * point) * (1 - child) ** 21) ** (1 / 21) - 1
      } else {
        child += 1 - (2 * (1 - point) + 2 * (point - .5) * child ** 21) ** (1 / 21)
      }
    }
    return clamp(child)
  })
}

export function runExperiment(seed, configuration = QUICK, progress = () => {}) {
  const config = { ...configuration }
  const random = rng(seed)
  const evaluate = evaluator(seed, config)
  const baseline = evaluate('Standard minimax', BASELINE)
  const visible = evaluate('Visible-threat tutor', VISIBLE)
  const control = evaluate('Random practice', null, randomBot)
  const floor = baseline.strength - config.margin
  let population = [baseline, visible]
  let next = 1
  const evaluateGenome = genome => evaluate('Policy ' + next++, genome)
  while (population.length < config.population) {
    population.push(evaluateGenome(BASELINE.map((value, i) => i < 7 ? clamp(value + (random() - .5) * .55) : random())))
  }
  const candidates = [...population]
  rank(population, floor)
  for (let generation = 1; generation <= config.generations; generation++) {
    progress({ phase: 'Evolving policies', current: generation - 1, total: config.generations })
    const select = () => {
      const left = population[Math.floor(random() * population.length)]
      const right = population[Math.floor(random() * population.length)]
      return preference(left, right) <= 0 ? left : right
    }
    const children = Array.from({ length: config.population }, () => evaluateGenome(breed(select().genome, select().genome, random)))
    candidates.push(...children)
    population = rank([...population, ...children], floor).flatMap(front => front.sort(preference)).slice(0, config.population)
  }
  const front = rank(population, floor)[0]
  const finalists = [...front].filter(policy => !violation(policy, floor))
  const holdout = evaluator((seed ^ 0x85ebca6b) >>> 0, { ...config, matches: config.finalMatches ?? Math.max(12, config.matches) }, true)
  progress({ phase: 'Checking finalists on fresh games', current: config.generations, total: config.generations })
  const heldBaseline = holdout(baseline.label, BASELINE)
  const heldFloor = heldBaseline.strength - config.margin
  const retested = finalists.map(policy => policy === baseline ? heldBaseline : holdout(policy.label, policy.genome))
  const eligible = [heldBaseline, ...retested.filter(policy => policy !== heldBaseline)]
    .filter(policy => !violation(policy, heldFloor))
    .sort((a, b) => b.gain - a.gain || b.strength - a.strength)
  return { seed, config, baseline, visible, control, floor, candidates, front, heldBaseline, heldFloor, retested, selected: eligible[0] }
}
