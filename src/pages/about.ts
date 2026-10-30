import { mountShell } from '../lib/shell';
mountShell();
const f = document.getElementById('wait') as HTMLFormElement, m = document.getElementById('waitmsg')!;
f.addEventListener('submit', async e => {
  e.preventDefault(); const fd = Object.fromEntries(new FormData(f)) as Record<string, string>;
  if (!fd.name?.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fd.email || '')) { m.textContent = 'Please add your name and a valid email.'; return; }
  const b = f.querySelector('button')!; b.disabled = true; m.textContent = 'Saving…';
  try { const r = await fetch('/api/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...fd, experience: 'waitlist' }) }); const d = await r.json();
    if (d.ok) { f.reset(); m.textContent = "You're on the list. Thanks!"; } else m.textContent = d.error || 'Something went wrong. Please try again.';
  } catch { m.textContent = "Couldn't reach the server. Please try again."; } finally { b.disabled = false; }
});
