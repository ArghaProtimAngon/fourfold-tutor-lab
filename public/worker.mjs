import { QUICK, runExperiment } from './experiment.mjs'

self.onmessage = ({ data: { seed } }) => {
  try {
    const result = runExperiment(seed, QUICK, progress => self.postMessage({ progress }))
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
