import '../styles/pages.css';
import { mountShell } from '../lib/shell';
import { dailySeed, puzzleNumber } from '../puzzle/generate';
mountShell();
const seed = dailySeed();
document.getElementById('num')!.textContent = `Puzzle #${puzzleNumber(seed)} · ${seed}`;
