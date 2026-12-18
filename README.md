# Fourfold

**Can a strong Connect Four opponent also help a beginner improve?** Fourfold lets you play against an AI tutor and run an experiment that measures how much simulated beginners learn from different opponents.

[Play Fourfold](https://fourfold-tutor-lab.vercel.app/) · [Open the experiment lab](https://fourfold-tutor-lab.vercel.app/#lab) · [Download the six-page report](./Fourfold%20Project%20Part%20II%20Writeup.docx?raw=true)

## Try it in the browser

1. Choose the **Visible-threat tutor**, **Standard minimax**, or **Random opponent** and decide who goes first.
2. Click a column or press **1–7** to drop a disc. Connect four horizontally, vertically, or diagonally to win.
3. Use **Show a hint** to highlight a winning move, a block, or a move suggested by minimax.
4. Open **Experiment lab**, keep seed `4242`, and select **Run quick experiment**. When the run finishes, you can export the results as JSON or play the selected tutor.

The experiment runs in a browser worker. Keep the tab open while it runs and export the results before reloading.

## Run locally

The project uses JavaScript modules and Node.js built-ins. It was tested with Node.js 24 and needs no package installation.

```sh
git clone https://github.com/ArghaProtimAngon/fourfold-tutor-lab.git
cd fourfold-tutor-lab
node serve.mjs
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). To use a different port, run `node serve.mjs 8080`.

## How the tutor works

The baseline uses depth-3 minimax with alpha–beta pruning. Seven weights score board features such as center control and playable threats. Three additional settings let the tutor favor visible threats, delay a win when another winning line is in sight, or add variety among similarly scored moves.

For example, two moves may have similar scores. One creates a line of three discs with a playable fourth space. The visible-threat tutor can favor that move, giving the opponent a chance to recognize and block the threat.

The lab uses **NSGA-II**, a genetic algorithm that searches for policies with high scores on two goals. Each policy uses the same move rules against benchmark bots and learners.

| Metric | How Fourfold calculates it |
| --- | --- |
| Playing strength | Average score against the benchmark bots. A win earns 1 point, a draw 0.5, and a loss 0. Each opening is played from both sides. |
| Learner skill | Average of the learner’s benchmark win rate and its share of optimal moves on exactly solved endgame positions. |
| Teaching gain | Change in learner skill after practice, averaged across fresh learners and reported in percentage points (pp). |

The simulated beginners update their board evaluations through temporal-difference learning. They learn from games without receiving the on-screen hints. The program freezes learning during skill checks. It generates its own games and solves endgames with seven or eight empty spaces.

### Reading the chart

Each point represents a policy evaluation. Higher points mean greater teaching gain. Points farther right indicate stronger play. Green points show the **Pareto front**, the policies for which no other surviving candidate improves one goal without giving up ground on the other. The dashed line marks the minimum strength, five percentage points below the baseline.

The search uses random, greedy, depth-2 minimax, and depth-4 minimax opponents. The final check adds a reserved depth-3 bot and uses fresh openings, new endgames, and a different learner. Fourfold selects the eligible policy with the highest teaching gain, breaking ties by strength. The baseline remains eligible.

## Reproduce the experiments

Run these commands from the repository root. The first two reproduce the quick runs in the report. The full configuration takes substantially longer.

```sh
node experiment-cli.mjs quick 4242 fourfold-results-4242.json
node experiment-cli.mjs quick 4243 fourfold-results-4243.json
node experiment-cli.mjs full 4242 fourfold-results-full.json
```

| Setting | Quick | Full |
| --- | ---: | ---: |
| Population | 10 | 40 |
| Generations | 4 | 100 |
| Learners per policy | 3 | 5 |
| Practice games per learner | 36 | 300 |
| Search games per benchmark bot | 8 | 24 |
| Final strength games per policy across five bots | 60 | 5,000 |

The optional third argument sets the output file. It defaults to `fourfold-results.json`. Each export includes the seed, settings, candidate weights, benchmark scores, Pareto front, and final selection. Compare `selected` with `heldBaseline` for the final check.

## Results from two quick runs

| Seed | Selected policy | Baseline strength | Selected strength | Baseline gain | Selected gain |
| --- | --- | ---: | ---: | ---: | ---: |
| 4242 | Policy 33 | 70.8% | 72.5% | +2.9 pp | +2.9 pp |
| 4243 | Standard minimax | 60.8% | 60.8% | +5.1 pp | +5.1 pp |

Policy 33 scored slightly higher on playing strength in the first run. Teaching gain matched the baseline at the displayed precision in both runs. These small simulations leave the effect on human learning open. The report covers the quick runs only.

## Project files

| File | Purpose |
| --- | --- |
| [public/engine.mjs](public/engine.mjs) | Board rules, tutor, benchmark bots, and simulated learner |
| [public/experiment.mjs](public/experiment.mjs) | Endgame solver, metrics, NSGA-II search, and final check |
| [public/worker.mjs](public/worker.mjs) | Background experiments in the browser |
| [public/app.mjs](public/app.mjs) | Game controls, hints, chart, and JSON export |
| [experiment-cli.mjs](experiment-cli.mjs) | Command-line experiments |
| [serve.mjs](serve.mjs) | Local web server |

## Deployment

Import the repository into Vercel. The included [vercel.json](vercel.json) sets `public` as the output directory. The web app runs entirely in the browser and needs no API keys or database.

## References

- Deb et al. (2002). [A fast and elitist multiobjective genetic algorithm: NSGA-II](https://doi.org/10.1109/4235.996017).
- Sutton and Barto (2018). [Reinforcement Learning: An Introduction, second edition](https://mitpress.mit.edu/9780262039246/reinforcement-learning/).
