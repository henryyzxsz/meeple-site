import '../styles/pages.css';
import { mountShell, pauseOffscreen } from '../lib/shell';
mountShell({ play: true });
pauseOffscreen(document.querySelectorAll('.demo'));
