import { CSV_HEADERS, DEMO_CATALOG, FAMILIES, INITIAL_BRIEF, SHELVES } from './data.js';
import { FULL_CATALOG } from './catalog.generated.js';
import { EXTERNAL_SUBMISSION_URL } from './config.js';

const root = document.querySelector('#app');
const STORE_KEY = 'fiordaliso-lab-v1';
let state = { catalog: structuredClone(FULL_CATALOG), catalogVersion: 'visual-48-v1', catalogImported: false, placements: [], brief: INITIAL_BRIEF, studentCode: '', answers: ['', '', ''], exercise: { firstLayoutSaved: false, stockoutCode: '', note: '' } };
let history = [];
let selectedCode = '';
let selectedShelf = '';
let moveFrom = '';
let pendingPlacement = null;
let editingBrief = false;
let filters = { query: '', category: '', family: '', availability: 'all', sort: 'name' };
let csvText = '';
let photoFiles = [];
let importPreview = null;
let saveTimer = null;
let saveMessage = 'Dati salvati su questo dispositivo';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const money = value => value === null || value === undefined || value === '' ? 'Dato mancante' : new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Number(value));
const number = value => value === null || value === undefined || value === '' ? 'Dato mancante' : new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 }).format(Number(value));
const clone = value => structuredClone(value);
const placedCount = () => state.placements.length;
const productByCode = code => state.catalog.find(product => product.code === code);
const placementKey = (shelf, seat) => `${shelf}-${seat}`;

function placeholderImage(product = {}) {
  const fill = product.color || '#b7a58b';
  const type = product.type || 'top';
  let shape = '';
  if (type === 'jeans') shape = `<path d="M65 42h70l-7 50-10 106-25 2-6-88-7 88-25-2-2-106z" fill="${fill}" stroke="#526473" stroke-width="4"/><path d="M65 54h70M96 43v72" stroke="#f4e7c5" stroke-width="4"/>`;
  else if (type === 'scarf') shape = `<path d="M55 45c27-13 62-13 91 1l-14 144-38-10 8-92-27 83-29-10 25-83z" fill="${fill}" stroke="#6c6961" stroke-width="4"/><path d="M67 69h64M61 86h67M58 103h66" stroke="#fff6e7" stroke-width="5" opacity=".7"/>`;
  else if (type === 'cardigan') shape = `<path d="m70 45 26-12 25 12 30 23-20 29-14-11v102H60V86l-15 11-18-29z" fill="${fill}" stroke="#526473" stroke-width="4"/><path d="M96 39v148m17-117v7m0 16v7m0 16v7" stroke="#f4e7c5" stroke-width="4"/>`;
  else shape = `<path d="m71 43 23-12 22 12 28 22-19 29-14-11v105H55V83L41 94 22 65z" fill="${fill}" stroke="#526473" stroke-width="4"/><path d="M94 39v78" stroke="#f4e7c5" stroke-width="4"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240"><rect width="200" height="240" rx="16" fill="#f3eee4"/><circle cx="163" cy="38" r="19" fill="#e7ddc9"/><path d="M28 208h144" stroke="#c9c4b9" stroke-width="2"/>${shape}<text x="100" y="225" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#626b6d">IMMAGINE DEMO</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function imageFor(product) { return product.image || placeholderImage(product); }
function currentExercise() { return state.exercise || (state.exercise = { firstLayoutSaved: false, stockoutCode: '', note: '' }); }
function replacementComplete() {
  const {stockoutCode} = currentExercise();
  const original = state.firstLayoutSnapshot || [];
  const updated = firstSixPlacements();
  return Boolean(stockoutCode && updated.length === 6
    && !state.placements.some(item => item.code === stockoutCode)
    && updated.some(item => !original.some(first => first.code === item.code) && productByCode(item.code)?.verified > 0));
}
function firstSixPlacements() { return state.placements.filter(item => ['vetrina','tavolo'].includes(item.shelf)); }
function validExternalUrl(value) { try { const url = new URL(value); return url.protocol === 'https:' && !/example\.(com|org|net)|localhost|127\.0\.0\.1/i.test(url.hostname); } catch { return false; } }
function stockState(product) {
  if (product.verified !== null && product.verified !== undefined) {
    if (Number(product.verified) === 0) return { label: 'Verificata: 0', type: 'red' };
    return { label: `Fisica: ${number(product.verified)}`, type: 'good' };
  }
  if (product.theoretical !== null && product.theoretical !== undefined) {
    if (Number(product.theoretical) === 0) return { label: 'Teorica: 0 · da verificare', type: 'warn' };
    return { label: `Teorica: ${number(product.theoretical)} · verificare`, type: 'warn' };
  }
  return { label: 'Giacenza: dato mancante', type: 'warn' };
}
function effectiveAvailability(product) {
  const value = product.verified !== null && product.verified !== undefined ? product.verified : product.theoretical;
  return value !== null && value !== undefined && Number(value) > 0;
}
function filteredProducts() {
  const q = filters.query.trim().toLocaleLowerCase('it');
  const rows = state.catalog.filter(product => {
    if (filters.category && product.category !== filters.category) return false;
    if (filters.family && product.family !== filters.family) return false;
    if (filters.availability === 'available' && !effectiveAvailability(product)) return false;
    if (filters.availability === 'zero' && !(product.verified !== null && product.verified !== undefined && Number(product.verified) === 0)) return false;
    if (filters.availability === 'verify' && product.verified !== null && product.verified !== undefined) return false;
    if (q && !`${product.code} ${product.name} ${product.category} ${product.family}`.toLocaleLowerCase('it').includes(q)) return false;
    return true;
  });
  const getMetric = product => filters.sort === 'sold' ? product.sold : product.net;
  if (filters.sort === 'name') return rows.sort((a, b) => a.name.localeCompare(b.name, 'it'));
  return rows.sort((a, b) => {
    const av = getMetric(a); const bv = getMetric(b);
    if (av === null || av === undefined) return bv === null || bv === undefined ? a.name.localeCompare(b.name, 'it') : 1;
    if (bv === null || bv === undefined) return -1;
    return Number(bv) - Number(av);
  });
}
function placementsForShelf(id) { return state.placements.filter(item => item.shelf === id); }
function atSlot(shelf, seat) { return state.placements.filter(item => item.shelf === shelf && Number(item.seat) === seat); }

function card(product) {
  const stock = stockState(product);
  const isSelected = selectedCode === product.code;
  const isPlaced = state.placements.some(item => item.code === product.code);
  return `<article class="product-card ${isSelected ? 'is-selected' : ''} ${isPlaced ? 'is-placed' : ''}" draggable="true" data-drag-code="${esc(product.code)}" aria-label="${esc(product.name)}, codice ${esc(product.code)}">
    <img class="product-visual" src="${esc(imageFor(product))}" alt="${esc(product.name)} — ${product.image ? 'illustrazione vettoriale del prodotto' : 'immagine illustrativa dimostrativa'}" />
    <div class="product-content">
      <div class="product-name">${esc(product.name)}</div><div class="product-code">${esc(product.code)}</div>
      <span class="tag">${esc(product.category)} · ${esc(product.family)}</span>${product.demo ? ' <span class="tag demo">Dato fittizio</span>' : ''}
      <div class="data-lines">
        <span><b>Prezzo:</b> ${esc(money(product.price))}</span><span><b>Venduti:</b> ${esc(number(product.sold))}</span>
        <span><b>Vendite nette:</b> ${esc(money(product.net))}</span><span><b>Teorica:</b> ${esc(number(product.theoretical))}</span>
        <span><b>Fisica:</b> ${esc(product.verified === null || product.verified === undefined ? 'Da verificare' : number(product.verified))}</span>
      </div>
      <div class="product-actions"><button class="small-btn" type="button" data-select="${esc(product.code)}" aria-pressed="${isSelected}">${isSelected ? 'Selezionato' : 'Seleziona'}</button>${isPlaced ? '<span class="tag">Già in pianta</span>' : ''}</div>
    </div></article>`;
}

function shelfMarkup(shelf) {
  const items = placementsForShelf(shelf.id);
  const full = items.length >= shelf.capacity;
  const active = selectedShelf === shelf.id;
  const slots = Array.from({ length: shelf.capacity }, (_, index) => {
    const seat = index + 1;
    const placements = atSlot(shelf.id, seat);
    const contents = placements.map(item => {
      const product = productByCode(item.code);
      if (!product) return `<div class="slot-product"><b>Articolo non trovato</b><code>${esc(item.code)}</code></div>`;
      return `<div class="slot-product" draggable="true" data-drag-placement="${esc(item.id)}" title="Trascina per spostare ${esc(product.name)}">
        <img src="${esc(imageFor(product))}" alt="" /><b>${esc(product.name)}</b><code>${esc(product.code)}</code>
        <div class="slot-actions"><button type="button" data-move="${esc(item.id)}" aria-label="Sposta ${esc(product.name)}">↗ Sposta</button><button type="button" data-remove="${esc(item.id)}" aria-label="Rimuovi ${esc(product.name)}">Rimuovi</button></div>
      </div>`;
    }).join('');
    const canTarget = pendingPlacement && selectedShelf === shelf.id && !placements.length;
    return `<div class="slot ${placements.length ? 'occupied' : 'empty'} ${canTarget ? 'pending' : ''}" data-slot="${esc(shelf.id)}:${seat}" data-shelf="${esc(shelf.id)}" data-seat="${seat}" aria-label="${esc(shelf.name)}, posto ${seat}${placements.length ? ', occupato' : ', libero'}" tabindex="0">
      <span class="slot-number">${seat}</span>${contents || '<span aria-hidden="true" style="font-size:11px;color:#85918d">libero</span>'}
    </div>`;
  }).join('');
  return `<article class="shelf-tile ${active ? 'active' : ''}" data-shelf-tile="${esc(shelf.id)}">
    <button class="shelf-title" type="button" data-choose-shelf="${esc(shelf.id)}" aria-pressed="${active}"><span>${shelf.icon} ${esc(shelf.name)}<small>${esc(shelf.note)}</small></span><span class="shelf-cap">${items.length}/${shelf.capacity}${full ? ' · pieno' : ''}</span></button>
    <div class="slots">${slots}</div>
  </article>`;
}

function mapMarkup(id = 'negozio') {
  return `<div class="shop-map" id="${id}" aria-label="Pianta del negozio vista dall’alto">
    <div class="shop-landmarks"><span class="landmark entry">↙ INGRESSO · entrata clienti</span><span class="map-label">Pianta vista dall’alto</span><span class="landmark cash">▣ CASSA</span></div>
    <div class="shelf-grid top-row">${SHELVES.slice(0, 2).map(shelfMarkup).join('')}</div>
    <div class="map-aisle">Area di passaggio · non esporre prodotti</div>
    <div class="shelf-grid bottom-row">${SHELVES.slice(2).map(shelfMarkup).join('')}</div>
    <span class="drop-hint">Trascina un articolo qui oppure selezionalo e scegli un posto libero.</span>
  </div>`;
}

function printPlanMarkup() {
  const lists = SHELVES.map(shelf => {
    const items = placementsForShelf(shelf.id);
    const references = items.map(item => {
      const product = productByCode(item.code);
      return product ? `${esc(product.name)} (${esc(product.code)}) · posto ${Number(item.seat)}` : `Articolo ${esc(item.code)} · posto ${Number(item.seat)}`;
    });
    return `<div><strong>${esc(shelf.name)}</strong><br>${references.length ? references.join('<br>') : 'Nessuna referenza collocata'}</div>`;
  }).join('');
  const code = state.studentCode.trim() ? esc(state.studentCode.trim()) : 'Non indicato';
  return `<div class="print-plan"><div class="print-meta"><strong>Codice corsista:</strong> ${code}<span>${new Intl.DateTimeFormat('it-IT').format(new Date())}</span></div><h3>Pianta e referenze per espositore</h3>${mapMarkup('print-shop')}<div class="print-shelf-list">${lists}</div></div>`;
}

function feedbackItems() {
  const occupied = state.placements.length;
  const capIssues = SHELVES.filter(shelf => placementsForShelf(shelf.id).length > shelf.capacity);
  const bySlot = new Map();
  for (const item of state.placements) {
    const key = placementKey(item.shelf, item.seat);
    bySlot.set(key, (bySlot.get(key) || 0) + 1);
  }
  const doubles = [...bySlot.values()].some(count => count > 1);
  const counts = new Map();
  for (const item of state.placements) counts.set(item.code, (counts.get(item.code) || 0) + 1);
  const repeated = [...counts].filter(([, count]) => count > 1).map(([code]) => code);
  const zeros = [...new Set(state.placements.filter(item => productByCode(item.code)?.verified !== null && productByCode(item.code)?.verified !== undefined && Number(productByCode(item.code)?.verified) === 0).map(item => item.code))];
  const unknown = [...new Set(state.placements.filter(item => productByCode(item.code) && (productByCode(item.code).verified === null || productByCode(item.code).verified === undefined)).map(item => item.code))];
  const answers = state.answers.map(answer => String(answer || '').trim().length >= 12);
  return [
    { kind: capIssues.length || occupied > 32 ? 'attention' : 'good', title: capIssues.length || occupied > 32 ? 'Controlla la capienza' : 'Capienze rispettate', text: capIssues.length ? capIssues.map(s => `${s.name}: ${placementsForShelf(s.id).length}/${s.capacity}`).join('; ') : `${occupied} referenze collocate su un massimo di 32. Ogni espositore ha posti prestabiliti.` },
    { kind: doubles ? 'attention' : 'good', title: doubles ? 'Posizioni doppie da correggere' : 'Posti assegnati una sola volta', text: doubles ? 'Più referenze risultano assegnate allo stesso posto.' : 'Ogni posto della pianta contiene al massimo una referenza.' },
    { kind: repeated.length ? 'attention' : 'good', title: repeated.length ? 'Referenze ripetute' : 'Nessuna referenza ripetuta', text: repeated.length ? `Rivedi: ${repeated.join(', ')}. Una referenza dovrebbe occupare un solo posto.` : 'Le referenze collocate sono distinte.' },
    { kind: zeros.length ? 'attention' : 'good', title: zeros.length ? 'Giacenza fisica verificata pari a zero' : 'Nessuno zero fisico tra gli esposti', text: zeros.length ? `${zeros.join(', ')}: decidi se sostituirli o motiva la scelta prima del turno.` : 'Nessun prodotto collocato ha giacenza fisica verificata pari a zero.' },
    { kind: unknown.length ? 'attention' : 'good', title: unknown.length ? 'Disponibilità da verificare' : 'Conteggio fisico disponibile', text: unknown.length ? `${unknown.join(', ')}: manca il conteggio fisico; controllalo prima di dare visibilità.` : 'I prodotti collocati hanno un dato di giacenza fisica.' },
    { kind: answers.every(Boolean) ? 'good' : 'attention', title: answers.every(Boolean) ? 'Tre motivazioni inserite' : 'Completa le tre motivazioni', text: `${answers.filter(Boolean).length}/3 risposte compilate. La verifica controlla soltanto che il testo sia presente, non valuta la qualità delle scelte.` },
  ];
}

function escapeCsv(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
function downloadCsv() {
  const lines = [CSV_HEADERS.join(';'), ...state.catalog.map(p => [p.code, p.name, p.category, p.family, p.photoName || '', p.price, p.sold, p.net, p.theoretical, p.verified].map(escapeCsv).join(';'))];
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, 'catalogo-fiordaliso-esportazione.csv');
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ';') { row.push(field); field = ''; }
    else if (char === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += char;
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(r => r.some(cell => String(cell).trim() !== ''));
}
function parseNumber(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const cleaned = raw.replace(/[€\s]/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return NaN;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : NaN;
}
function filenameOnly(path) { return String(path || '').trim().split(/[\\/]/).pop(); }
async function readAsDataUrl(file) {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error(`Lettura non riuscita: ${file.name}`)); reader.readAsDataURL(file); });
}
async function processImport() {
  if (!csvText.trim()) { importPreview = null; render(); return; }
  const rows = parseCsv(csvText);
  if (!rows.length) { importPreview = { errors: ['Il file CSV è vuoto.'], warnings: [], products: [] }; render(); return; }
  const headers = rows[0].map(value => value.trim().replace(/^\ufeff/, ''));
  const missingHeaders = CSV_HEADERS.filter(header => !headers.includes(header));
  const errors = []; const warnings = []; const products = [];
  if (missingHeaders.length) {
    importPreview = { errors: [`Intestazioni mancanti o diverse: ${missingHeaders.join(', ')}.`], warnings: [], products: [] }; render(); return;
  }
  const col = Object.fromEntries(CSV_HEADERS.map(header => [header, headers.indexOf(header)]));
  const photoMap = new Map();
  for (const file of photoFiles) {
    const name = filenameOnly(file.name).toLocaleLowerCase('it');
    if (photoMap.has(name)) warnings.push(`Nome foto duplicato: ${file.name}. Verrà usato il primo file.`);
    else photoMap.set(name, file);
  }
  const seen = new Set();
  for (let index = 1; index < rows.length; index++) {
    const row = rows[index]; const line = index + 1;
    const value = header => String(row[col[header]] ?? '').trim();
    const code = value('codice'); const name = value('nome'); const category = value('categoria'); const family = value('famiglia');
    const requiredMissing = [['codice', code], ['nome', name], ['categoria', category], ['famiglia', family], ['prezzo_ivato', value('prezzo_ivato')]].filter(([, v]) => !v).map(([key]) => key);
    if (requiredMissing.length) errors.push(`Riga ${line}: campi obbligatori mancanti (${requiredMissing.join(', ')}).`);
    if (code && seen.has(code.toLocaleUpperCase('it'))) errors.push(`Riga ${line}: codice duplicato ${code}.`);
    if (code) seen.add(code.toLocaleUpperCase('it'));
    if (category && !Object.hasOwn(FAMILIES, category)) errors.push(`Riga ${line}: categoria non riconosciuta (${category}).`);
    if (category && family && Object.hasOwn(FAMILIES, category) && !FAMILIES[category].includes(family)) errors.push(`Riga ${line}: famiglia «${family}» non prevista in «${category}».`);
    const numeric = {};
    for (const [field, key] of [['prezzo_ivato','price'], ['pezzi_venduti','sold'], ['vendite_nette','net'], ['giacenza_teorica','theoretical'], ['giacenza_verificata','verified']]) {
      numeric[key] = parseNumber(value(field));
      if (Number.isNaN(numeric[key])) errors.push(`Riga ${line}: «${field}» non è un numero valido.`);
    }
    if (numeric.price !== null && numeric.price < 0) errors.push(`Riga ${line}: il prezzo non può essere negativo.`);
    const photoName = filenameOnly(value('foto'));
    let image = '';
    if (photoName) {
      const file = photoMap.get(photoName.toLocaleLowerCase('it'));
      if (file) {
        try { image = await readAsDataUrl(file); }
        catch { warnings.push(`Riga ${line}: impossibile leggere la foto «${photoName}».`); }
      } else warnings.push(`Riga ${line}: foto senza corrispondenza «${photoName}». Carica il file con lo stesso nome.`);
    } else warnings.push(`Riga ${line}: nome foto non indicato; verrà mostrata un’illustrazione segnaposto.`);
    if (!requiredMissing.length && code && name && Object.hasOwn(FAMILIES, category) && FAMILIES[category].includes(family) && !Number.isNaN(numeric.price)) {
      products.push({ code, name, category, family, price: numeric.price, sold: numeric.sold, net: numeric.net, theoretical: numeric.theoretical, verified: numeric.verified, photoName, image, demo: false, color: '#c3b5a0', type: category === 'Pantaloni' ? 'jeans' : category === 'Accessori' ? 'scarf' : 'top' });
    }
  }
  if (!rows.slice(1).length) errors.push('Il CSV non contiene righe prodotto.');
  importPreview = { errors, warnings: [...new Set(warnings)], products, parsed: rows.length - 1, photos: photoMap.size };
  render();
}

function importPanel() {
  if (!importPreview) return '<div class="alert info">Scegli un file CSV con separatore punto e virgola. Le foto sono facoltative: se specifichi il nome, carica anche il file con quel nome. I file immagine sono conservati solo in questo browser.</div>';
  const issues = [
    ...importPreview.errors.map(text => `<li class="error">${esc(text)}</li>`),
    ...importPreview.warnings.map(text => `<li class="warning">${esc(text)}</li>`),
  ];
  const canImport = !importPreview.errors.length && importPreview.products.length > 0;
  return `<div class="validation"><div class="${importPreview.errors.length ? 'error' : importPreview.warnings.length ? 'warning' : 'ok'}"><strong>${importPreview.products.length} righe valide su ${importPreview.parsed ?? 0}</strong> · ${importPreview.photos ?? 0} foto selezionate.</div>${issues.length ? `<ul>${issues.join('')}</ul>` : '<p class="ok">Nessun problema rilevato.</p>'}<div class="import-actions"><button class="btn primary" type="button" data-action="import-catalog" ${canImport ? '' : 'disabled'}>Sostituisci il catalogo con le righe valide</button><button class="btn secondary" type="button" data-action="clear-import">Annulla anteprima</button></div><p class="admin-note">Un import valido sostituisce il catalogo attuale. Gli articoli in pianta con codice presente restano; gli altri vengono rimossi. I valori vuoti restano «dato mancante», non diventano zero.</p></div>`;
}

function exerciseMarkup() {
  const ex=currentExercise(), count=firstSixPlacements().length, stock=productByCode(ex.stockoutCode), stillPlaced=ex.stockoutCode && state.placements.some(p=>p.code===ex.stockoutCode);
  return `<section class="section exercise-steps" id="passaggi"><div class="section-head"><div><div class="kicker">Percorso guidato · tre momenti</div><h2>Progetta, motiva, adatta</h2><p>Le risposte e la pianta si autosalvano nel browser corrente.</p></div></div><div class="step-grid"><article class="step-card ${ex.firstLayoutSaved?'completed':'active'}"><span class="step-number">1</span><h3>Scegli sei referenze</h3><p>Distribuisci esattamente sei referenze tra <strong>vetrina (max 4)</strong> e <strong>tavolo ingresso (max 6)</strong>. Usa clic o trascinamento; in questa fase gli altri espositori sono bloccati.</p><p class="step-progress">${count}/6 referenze nei due spazi ingresso ${ex.firstLayoutSaved?'· prima proposta salvata':''}</p><button class="btn primary" type="button" data-action="save-first-layout" ${count===6&&!ex.firstLayoutSaved?'':'disabled'}>${ex.firstLayoutSaved?'Proposta salvata':'Salva la prima proposta (6 referenze)'}</button></article><article class="step-card"><span class="step-number">2</span><h3>Motiva l’abbinamento</h3><p>Indica categorie e prodotto evidenziato, citando almeno un dato di vendita e una giacenza fisica.</p><a href="${esc(window.location.pathname)}#consegna">Vai alle domande →</a></article><article class="step-card ${ex.firstLayoutSaved?'active':''}"><span class="step-number">3</span><h3>Gestisci l’imprevisto</h3>${!ex.firstLayoutSaved?'<p>Si attiverà dopo aver salvato il primo allestimento.</p>':`<p class="alert warn">Imprevisto simulato: <strong>${esc(stock?.name||ex.stockoutCode)}</strong> (${esc(ex.stockoutCode)}) risulta esaurito al ricontrollo. Rimuovilo dalla pianta, scegli una sostituzione e lascia una breve nota al collega.</p><p class="step-progress">${replacementComplete()?'Sostituzione completata.':stillPlaced?'Da fare: rimuovere la referenza esaurita e sostituirla.':'Seleziona ora una referenza sostitutiva e posizionala.'}</p><label class="note-field">Nota al collega<textarea id="colleagueNote" data-colleague-note placeholder="Es. Ho tolto … e l’ho sostituito con …; controlla …">${esc(ex.note||'')}</textarea></label>`}</article></div></section>`;
}
function buildSummary() {
  const kpis=(()=>{try{return JSON.parse(localStorage.getItem('fiordaliso-kpi-v2')||'{}')}catch{return {}}})();
  const lines=['FIORDALISO · RIEPILOGO ELABORATO','Codice corsista: '+(state.studentCode.trim()||'non indicato'),'','RISPOSTE KPI (valori inseriti)'];
  const KPI=[['Scontrino medio netto','average'],['UPT','upt'],['Conversione','cr'],['Obiettivo %','achievement'],['Differenza €','variance']];
  for(const [label,key] of KPI) lines.push(`${label} — Turno A: ${kpis[`${key}-A`]||'—'} · Turno B: ${kpis[`${key}-B`]||'—'}`);
  lines.push('Riflessione KPI: '+(kpis.reflection||'—'),'','MOTIVAZIONI VISUAL');state.answers.forEach((v,i)=>lines.push(`${i+1}. ${v||'—'}`));
  lines.push('','REFERENZE ESPOSTE');
  for(const shelf of SHELVES){const placed=placementsForShelf(shelf.id); if(placed.length) lines.push(`${shelf.name}: `+placed.map(p=>{const prod=productByCode(p.code);return `${prod?.name||p.code} (${p.code}) [venduti ${prod?.sold??'—'}, netto ${prod?.net??'—'} €, fisica ${prod?.verified==null?'da verificare':prod.verified}]`}).join('; '));}
  const ex=currentExercise();lines.push('','IMPREVISTO: '+(ex.stockoutCode||'non avviato'), 'Sostituzione completata: '+(replacementComplete()?'sì':'no'), 'Nota al collega: '+(ex.note?.trim()||'—'), '', 'Demo statica: le risposte restano nel browser corrente e non vengono inviate.');return lines.join('\n');
}
function render() {
  const active = document.activeElement;
  const focusKey = active?.getAttribute?.('data-focus');
  const start = active?.selectionStart; const end = active?.selectionEnd;
  const shelfCounts = SHELVES.map(shelf => placementsForShelf(shelf.id).length);
  const allPlaced = state.placements.length;
  const products = filteredProducts();
  const families = filters.category ? FAMILIES[filters.category] : [...new Set(Object.values(FAMILIES).flat())].sort((a,b) => a.localeCompare(b,'it'));
  const familyOptions = `<option value="">Tutte le famiglie</option>${families.map(f => `<option value="${esc(f)}" ${filters.family === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}`;
  const categories = Object.keys(FAMILIES).map(c => `<option value="${esc(c)}" ${filters.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  const selectedProduct = selectedCode ? productByCode(selectedCode) : null;
  const feedback = feedbackItems();
  const catList = products.length ? products.map(card).join('') : '<div class="empty-state">Nessuna referenza corrisponde ai filtri. Modifica la ricerca o azzera i filtri.</div>';
  const guideText = '<div class="guide"><h3>Domande guida per ragionare sull’allestimento</h3><p>Non c’è un voto automatico per il gusto estetico o per le previsioni di vendita: usa i dati come indizi e spiega le tue scelte.</p><ul><li>Che cosa si nota entrando? Il prodotto più visibile è coerente con la proposta?</li><li>Quali categorie o occasioni d’uso hai avvicinato? A quale esigenza del cliente risponde l’abbinamento?</li><li>Hai verificato la giacenza dei prodotti messi in evidenza? Come gestiresti un dato mancante o una disponibilità ridotta?</li><li>Che cosa dicono pezzi venduti e vendite nette, senza considerarli una previsione certa del prossimo turno?</li></ul></div>';
  root.innerHTML = `
    <header class="topbar"><a class="brand" href="${esc(window.location.pathname)}#inizio"><span class="brand-mark" aria-hidden="true">✳</span><span>FIORDALISO <span style="font-weight:400;color:#d9e0e5">· laboratorio</span></span></a><nav class="top-links" aria-label="Navigazione principale"><a href="${esc(window.location.pathname)}#catalogo">Catalogo</a><a href="${esc(window.location.pathname)}#pianta">Pianta</a><a href="${esc(window.location.pathname)}#consegna">Consegna</a><a href="./kpi-demo/">Laboratorio KPI</a><span class="save-state" aria-live="polite">${esc(saveMessage)}</span></nav></header>
    <main id="inizio">
      <div class="intro"><div><div class="eyebrow">Laboratorio pratico · addetto vendita</div><h1>Fiordaliso · Laboratorio di visual merchandising</h1><p>Consulta i dati dei turni, componi un’esposizione e racconta le tue scelte. La pianta indica posti per referenze, non quantità di capi.</p></div><div class="folio"><strong>Attività in tre momenti</strong>1 · Sei referenze tra vetrina e tavolo<br>2 · Motiva con vendite e giacenza<br>3 · Gestisci un imprevisto</div></div>
      <nav class="section-nav" aria-label="Vai alla sezione"><a href="./kpi-demo/">Torna ai KPI</a><a href="${esc(window.location.pathname)}#brief">Missione</a><a href="${esc(window.location.pathname)}#catalogo">Catalogo</a><a href="${esc(window.location.pathname)}#pianta">Pianta del negozio</a><a href="${esc(window.location.pathname)}#consegna">Feedback e consegna</a><a href="${esc(window.location.pathname)}#docente">Strumenti docente</a></nav>
      <section class="brief-card section" id="brief"><div class="brief-top"><div><div class="kicker">La missione di oggi</div><h2>Prepara il prossimo turno</h2></div><button type="button" class="small-btn no-print" data-action="edit-brief">${editingBrief ? 'Chiudi modifica' : 'Modifica brief'}</button></div>${editingBrief ? `<div class="brief-edit"><label class="field-label" for="briefText">Testo della missione</label><textarea id="briefText" data-focus="brief" aria-label="Modifica il brief">${esc(state.brief)}</textarea><p class="demo-note">Il brief modificato viene salvato nel browser corrente.</p></div>` : `<p class="brief-copy">«${esc(state.brief)}»</p>`}</section>
      ${exerciseMarkup()}
      <section class="section" id="catalogo"><div class="section-head"><div><div class="kicker">Consulta i dati dei turni</div><h2>Catalogo delle referenze</h2><p>48 referenze abbinate per codice: prezzi, vendite e giacenze dal riepilogo visual; colori e dettagli estetici dal catalogo master. Giacenza fisica vuota = da verificare; zero resta 0.</p></div><div class="metrics"><div class="metric"><strong>${state.catalog.length}</strong><span>referenze nel catalogo</span></div><div class="metric"><strong>${allPlaced}/32</strong><span>posti usati nella pianta</span></div></div></div>
        <div class="card controls" aria-label="Filtri catalogo"><div class="field search-field"><label for="search">Cerca codice o nome</label><input id="search" data-filter="query" data-focus="search" value="${esc(filters.query)}" placeholder="Es. RIVA-01" /></div><div class="field"><label for="categoryFilter">Categoria</label><select id="categoryFilter" data-filter="category"><option value="">Tutte le categorie</option>${categories}</select></div><div class="field"><label for="familyFilter">Famiglia</label><select id="familyFilter" data-filter="family">${familyOptions}</select></div><div class="field"><label for="stockFilter">Disponibilità</label><select id="stockFilter" data-filter="availability"><option value="all" ${filters.availability==='all'?'selected':''}>Tutte</option><option value="available" ${filters.availability==='available'?'selected':''}>Disponibili (fisica o teorica)</option><option value="zero" ${filters.availability==='zero'?'selected':''}>Fisica verificata: zero</option><option value="verify" ${filters.availability==='verify'?'selected':''}>Da verificare</option></select></div><div class="field"><label for="sortFilter">Ordina per</label><select id="sortFilter" data-filter="sort"><option value="name" ${filters.sort==='name'?'selected':''}>Nome</option><option value="sold" ${filters.sort==='sold'?'selected':''}>Pezzi venduti · decrescente</option><option value="net" ${filters.sort==='net'?'selected':''}>Vendite nette · decrescente</option></select></div><button type="button" class="btn secondary" data-action="reset-filters">Azzera filtri</button></div>
        <div class="catalog-layout"><div class="card catalog-panel"><div class="panel-head"><h3>Referenze</h3><span class="selection-hint">${products.length} visualizzate · clicca una scheda e un posto libero; il trascinamento è facoltativo</span></div><div class="product-list">${catList}</div></div>
          <section class="card plan-panel" id="pianta"><div class="panel-head"><div><h3>Pianta del negozio</h3><span class="selection-hint">Clicca uno spazio per scegliere la destinazione.</span></div><button type="button" class="small-btn" data-action="undo" ${history.length?'':'disabled'}>↶ Annulla ultima modifica</button></div>
            ${selectedProduct ? `<div class="selection-bar"><div><strong>${esc(selectedProduct.name)} · ${esc(selectedProduct.code)}</strong><span>${moveFrom ? 'Scegli un posto libero in cui spostarla.' : 'Ora scegli un espositore e poi un posto libero.'}</span></div><button type="button" class="small-btn" data-action="cancel-selection">Annulla</button></div>` : `<div class="alert info" style="margin-top:0">${selectedShelf ? `Espositore selezionato: <strong>${esc(SHELVES.find(s=>s.id===selectedShelf)?.name || '')}</strong>. Scegli una referenza dal catalogo.` : 'Per usare i clic: seleziona una referenza, scegli il nome di un espositore e poi un posto libero.'}</div>`}
            ${pendingPlacement ? `<div class="selection-bar"><div><strong>Conferma il posizionamento</strong><span>${esc(SHELVES.find(s=>s.id===pendingPlacement.shelf)?.name || '')}, posto ${pendingPlacement.seat}</span></div><button class="btn primary" type="button" data-action="confirm-placement">Conferma posto</button></div>` : ''}
            <div class="plan-meta"><span>I posti indicano <strong>referenze esposte</strong>, non pezzi fisici.</span><span><strong>${allPlaced}/32</strong> posti occupati</span></div>${mapMarkup()}
            <div class="panel-head" style="margin-top:12px"><span class="selection-hint">Vetrina ${shelfCounts[0]}/4 · Tavolo ${shelfCounts[1]}/6 · Parete ${shelfCounts[2]}/8 · Stender ${shelfCounts[3]}/8 · Accessori ${shelfCounts[4]}/6</span></div>
          </section></div></section>
      <section class="section" id="consegna"><div class="section-head"><div><div class="kicker">Ragiona sui dati, poi condividi</div><h2>Feedback e consegna del corsista</h2><p>I controlli automatici riguardano solo dati e completezza: non assegnano un voto all’estetica né prevedono le vendite.</p></div></div>
        <div class="card workflow-card"><div class="submission-top"><div class="field"><label for="studentCode">Codice corsista (facoltativo)</label><input id="studentCode" data-answer="studentCode" data-focus="studentCode" value="${esc(state.studentCode)}" placeholder="Es. CORSISTA-12" /></div><span class="demo-note">Salvataggio automatico nel browser su questo dispositivo.</span></div>
          <h3>Controlli oggettivi</h3><div class="feedback">${feedback.map(item => `<div class="feedback-item ${item.kind}"><span class="status">${item.kind === 'attention' ? 'Da controllare' : 'Controllo oggettivo'}</span><strong>${esc(item.title)}</strong><br>${esc(item.text)}</div>`).join('')}</div>
          ${printPlanMarkup()}${guideText}<div class="answers"><h3 style="margin-top:17px">Le tue tre motivazioni</h3><div class="answer-fields">
            <div class="answer-field"><label for="answer0">1. Quale proposta hai messo all’ingresso e per quale motivo?</label><textarea id="answer0" data-answer="0" data-focus="answer0" placeholder="Indica i codici o i prodotti e spiega il motivo.">${esc(state.answers[0])}</textarea></div>
            <div class="answer-field"><label for="answer1">2. Motiva l’abbinamento tra categorie e il prodotto evidenziato; cita almeno un dato di vendita (pezzi o €) e una giacenza fisica.</label><textarea id="answer1" data-answer="1" data-focus="answer1" placeholder="Es. categorie abbinate, prodotto evidenziato, pezzi venduti/vendite nette e giacenza fisica verificata o da verificare.">${esc(state.answers[1])}</textarea></div>
            <div class="answer-field"><label for="answer2">3. Quale disponibilità controlleresti prima del turno? Indica il codice e il dato da cui nasce il controllo.</label><textarea id="answer2" data-answer="2" data-focus="answer2" placeholder="Per esempio, il codice e la giacenza fisica mancante o pari a zero.">${esc(state.answers[2])}</textarea></div>
          </div></div>
          <section class="summary-box" id="riepilogo"><h3>Riepilogo unico dell’elaborato</h3><p>Include risposte KPI inserite nel laboratorio KPI, motivazioni, referenze esposte e nota al collega. Copialo o scaricalo per la consegna separata.</p><pre class="summary-text">${esc(buildSummary())}</pre><div class="print-actions no-print"><button class="btn secondary" type="button" data-action="copy-summary">Copia riepilogo</button><button class="btn secondary" type="button" data-action="download-summary">Scarica riepilogo .txt</button>${validExternalUrl(EXTERNAL_SUBMISSION_URL)?`<a class="btn secondary" href="${esc(EXTERNAL_SUBMISSION_URL)}" target="_blank" rel="noopener noreferrer">Apri modulo di consegna esterno</a>`:''}<button class="btn primary" type="button" data-action="print">Stampa / salva la consegna in PDF</button><button class="btn secondary" type="button" data-action="export-catalog">Esporta il catalogo in CSV</button><button class="btn danger" type="button" data-action="reset-work">Cancella lavoro corsista</button></div><span id="copyStatus" aria-live="polite"></span></section>
        </div>
      </section>
      <section class="section" id="docente"><div class="section-head"><div><div class="kicker">Materiali e gestione dati</div><h2>Strumenti docente</h2><p>Importa un catalogo didattico da CSV e file immagine. Il catalogo iniziale resta quello completo di 48 SKU finché non scegli di sostituirlo.</p></div></div>
        <div class="card workflow-card"><div class="workflow-grid"><div class="teacher-panel"><h3>Carica catalogo CSV e foto</h3><p>Il CSV usa il punto e virgola. Se la colonna <code>foto</code> contiene un nome file, carica anche il file immagine con lo stesso nome (es. <code>maglia.jpg</code>). Maiuscole/minuscole non contano.</p>
            <div class="dropzone" id="csvDrop"><div class="field" style="margin-bottom:9px"><label for="csvFile">File CSV</label><input id="csvFile" type="file" accept=".csv,text/csv" /></div><div class="field"><label for="photos">Foto prodotti (JPG, PNG, WebP, SVG)</label><input id="photos" type="file" accept="image/*" multiple /></div><p class="demo-note" id="photoCount">${photoFiles.length ? `${photoFiles.length} foto selezionate` : 'Puoi selezionare prima o dopo il CSV le immagini corrispondenti.'}</p></div>
            <div class="import-actions"><a class="btn secondary" href="./public/catalogo-esempio.csv" download>Scarica CSV di esempio</a><button class="btn secondary" type="button" data-action="export-catalog">Scarica catalogo attuale</button></div>${importPanel()}
            <p class="admin-note">Il modello usa le colonne: <code>${CSV_HEADERS.join(';')}</code>. I campi numerici vuoti restano mancanti; scrivi <code>0</code> solo se il report indica davvero zero. Il catalogo importato, le immagini e il lavoro restano nel browser corrente, non su un server e non in altri dispositivi.</p>
          </div><div><h3 style="margin:0 0 8px">Guida rapida per la docente</h3><ol style="padding-left:20px;color:#53626d;font-size:13px"><li>Scarica il modello e sostituisci le righe con il riepilogo Excel dei turni.</li><li>Usa una riga per ogni referenza e non riutilizzare il codice.</li><li>Lascia vuota <code>giacenza_verificata</code> se non è stato fatto il conteggio fisico: il laboratorio la segnalerà come da verificare.</li><li>Per ogni foto inserisci nella colonna <code>foto</code> il nome esatto del file, quindi seleziona tutti i file immagine.</li><li>Controlla gli errori e gli avvisi dell’anteprima; solo dopo scegli «Sostituisci il catalogo».</li><li>Il brief si modifica nella sezione Missione. Il corsista usa gli strumenti in Catalogo, Pianta e Consegna.</li><li>Per consegnare: inserire facoltativamente il codice corsista e stampare o salvare in PDF dal browser.</li></ol><div class="alert info">Catalogo iniziale completo: 48 referenze fittizie abbinate per codice e disponibili anche in un browser nuovo. L’importazione CSV sostituisce il catalogo solo nel browser corrente.</div><div class="alert warn">La memoria del browser è locale alla postazione: non cancellare i dati di navigazione e usa lo stesso browser/dispositivo per riprendere il lavoro. Per il futuro modulo esterno, valorizzare soltanto EXTERNAL_SUBMISSION_URL in src/config.js con un endpoint HTTPS reale; senza URL valido il pulsante di invio resta nascosto.</div></div></div>
      </section>
      <footer class="footer"><span>Fiordaliso è un negozio fittizio · ambiente didattico.</span><span>Progetto didattico ideato e progettato da Anna Rita De Rosa. Piattaforma realizzata con Manus</span><span>Questa app non invia i dati a un server esterno.</span></footer>
    </main>`;
  if (focusKey) {
    const next = root.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`);
    if (next) { next.focus({ preventScroll: true }); if (Number.isInteger(start) && typeof next.setSelectionRange === 'function') next.setSelectionRange(start, end); }
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB non disponibile'));
    const request = indexedDB.open('FiordalisoVisualLab', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Errore nel database locale'));
  });
}
async function restore() {
  try {
    const db = await openDb();
    const saved = await new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readonly'); const req = tx.objectStore('state').get(STORE_KEY);
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
    });
    db.close();
    if (saved && Array.isArray(saved.catalog) && Array.isArray(saved.placements)) state = { ...state, ...saved, answers: Array.isArray(saved.answers) ? saved.answers : ['', '', ''] };
    else {
      try { const local = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); if (local) state = { ...state, ...local }; } catch {}
    }
    if (!state.catalogVersion && state.catalog.length <= 4 && state.catalog.every(p => p.demo)) { state.catalog = structuredClone(FULL_CATALOG); state.catalogVersion = 'visual-48-v1'; state.catalogImported = false; }
    state.exercise = { firstLayoutSaved:false, stockoutCode:'', note:'', ...(state.exercise||{}) };
    if (!state.catalogImported && state.catalogVersion !== 'visual-48-v1' && state.catalog.length === 4) { state.catalog=structuredClone(FULL_CATALOG); state.catalogVersion='visual-48-v1'; }
    if (state.catalog.length === 4 && state.catalog.every(p=>p.demo)) { state.catalog=structuredClone(FULL_CATALOG); state.catalogVersion='visual-48-v1'; state.catalogImported=false; }
    if (!Array.isArray(state.answers)) state.answers=['','',''];
  } catch {
    try { const local = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); if (local) state = { ...state, ...local }; } catch {}
  }
  if (state.catalog.length <= 4 && state.catalog.every(p=>p.demo)) { state.catalog=structuredClone(FULL_CATALOG); state.catalogVersion='visual-48-v1'; state.catalogImported=false; }
  state.exercise={firstLayoutSaved:false,stockoutCode:'',note:'',...(state.exercise||{})};
  scheduleSave();
}
async function persist() {
  saveMessage = 'Salvataggio…';
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => { const tx = db.transaction('state', 'readwrite'); tx.objectStore('state').put(state, STORE_KEY); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    db.close(); saveMessage = 'Salvato su questo dispositivo';
  } catch (error) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); saveMessage = 'Salvato in memoria browser'; }
    catch { saveMessage = 'Attenzione: memoria piena'; console.warn('Salvataggio locale non riuscito', error); }
  }
  const status = document.querySelector('.save-state'); if (status) status.textContent = saveMessage;
}
function scheduleSave() { saveMessage = 'Salvataggio…'; clearTimeout(saveTimer); saveTimer = setTimeout(persist, 240); const status = document.querySelector('.save-state'); if (status) status.textContent = saveMessage; }
function pushHistory() { history.push(clone(state.placements)); if (history.length > 40) history.shift(); }
function clearSelection() { selectedCode = ''; moveFrom = ''; pendingPlacement = null; }
function setNotice(message, kind = 'info') {
  const plan = document.querySelector('.plan-panel'); if (!plan) return;
  const old = plan.querySelector('.interaction-notice'); old?.remove();
  const note = document.createElement('div'); note.className = `alert ${kind} interaction-notice`; note.textContent = message;
  plan.prepend(note); setTimeout(() => note.remove(), 5000);
}
function targetSlot(shelf, seat, moveId = '') {
  const shelfInfo = SHELVES.find(item => item.id === shelf);
  if (!shelfInfo || !Number.isInteger(seat) || seat < 1 || seat > shelfInfo.capacity) { setNotice('Scegli un posto valido dell’espositore.', 'warn'); return; }
  if (atSlot(shelf, seat).some(item => item.id !== moveId)) { setNotice('Questo posto è già occupato. Scegli uno spazio libero.', 'warn'); return; }
  const ex=currentExercise();
  if (!ex.firstLayoutSaved && !['vetrina','tavolo'].includes(shelf)) { setNotice('Nel primo momento usa solo vetrina e tavolo ingresso.', 'warn'); return; }
  if (!ex.firstLayoutSaved && !moveId && firstSixPlacements().length >= 6) { setNotice('Hai già scelto sei referenze. Salva la prima proposta per continuare.', 'warn'); return; }
  if (!selectedCode && !moveId) { setNotice('Seleziona prima una referenza dal catalogo oppure trascinala qui.', 'info'); return; }
  if (moveId && !moveFrom) {
    const existing = state.placements.find(item => item.id === moveId);
    if (!existing) return;
    moveFrom = moveId; selectedCode = existing.code;
  }
  const product = productByCode(selectedCode);
  if (!product) { setNotice('La referenza selezionata non è disponibile nel catalogo.', 'warn'); return; }
  selectedShelf = shelf;
  pendingPlacement = { shelf, seat, moveFrom };
  render();
  setNotice(`Destinazione pronta: ${shelfInfo.name}, posto ${seat}. Conferma per applicare la modifica.`, 'info');
}
function confirmPlacement() {
  if (!pendingPlacement || !selectedCode) return;
  const { shelf, seat } = pendingPlacement;
  const source = pendingPlacement.moveFrom || moveFrom;
  if (atSlot(shelf, seat).some(item => item.id !== source)) { pendingPlacement = null; render(); setNotice('Il posto è stato occupato. Scegline un altro.', 'warn'); return; }
  if (!source && placedCount() >= 32) { setNotice('La pianta contiene già 32 referenze. Rimuovine una prima di aggiungerne un’altra.', 'warn'); return; }
  if (!source && state.placements.some(item=>item.code===selectedCode)) { setNotice('Questa referenza è già in pianta. Scegline un’altra.', 'warn'); return; }
  pushHistory();
  if (source) {
    const record = state.placements.find(item => item.id === source);
    if (record) { record.shelf = shelf; record.seat = seat; }
  } else {
    state.placements.push({ id: `p-${Date.now()}-${Math.random().toString(36).slice(2,7)}`, code: selectedCode, shelf, seat });
  }
  const message = source ? 'Referenza spostata.' : 'Referenza aggiunta alla pianta.';
  clearSelection(); selectedShelf = shelf; scheduleSave(); render(); setNotice(message, 'info');
}
function doUndo() {
  if (!history.length) return;
  state.placements = history.pop(); clearSelection(); scheduleSave(); render(); setNotice('Ultima modifica annullata.', 'info');
}
function handleDragStart(event) {
  const cardEl = event.target.closest('[data-drag-code]');
  const slotEl = event.target.closest('[data-drag-placement]');
  if (cardEl) { event.dataTransfer.setData('text/plain', JSON.stringify({ code: cardEl.dataset.dragCode })); event.dataTransfer.effectAllowed = 'copy'; }
  else if (slotEl) { event.dataTransfer.setData('text/plain', JSON.stringify({ placement: slotEl.dataset.dragPlacement })); event.dataTransfer.effectAllowed = 'move'; }
}
function handleDrop(event) {
  const slot = event.target.closest('[data-slot]'); if (!slot) return;
  event.preventDefault(); slot.classList.remove('drag-over');
  try {
    const payload = JSON.parse(event.dataTransfer.getData('text/plain'));
    if (payload.placement) {
      const item = state.placements.find(p => p.id === payload.placement); if (!item) return;
      selectedCode = item.code; moveFrom = item.id; selectedShelf = slot.dataset.shelf;
      targetSlot(slot.dataset.shelf, Number(slot.dataset.seat), item.id);
    } else if (payload.code) {
      selectedCode = payload.code; moveFrom = ''; selectedShelf = slot.dataset.shelf;
      targetSlot(slot.dataset.shelf, Number(slot.dataset.seat));
    }
  } catch { setNotice('Non è stato possibile leggere la referenza trascinata.', 'warn'); }
}

root.addEventListener('click', async event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  const selectBtn = event.target.closest('[data-select]');
  const shelfBtn = event.target.closest('[data-choose-shelf]');
  const slot = event.target.closest('[data-slot]');
  const move = event.target.closest('[data-move]');
  const remove = event.target.closest('[data-remove]');
  if (selectBtn) { selectedCode = selectBtn.dataset.select; moveFrom = ''; pendingPlacement = null; render(); document.querySelector('#pianta')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
  if (shelfBtn) { selectedShelf = shelfBtn.dataset.chooseShelf; pendingPlacement = null; render(); return; }
  if (move) { const item = state.placements.find(p => p.id === move.dataset.move); if (!item) return; selectedCode = item.code; moveFrom = item.id; selectedShelf = ''; pendingPlacement = null; render(); setNotice('Scegli l’espositore di destinazione e poi un posto libero.', 'info'); return; }
  if (remove) { pushHistory(); state.placements = state.placements.filter(item => item.id !== remove.dataset.remove); scheduleSave(); render(); setNotice('Referenza rimossa dalla pianta. Puoi annullare la modifica.', 'info'); return; }
  if (slot) { targetSlot(slot.dataset.shelf, Number(slot.dataset.seat)); return; }
  if (action === 'edit-brief') { editingBrief = !editingBrief; render(); return; }
  if (action === 'save-first-layout') {
    const first=firstSixPlacements(); if(first.length!==6){setNotice('Completa sei referenze tra vetrina e tavolo ingresso prima di salvare.','warn');return;}
    const ex=currentExercise();ex.firstLayoutSaved=true;ex.stockoutCode=(first.find(item => productByCode(item.code)?.verified > 0) || first[0]).code;state.firstLayoutSnapshot=clone(first);scheduleSave();render();document.querySelector('#passaggi')?.scrollIntoView({behavior:'smooth'});return;
  }
  if (action === 'copy-summary') { try { await navigator.clipboard.writeText(buildSummary());const el=document.querySelector('#copyStatus');if(el)el.textContent='Riepilogo copiato negli appunti.'; } catch { const box=document.querySelector('.summary-text');const range=document.createRange();range.selectNodeContents(box);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);const el=document.querySelector('#copyStatus');if(el)el.textContent='Seleziona il testo e copialo manualmente.'; } return; }
  if (action === 'download-summary') { downloadBlob(new Blob([buildSummary()],{type:'text/plain;charset=utf-8'}),'fiordaliso-riepilogo.txt');return; }
  if (action === 'cancel-selection') { clearSelection(); selectedShelf = ''; render(); return; }
  if (action === 'confirm-placement') { confirmPlacement(); return; }
  if (action === 'undo') { doUndo(); return; }
  if (action === 'reset-filters') { filters = { query: '', category: '', family: '', availability: 'all', sort: 'name' }; render(); return; }
  if (action === 'print') { window.print(); return; }
  if (action === 'export-catalog') { downloadCsv(); return; }
  if (action === 'clear-import') { csvText = ''; importPreview = null; photoFiles = []; render(); return; }
  if (action === 'import-catalog') {
    if (!importPreview || importPreview.errors.length || !importPreview.products.length) return;
    const products = importPreview.products;
    const removed = state.placements.filter(item => !products.some(p => p.code === item.code)).length;
    const promptText = `Sostituire il catalogo attuale con ${products.length} referenze valide?${removed ? ` Saranno rimossi ${removed} posizionamenti senza corrispondenza nel nuovo catalogo.` : ''}`;
    if (!window.confirm(promptText)) return;
    state.catalog = products; state.catalogImported = true; state.catalogVersion = 'imported';
    state.placements = state.placements.filter(item => products.some(p => p.code === item.code));
    history = []; clearSelection(); csvText = ''; importPreview = null; photoFiles = []; scheduleSave(); render();
    document.querySelector('#docente')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (action === 'reset-work') {
    if (!window.confirm('Cancellare codice corsista, pianta e risposte? Il catalogo e il brief resteranno.')) return;
    pushHistory(); state.placements = []; state.studentCode = ''; state.answers = ['', '', '']; state.exercise={firstLayoutSaved:false,stockoutCode:'',note:''}; clearSelection(); scheduleSave(); render(); return;
  }
});

root.addEventListener('input', event => {
  const filter = event.target.dataset.filter;
  if (filter) {
    filters[filter] = event.target.value;
    if (filter === 'category') { filters.family = ''; render(); }
    else render();
    return;
  }
  if (event.target.id === 'briefText') { state.brief = event.target.value; scheduleSave(); return; }
  if (event.target.dataset.answer === 'studentCode') { state.studentCode = event.target.value; scheduleSave(); document.querySelector('.summary-text').textContent = buildSummary(); return; }
  if (event.target.dataset.answer !== undefined) { state.answers[Number(event.target.dataset.answer)] = event.target.value; scheduleSave(); render(); return; }
  if (event.target.id === 'colleagueNote') { currentExercise().note=event.target.value; scheduleSave(); const summary=document.querySelector('.summary-text');if(summary)summary.textContent=buildSummary(); return; }
});
root.addEventListener('change', event => {
  if (event.target.id === 'csvFile') {
    const file = event.target.files?.[0]; if (!file) return;
    file.text().then(text => { csvText = text.replace(/^\ufeff/, ''); processImport(); }).catch(() => { importPreview = { errors: ['Non è stato possibile leggere il CSV.'], warnings: [], products: [] }; render(); });
    return;
  }
  if (event.target.id === 'photos') {
    photoFiles = [...(event.target.files || [])];
    const count = document.querySelector('#photoCount'); if (count) count.textContent = `${photoFiles.length} foto selezionate`;
    if (csvText) processImport();
    return;
  }
  if (event.target.dataset.filter) {
    const key = event.target.dataset.filter; filters[key] = event.target.value;
    if (key === 'category') filters.family = '';
    render();
  }
});
root.addEventListener('dragstart', handleDragStart);
root.addEventListener('dragover', event => { const slot = event.target.closest('[data-slot]'); if (slot) { event.preventDefault(); slot.classList.add('drag-over'); } });
root.addEventListener('dragleave', event => { const slot = event.target.closest('[data-slot]'); if (slot && !slot.contains(event.relatedTarget)) slot.classList.remove('drag-over'); });
root.addEventListener('drop', handleDrop);
root.addEventListener('keydown', event => { const slot = event.target.closest('[data-slot]'); if (slot && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); targetSlot(slot.dataset.shelf, Number(slot.dataset.seat)); } });

await restore();
render();
if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
