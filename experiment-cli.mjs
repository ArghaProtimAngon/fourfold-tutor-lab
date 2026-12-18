import { writeFile } from 'node:fs/promises'
import { FULL, QUICK, runExperiment } from './public/experiment.mjs'

const [mode = 'quick', seedText = '4242', output = 'fourfold-results.json'] = process.argv.slice(2)
const seed = Number(seedText)
if (!['quick', 'full'].includes(mode) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
  console.error('Usage: node experiment-cli.mjs [quick|full] [seed 0–4294967295] [results.json]')
  process.exit(1)
}
const result = runExperiment(seed, mode === 'full' ? FULL : QUICK, ({ phase, current, total }) => {
  console.log(phase + ' (' + current + '/' + total + ')')
})
await writeFile(output, JSON.stringify(result, null, 2))
console.log('Selected ' + result.selected.label + '. Results saved to ' + output + '.')
