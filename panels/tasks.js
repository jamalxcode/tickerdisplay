// Tasks: open Reminders (via Tickerbar Helper) plus "- [ ] task" lines from tasks.md,
// overdue first, then due today, then the rest.
(() => {
  const { esc } = TB;
  let el;
  const fmtDue = (d, hasTime) => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((day - today) / 86400e3);
    const label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : diff < 0 ? `${-diff} days ago`
      : new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    return label + (hasTime ? ' · ' + new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
  };

  async function load() {
    const d = await TB.json('/agenda');
    if (!d) return false;
    const now = new Date(), endToday = new Date(); endToday.setHours(23, 59, 59, 999);
    const items = [...(d.reminders || []), ...(d.tasks || [])].map(t => {
      const due = t.due ? new Date(t.due) : null;
      const state = !due ? 'later' : (t.due_has_time ? due < now : due < new Date(now.toDateString())) ? 'overdue' : due <= endToday ? 'today' : 'later';
      return { ...t, dueD: due, state };
    });
    const rank = { overdue: 0, today: 1, later: 2 };
    items.sort((a, b) => rank[a.state] - rank[b.state] || (a.dueD || Infinity) - (b.dueD || Infinity) || (b.priority || 0) - (a.priority || 0));
    if (!items.length) return false;
    const count = s => items.filter(i => i.state === s).length;
    el.querySelector('.task-sum').innerHTML = `<div class="cap">To do</div><div class="n">${TB.num(items.length)}</div>
      <div class="d">${count('overdue') ? `<span class="down">${count('overdue')} overdue</span> · ` : ''}${count('today')} due today<br>
      ${d.reminders_access === 'granted' ? 'Reminders' : ''}${d.tasks && d.tasks.length ? (d.reminders_access === 'granted' ? ' + ' : '') + 'tasks.md' : ''}</div>`;
    el.querySelector('.tgrid').innerHTML = items.slice(0, 8).map((t, i) => `
      <div class="task st ${t.state}" style="--i:${i};--c:${t.color || 'var(--accent)'}">
        <div class="t">${t.priority === 1 ? '‼️ ' : ''}${esc(t.title)}</div>
        <div class="m">${t.dueD ? (t.state === 'overdue' ? '⚠︎ ' : '') + fmtDue(t.dueD, t.due_has_time) + ' · ' : ''}${esc(t.list)}</div></div>`).join('');
    return true;
  }

  TB.panel({
    id: 'tasks', title: 'To do', kicker: 'Reminders & tasks',
    html: `<div class="panels"><section class="task-sum"></section><section class="tasks"><div class="cap">Most urgent first</div><div class="tgrid"></div></section></div>`,
    init(e) { el = e; },
    prepare: load,
  });
})();
