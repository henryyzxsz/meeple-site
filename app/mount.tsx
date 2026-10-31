import { createRoot } from 'react-dom/client';
import Home from './page';
const root = document.getElementById('replay-root');
if (root) createRoot(root).render(<Home />);
