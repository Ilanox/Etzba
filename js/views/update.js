// "A new version": the sheet for the GitHub build's own updates (js/updater.js). Shown once per release on start,
// and from Settings any time.
import { $, esc } from '../util.js';
import { I } from '../svg-icons.js';
import { openSheet, closeSheet, sheetOpen, toast } from '../ui.js';
import { findUpdate, skipped, skip, install, installDownloaded, canUpdate } from '../updater.js';
import { report } from '../problems.js';

export function openUpdate(rel) {
  let state = 'ready';
  openSheet(`<h2>גרסה חדשה של אצבע</h2>
    <p class="shsub">גרסה ${esc(rel.version)} (${rel.code})${rel.size ? ` · ${(rel.size / 1048576).toFixed(1)} MB` : ''}. הנתונים שלך נשארים כמו שהם.</p>
    ${rel.notes.length ? `<ul class="upd-notes">${rel.notes.slice(0, 12).map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <p class="hint" id="up-msg" aria-live="polite"></p>
    <div class="btnrow"><button class="btn primary" id="up-go" type="button">להוריד ולעדכן</button></div>
    <button class="btn ghost" id="up-later" type="button" style="width:100%">לא עכשיו</button>`, root => {
    const msg = $('#up-msg', root), go = $('#up-go', root);
    $('#up-later', root).onclick = () => { if (state === 'ready') skip(rel); closeSheet(); };
    go.onclick = async () => {
      try {
        go.disabled = true;
        const r = state === 'permission' ? await installDownloaded()
          : await install(rel, f => { msg.textContent = `מוריד… ${Math.round(f * 100)}%`; });
        if (r === 'permission') {
          state = 'permission';
          msg.textContent = 'כדי לעדכן, Android צריך אישור: מפעילים לאצבע את התרת ההתקנה ממקור זה, חוזרים לכאן ולוחצים להתקין.';
          go.textContent = 'להתקין'; go.disabled = false;
        } else { state = 'started'; msg.textContent = 'פותח את ההתקנה…'; }
      } catch (e) {
        report(e); go.disabled = false;
        msg.textContent = /hash/.test(e?.message || '') ? 'הקובץ שהורד לא תואם לגרסה שפורסמה, אז הוא לא הותקן. אפשר לנסות שוב.' : 'ההורדה לא הצליחה. כדאי לבדוק את החיבור ולנסות שוב.';
      }
    };
  });
}

/** On start: a new release that wasn't put off, when nothing else is open. */
export async function offerUpdate() {
  const rel = await findUpdate();
  if (rel && !skipped(rel) && !sheetOpen()) openUpdate(rel);
}

/** Settings → "check for updates". */
export async function checkNow() {
  try {
    const rel = await findUpdate({ force: true });
    if (rel) openUpdate(rel); else toast('יש לך את הגרסה האחרונה', 'ok');
  } catch { toast('לא הצלחתי לבדוק עכשיו. כדאי לבדוק את החיבור', 'err'); }
}
export { canUpdate };
