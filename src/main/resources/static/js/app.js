const API = '/api/v1';
const POLL_MS = 4000;
const MAX_QTY = 1000;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
    hubs: [],            // [{id, code}]
    hubNames: {},        // id -> "Anna Nagar"
    categories: [],
    cells: new Map(),    // "hubId|category" -> {units, status}
    orders: [],
    orderSig: null,
    seenOrderIds: null,
    alertCount: 0,
    alertKeys: null,
    catalogues: {},      // hubId -> Map(productId -> {id, sku, name, unitPrice, available})
    draft: null,
    reading: false,
    drill: null,
    lastSync: 0,
    online: null,
    kpi: { alerts: 0, orders: 0, sales: 0 },
    reorder: [],
    reorderSig: null,
    reorderHub: 'all',
    reorderShowAll: false,
    reorderAnnounced: false
};

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let keySeq = 0;
const newKey = () => 'l' + (++keySeq);

// ---------- Helpers ----------

function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

const units = (n) => Math.round(n).toLocaleString('en-IN');

function rupees(n) {
    const v = Number(n) || 0;
    return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: Number.isInteger(v) ? 0 : 2 });
}

function parseTime(ts) {
    // LocalDateTime from the server has no zone, so the browser reads it as local time.
    return new Date(String(ts).replace(/(\.\d{3})\d+/, '$1'));
}

function ago(ts) {
    const s = Math.max(0, (Date.now() - parseTime(ts).getTime()) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return parseTime(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const isToday = (ts) => parseTime(ts).toDateString() === new Date().toDateString();
const hubLabel = (id) => state.hubNames[id] || (state.hubs.find((h) => h.id === id) || {}).code || 'Hub ' + id;
const hubCode = (id) => (state.hubs.find((h) => h.id === id) || {}).code || '';

async function fetchJson(path, options) {
    const res = await fetch(API + path, options);
    const body = await res.json().catch(() => null);
    if (!res.ok) {
        throw new Error((body && body.error) || 'Request failed (' + res.status + ')');
    }
    return body;
}

function postJson(path, payload) {
    return fetchJson(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
}

function toast(message, type = 'info', life = 4500) {
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.style.setProperty('--life', life + 'ms');
    el.textContent = message;
    $('toasts').appendChild(el);
    setTimeout(() => {
        el.classList.add('out');
        setTimeout(() => el.remove(), 300);
    }, life);
}

function shake(el) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(() => el.classList.remove('shake'), 600);
}

/** Counts a number up or down to its new value instead of jumping. */
function animateNumber(el, to, format = units, duration = 750) {
    const from = typeof el._value === 'number' ? el._value : 0;
    el._value = to;
    cancelAnimationFrame(el._raf);
    if (REDUCED_MOTION || from === to) {
        el.textContent = format(to);
        return;
    }
    const start = performance.now();
    const tick = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = format(t < 1 ? Math.round(from + (to - from) * eased) : to);
        if (t < 1) el._raf = requestAnimationFrame(tick);
    };
    el._raf = requestAnimationFrame(tick);
}

function stockStatus(qty, threshold) {
    if (qty * 2 <= threshold) return 'CRITICAL';
    if (qty <= threshold) return 'WARNING';
    return 'HEALTHY';
}

const STATUS_TEXT = { HEALTHY: 'Healthy', WARNING: 'Low', CRITICAL: 'Critical' };

// ---------- Icons ----------

const ICONS = {
    sack: '<path d="M8 7c0-1.7 1.8-3 4-3s4 1.3 4 3l1.6 11a2.4 2.4 0 0 1-2.4 2.7H8.8a2.4 2.4 0 0 1-2.4-2.7z"/><path d="M9 4.5 8 2.5M15 4.5l1-2M10 13h4"/>',
    oil: '<path d="M10 2.5h4v3l2.2 3.2V19a2.5 2.5 0 0 1-2.5 2.5h-3.4A2.5 2.5 0 0 1 7.8 19V8.7L10 5.5z"/><path d="M8 13h8"/><path d="M12 15.5c-1 1.2-1 2.4 0 2.8 1-.4 1-1.6 0-2.8z"/>',
    snacks: '<path d="M6 3l1.4 2L6 7v12l1.4 2h9.2L18 19V7l-1.4-2L18 3z"/><circle cx="10.5" cy="12" r="1.6"/><circle cx="14" cy="14.5" r="1.2"/>',
    cup: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8.5 2.5c0 1.5 1 1.5 1 3M12.5 2.5c0 1.5 1 1.5 1 3"/>',
    soap: '<rect x="3.5" y="10" width="17" height="10" rx="4"/><path d="M8 15h8"/><circle cx="15" cy="5.5" r="2"/><circle cx="19.5" cy="3.5" r="1"/><circle cx="10" cy="6" r="1.2"/>',
    spray: '<path d="M8.5 9h6l1.5 3.5V20a1.5 1.5 0 0 1-1.5 1.5H8.5A1.5 1.5 0 0 1 7 20v-7.5z"/><path d="M10 9V5.5h4.5L18 3.5M14.5 5.5h3"/><path d="M20 6.5h.01M21 9h.01"/>',
    box: '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
    warehouse: '<path d="M3 21V9l9-5 9 5v12"/><path d="M7 21v-8h10v8M7 17h10"/>'
};

const icon = (name) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || ICONS.box) + '</svg>';

function categoryIcon(category) {
    const c = category.toLowerCase();
    const pick = c.includes('staple') ? ['sack', '#f2b441']
        : c.includes('oil') ? ['oil', '#e9c13b']
        : c.includes('snack') ? ['snacks', '#ff6b5e']
        : c.includes('bever') ? ['cup', '#c98f55']
        : c.includes('personal') ? ['soap', '#5ab0ff']
        : c.includes('home') ? ['spray', '#3ccfb4']
        : ['box', '#a993ff'];
    return '<span class="cat-icon" style="--c:' + pick[1] + '">' + icon(pick[0]) + '</span>';
}

// ---------- Petti, the stock-keeper mascot ----------

const petti = { holdUntil: 0, tip: 0, typing: null, lastMood: 'idle', started: false };

function say(text, mood = 'idle', holdMs = 6000) {
    const scene = $('scene');
    if (!scene) return;
    scene.classList.remove('mood-idle', 'mood-happy', 'mood-thinking', 'mood-worried', 'mood-sleepy');
    void scene.offsetWidth;
    scene.classList.add('mood-' + mood);
    petti.lastMood = mood;
    petti.holdUntil = holdMs === 0 ? Infinity : Date.now() + holdMs;

    const bubble = $('bubble');
    bubble.classList.remove('pop');
    void bubble.offsetWidth;
    bubble.classList.add('pop');

    const out = $('bubbleText');
    clearInterval(petti.typing);
    if (REDUCED_MOTION) {
        out.textContent = text;
        return;
    }
    let i = 0;
    out.innerHTML = '<span class="caret"></span>';
    petti.typing = setInterval(() => {
        i += 2;
        out.textContent = text.slice(0, i);
        if (i >= text.length) {
            clearInterval(petti.typing);
        } else {
            out.insertAdjacentHTML('beforeend', '<span class="caret"></span>');
        }
    }, 22);
}

function relax() {
    petti.holdUntil = 0;
}

function pettiTips() {
    const tips = [];
    if (state.kpi.alerts > 0) {
        tips.push(state.kpi.alerts + ' items are running low. The red cells on the heatmap need a reorder soon.');
    }
    tips.push(state.kpi.orders
        ? 'Today so far: ' + state.kpi.orders + ' order' + (state.kpi.orders === 1 ? '' : 's') + ' worth ' + rupees(state.kpi.sales) + '.'
        : 'No orders yet today. Paste a shop’s WhatsApp message on the right and I’ll get it packed.');
    if (state.reorder.length > 0) {
        tips.push(reorderLine(state.reorder[0]));
    }
    tips.push('Shops can write brand names like Parle-G or Colgate, or Tamil words like sakkarai. Gemini maps them to our products.');
    tips.push('Click any cell on the heatmap to see its products and add stock.');
    tips.push('Tip: press Ctrl + Enter in the order box to read an order quickly.');
    return tips;
}

function pettiTick() {
    if (Date.now() < petti.holdUntil) return;
    const tips = pettiTips();
    petti.tip = (petti.tip + 1) % tips.length;
    say(tips[petti.tip], 'idle', 9000);
}

function dispatchVan() {
    const scene = $('scene');
    scene.classList.remove('dispatch');
    void scene.offsetWidth;
    scene.classList.add('dispatch');
    setTimeout(() => scene.classList.remove('dispatch'), 4400);
}

// ---------- Theme ----------

function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.classList.add('theme-switching');
    root.dataset.theme = next;
    try { localStorage.setItem('kirana.theme', next); } catch (e) { /* storage is optional */ }
    setTimeout(() => root.classList.remove('theme-switching'), 500);
    say(next === 'dark' ? 'Night shift on. Lights dimmed in the warehouse.' : 'Good morning! Shutters up, day mode on.', 'happy', 4000);
}

// ---------- Live status ----------

function setLive(online) {
    const was = state.online;
    if (online === false && was !== false) {
        say('The server isn\u2019t answering. I\u2019ll keep knocking every few seconds\u2026', 'sleepy', 0);
    } else if (online && was === false) {
        say('We\u2019re back online. Everything is synced again.', 'happy', 5000);
    }
    state.online = online;
    if (online) state.lastSync = Date.now();
    renderLive();
}

function renderLive() {
    const el = $('live');
    el.classList.toggle('on', state.online === true);
    el.classList.toggle('off', state.online === false);
    if (state.online === false) {
        $('liveText').textContent = 'Offline · retrying';
    } else if (state.online) {
        const s = Math.round((Date.now() - state.lastSync) / 1000);
        $('liveText').textContent = 'Live · synced ' + (s < 2 ? 'just now' : s + 's ago');
    }
}

// ---------- Heatmap ----------

async function loadHeatmap() {
    const cells = await fetchJson('/inventory/heatmap');

    const hubMap = new Map();
    cells.forEach((c) => hubMap.set(c.warehouseId, c.warehouseCode));
    const hubs = [...hubMap].map(([id, code]) => ({ id, code })).sort((a, b) => a.id - b.id);
    const categories = [...new Set(cells.map((c) => c.category))];

    const shapeChanged =
        hubs.map((h) => h.id).join() !== state.hubs.map((h) => h.id).join() ||
        categories.join('|') !== state.categories.join('|');

    state.hubs = hubs;
    state.categories = categories;

    if (shapeChanged) {
        buildHeatmap(cells);
        fillHubSelect();
        loadHubNames();
    } else {
        updateHeatmap(cells, false);
    }

    const total = cells.reduce((sum, c) => sum + c.totalUnits, 0);
    animateNumber($('kpiUnits'), total);
    $('kpiUnitsSub').textContent = 'across ' + hubs.length + ' hubs';
}

function buildHeatmap(cells) {
    const grid = $('heatmap');
    grid.style.gridTemplateColumns =
        'minmax(110px, 150px) repeat(' + state.hubs.length + ', minmax(110px, 1fr))';

    let html = '<div class="hm-corner">Category</div>';
    state.hubs.forEach((h) => {
        html += '<div class="hm-head" data-hub="' + h.id + '">' + icon('warehouse') + '<div>' +
                '<span class="hm-name">' + esc(hubLabel(h.id)) + '</span>' +
                '<span class="hm-code">' + esc(h.code) + '</span></div></div>';
    });

    let i = 0;
    state.categories.forEach((category) => {
        html += '<div class="hm-category">' + categoryIcon(category) + '<span>' + esc(category) + '</span></div>';
        state.hubs.forEach((h) => {
            html += '<button class="cell" style="--i:' + (i++) + '" data-hub="' + h.id +
                    '" data-cat="' + esc(category) + '">' +
                    '<span class="cell-units">0</span>' +
                    '<span class="cell-status"></span>' +
                    '<span class="cell-bar"><i></i></span>' +
                    '</button>';
        });
    });

    grid.innerHTML = html;
    state.cells.clear();
    updateHeatmap(cells, true);
}

function updateHeatmap(cells, first) {
    const grid = $('heatmap');
    const rowMax = {};
    cells.forEach((c) => { rowMax[c.category] = Math.max(rowMax[c.category] || 0, c.totalUnits); });

    cells.forEach((c) => {
        const el = grid.querySelector('.cell[data-hub="' + c.warehouseId + '"][data-cat="' + CSS.escape(c.category) + '"]');
        if (!el) return;

        const key = c.warehouseId + '|' + c.category;
        const prev = state.cells.get(key);
        state.cells.set(key, { units: c.totalUnits, status: c.status });

        if (first || !prev || prev.status !== c.status) {
            el.className = 'cell ' + c.status + (first ? ' enter' : '');
        }
        el.querySelector('.cell-status').textContent = STATUS_TEXT[c.status] || c.status;
        el.setAttribute('aria-label', c.category + ' at ' + hubLabel(c.warehouseId) + ': ' +
            c.totalUnits + ' units, ' + (STATUS_TEXT[c.status] || c.status));

        const bar = el.querySelector('.cell-bar i');
        const pct = rowMax[c.category] ? Math.max(4, (c.totalUnits / rowMax[c.category]) * 100) : 0;
        if (first) {
            requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = pct + '%'; }));
        } else {
            bar.style.width = pct + '%';
        }

        animateNumber(el.querySelector('.cell-units'), c.totalUnits, units, first ? 900 : 750);
        if (prev && prev.units !== c.totalUnits) {
            flashCell(el, c.totalUnits - prev.units);
        }
    });
}

function flashCell(el, delta) {
    el.classList.remove('flash-up', 'flash-down', 'enter');
    void el.offsetWidth;
    el.classList.add(delta > 0 ? 'flash-up' : 'flash-down');
    setTimeout(() => el.classList.remove('flash-up', 'flash-down'), 1300);

    const tag = document.createElement('span');
    tag.className = 'cell-delta ' + (delta > 0 ? 'up' : 'down');
    tag.textContent = (delta > 0 ? '+' : '−') + units(Math.abs(delta));
    el.appendChild(tag);
    setTimeout(() => tag.remove(), 1700);
}

async function loadHubNames() {
    const category = state.categories[0];
    if (!category) return;
    await Promise.all(state.hubs.map(async (h) => {
        if (state.hubNames[h.id]) return;
        try {
            const stocks = await fetchJson('/inventory/stocks?warehouseId=' + h.id +
                                           '&category=' + encodeURIComponent(category));
            if (stocks[0] && stocks[0].warehouse && stocks[0].warehouse.name) {
                state.hubNames[h.id] = stocks[0].warehouse.name.replace(/\s+Hub$/i, '');
            }
        } catch (err) {
            // the code is shown instead of the name
        }
    }));
    document.querySelectorAll('.hm-head').forEach((el) => {
        el.querySelector('.hm-name').textContent = hubLabel(Number(el.dataset.hub));
    });
    fillHubSelect();
    if (state.reorderSig !== null) renderReorder(false);
}

function fillHubSelect() {
    const select = $('deskHub');
    const current = Number(select.value) || (state.hubs[0] && state.hubs[0].id);
    select.innerHTML = state.hubs.map((h) =>
        '<option value="' + h.id + '">' + esc(hubLabel(h.id)) + ' · ' + esc(h.code) + '</option>'
    ).join('');
    if (current) select.value = String(current);
}

// ---------- Catalogue (products + stock at one hub) ----------

async function loadCatalogue(hubId) {
    const lists = await Promise.all(state.categories.map((category) =>
        fetchJson('/inventory/stocks?warehouseId=' + hubId + '&category=' + encodeURIComponent(category))));
    const map = new Map();
    lists.flat().forEach((s) => {
        map.set(s.product.id, {
            id: s.product.id,
            sku: s.product.sku,
            name: s.product.name,
            category: s.product.category,
            unitPrice: Number(s.product.unitPrice),
            available: s.quantityAvailable
        });
    });
    state.catalogues[hubId] = map;
    return map;
}

// ---------- Orders feed ----------

async function loadOrders() {
    const orders = await fetchJson('/orders');
    const sig = orders.map((o) => o.id).join(',');
    const firstLoad = state.seenOrderIds === null;
    const fresh = new Set(firstLoad ? [] : orders.filter((o) => !state.seenOrderIds.has(o.id)).map((o) => o.id));

    state.orders = orders;
    state.seenOrderIds = new Set(orders.map((o) => o.id));

    if (sig !== state.orderSig) {
        state.orderSig = sig;
        renderOrders(fresh);
    } else {
        updateOrderTimes();
    }

    const today = orders.filter((o) => isToday(o.createdAt));
    const viaAi = today.filter((o) => o.source === 'AI_CHAT').length;
    state.kpi.orders = today.length;
    state.kpi.sales = today.reduce((sum, o) => sum + Number(o.totalAmount), 0);
    animateNumber($('kpiOrders'), today.length);
    animateNumber($('kpiSales'), today.reduce((sum, o) => sum + Number(o.totalAmount), 0), rupees);
    $('kpiOrdersSub').textContent = today.length ? viaAi + ' read by Gemini' : 'none yet';
}

function renderOrders(fresh) {
    const list = $('orders');
    if (state.orders.length === 0) {
        list.innerHTML = '<li class="empty">No orders yet. Paste a shop\'s WhatsApp message into the ' +
                         'AI order desk to place the first one.</li>';
        return;
    }

    const open = new Set([...list.querySelectorAll('details[open]')].map((d) => d.dataset.id));

    list.innerHTML = state.orders.slice(0, 8).map((o) => {
        const items = o.items.map((it) =>
            '<li><span>' + esc(it.name) + ' × ' + it.quantity + '</span>' +
            '<span class="mono">' + rupees(it.lineTotal) + '</span></li>').join('');
        const isAi = o.source === 'AI_CHAT';
        return '<li class="order' + (fresh.has(o.id) ? ' new' : '') + '">' +
            '<details data-id="' + o.id + '"' + (open.has(String(o.id)) ? ' open' : '') + '><summary>' +
            '<span class="src ' + esc(o.source) + '">' + (isAi ? '✦ AI' : 'Manual') + '</span>' +
            '<span class="order-no">' + esc(o.orderNumber) + '</span>' +
            '<span class="order-shop">' + esc(o.shopName) +
            '<small>' + o.items.length + ' item' + (o.items.length === 1 ? '' : 's') + ' · ' +
            esc(hubLabel(o.warehouseId)) + '</small></span>' +
            '<span class="order-amt">' + rupees(o.totalAmount) + '</span>' +
            '<time data-ts="' + esc(o.createdAt) + '">' + ago(o.createdAt) + '</time>' +
            '</summary><ul class="order-items">' + items + '</ul>' +
            (o.rawText ? '<p class="order-raw">Shop wrote: “' + esc(o.rawText) + '”</p>' : '') +
            '</details></li>';
    }).join('');
}

function updateOrderTimes() {
    document.querySelectorAll('#orders time[data-ts]').forEach((t) => {
        t.textContent = ago(t.dataset.ts);
    });
}

// ---------- Low-stock alerts ----------

async function loadAlerts() {
    const alerts = await fetchJson('/alerts/low-stock');
    const keys = new Set(alerts.map((a) => a.warehouseId + '-' + a.productId));

    state.kpi.alerts = alerts.length;
    animateNumber($('kpiAlerts'), alerts.length);
    $('kpiAlertsTile').classList.toggle('alert', alerts.length > 0);

    if (state.alertKeys === null) {
        if (alerts.length > 0) {
            toast(alerts.length + ' items are at or below their reorder level', 'warn');
        }
    } else {
        const fresh = alerts.filter((a) => !state.alertKeys.has(a.warehouseId + '-' + a.productId));
        fresh.forEach((a) => {
            toast('Low stock: ' + a.productName + ' at ' + hubLabel(a.warehouseId) +
                  ' (' + a.quantityAvailable + ' left)', 'warn');
        });
        if (fresh.length > 0) {
            const a = fresh[0];
            setTimeout(() => say('Uh-oh! ' + a.productName + ' is down to ' + a.quantityAvailable + ' at ' +
                hubLabel(a.warehouseId) + '. Time to reorder.', 'worried', 8000), 2500);
        }
    }
    state.alertKeys = keys;
}

// ---------- Reorder suggestions ----------

async function loadReorder() {
    const list = await fetchJson('/reorder/suggestions');
    const sig = list.map((s) => s.warehouseId + ':' + s.productId + ':' + s.quantityAvailable + ':' + s.suggestedQuantity).join(',');
    state.reorder = list;
    if (sig !== state.reorderSig) {
        state.reorderSig = sig;
        renderReorder(true);
    }
    if (!state.reorderAnnounced && list.length > 0) {
        state.reorderAnnounced = true;
        const top = list[0];
        setTimeout(() => {
            if (Date.now() < petti.holdUntil) return;
            say(reorderLine(top), top.urgency === 'CRITICAL' ? 'worried' : 'idle', 9000);
        }, 9000);
    }
}

function coverText(s) {
    if (s.daysOfCover === null || s.daysOfCover === undefined) return 'No recent sales';
    const d = Number(s.daysOfCover);
    if (d < 1) return 'Less than a day left';
    return (Number.isInteger(d) ? d : d.toFixed(1)) + ' days left';
}

function reorderLine(s) {
    const hub = hubLabel(s.warehouseId);
    if (s.daysOfCover === null || s.daysOfCover === undefined) {
        return s.productName + ' at ' + hub + ' is below its reorder level. I\u2019d order ' + s.suggestedQuantity + ' more.';
    }
    return s.productName + ' at ' + hub + ' runs out in about ' + Math.max(1, Math.round(Number(s.daysOfCover))) +
        ' day' + (Math.round(Number(s.daysOfCover)) > 1 ? 's' : '') + '. I\u2019d order ' + s.suggestedQuantity + ' more.';
}

function visibleReorder() {
    return state.reorderHub === 'all'
        ? state.reorder
        : state.reorder.filter((s) => String(s.warehouseId) === state.reorderHub);
}

function renderReorder(animate) {
    // hub filter chips with counts
    const counts = {};
    state.reorder.forEach((s) => { counts[s.warehouseId] = (counts[s.warehouseId] || 0) + 1; });
    const chips = [['all', 'All hubs', state.reorder.length]]
        .concat(state.hubs.map((h) => [String(h.id), hubLabel(h.id), counts[h.id] || 0]));
    $('reorderFilter').innerHTML = chips.map(([id, label, n]) =>
        '<button role="tab" data-hub="' + id + '" aria-selected="' + (state.reorderHub === id) + '">' +
        esc(label) + '<span>' + n + '</span></button>').join('');

    const items = visibleReorder();
    const total = items.reduce((sum, s) => sum + Number(s.estimatedCost), 0);
    $('reorderTotal').innerHTML = items.length
        ? '<b>' + rupees(total) + '</b>' + items.length + ' item' + (items.length === 1 ? '' : 's') + ' to buy'
        : '';
    $('copyReorder').disabled = items.length === 0;

    const list = $('reorder');
    if (items.length === 0) {
        list.innerHTML = '<li class="empty">Nothing to reorder' +
            (state.reorderHub === 'all' ? '' : ' at ' + esc(hubLabel(Number(state.reorderHub)))) +
            '. Every item has more than a week of stock.</li>';
        $('reorderMore').hidden = true;
        return;
    }

    const limit = state.reorderShowAll ? items.length : 6;
    list.innerHTML = items.slice(0, limit).map((s, i) => {
        const known = s.daysOfCover !== null && s.daysOfCover !== undefined;
        const pct = known ? Math.max(3, Math.min(100, (Number(s.daysOfCover) / 14) * 100)) : 0;
        return '<li class="ro ' + s.urgency + '" style="' + (animate ? '--i:' + i : 'animation:none') + '">' +
            categoryIcon(s.category || '') +
            '<div class="ro-main"><b>' + esc(s.productName) + '</b><small>' + esc(hubLabel(s.warehouseId)) +
            ' \u00B7 ' + s.quantityAvailable + ' in stock \u00B7 reorder level ' + s.reorderThreshold + '</small></div>' +
            '<div class="ro-cover" title="' + esc(s.reason) + '">' +
            '<span><b>' + coverText(s) + '</b>' + (known ? ' \u00B7 ~' + Number(s.avgDailySales) + '/day' : '') + '</span>' +
            '<div class="cover-bar' + (known ? '' : ' unknown') + '"><i data-w="' + pct + '"></i></div></div>' +
            '<div class="ro-order"><b>+' + s.suggestedQuantity + '</b><small>' + rupees(s.estimatedCost) + '</small></div>' +
            '<span class="chip ' + s.urgency + '">' + (s.urgency === 'CRITICAL' ? 'Critical' : 'Soon') + '</span>' +
            '</li>';
    }).join('');

    requestAnimationFrame(() => requestAnimationFrame(() => {
        list.querySelectorAll('.cover-bar i').forEach((bar) => { bar.style.width = bar.dataset.w + '%'; });
    }));

    const more = $('reorderMore');
    more.hidden = items.length <= 6;
    more.textContent = state.reorderShowAll ? 'Show fewer' : 'Show all ' + items.length;
}

async function copyPurchaseList() {
    const items = visibleReorder();
    if (items.length === 0) return;

    const byHub = new Map();
    items.forEach((s) => {
        if (!byHub.has(s.warehouseId)) byHub.set(s.warehouseId, []);
        byHub.get(s.warehouseId).push(s);
    });

    const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    let text = 'Kirana Stock \u2013 purchase list (' + date + ')\n';
    byHub.forEach((list, hubId) => {
        text += '\n' + hubLabel(hubId) + ' (' + hubCode(hubId) + ')\n';
        list.forEach((s) => { text += '- ' + s.productName + ' (' + s.sku + ') x ' + s.suggestedQuantity + '\n'; });
    });
    text += '\nEstimated total: ' + rupees(items.reduce((sum, s) => sum + Number(s.estimatedCost), 0));

    try {
        await navigator.clipboard.writeText(text);
        toast('Purchase list copied. Paste it into WhatsApp or email for your supplier.', 'success');
        say('Purchase list copied! ' + items.length + ' item' + (items.length === 1 ? '' : 's') +
            ', ready to send to the supplier.', 'happy', 6000);
    } catch (err) {
        toast('Could not copy automatically. Your browser blocked clipboard access.', 'error');
    }
}

// ---------- Live refresh loop ----------

let refreshing = null;

function refresh() {
    if (!refreshing) {
        refreshing = Promise.all([loadHeatmap(), loadOrders(), loadAlerts(), loadReorder()])
            .then(() => setLive(true))
            .catch(() => setLive(false))
            .finally(() => { refreshing = null; });
    }
    return refreshing;
}

async function pollLoop() {
    if (!document.hidden) await refresh();
    setTimeout(pollLoop, POLL_MS);
}

// ---------- AI order desk ----------

const READING_STEPS = [
    'Gemini is reading your order…',
    'Matching items to your catalogue…',
    'Checking stock at the hub…'
];
let readingTimer = null;

function showReading(hubId) {
    let step = 0;
    $('draft').innerHTML =
        '<div class="reading">' +
        '<div class="reading-label"><span class="spark"></span><span id="readingText">' + READING_STEPS[0] + '</span></div>' +
        '<span class="skel"></span><span class="skel"></span><span class="skel"></span></div>';
    clearInterval(readingTimer);
    readingTimer = setInterval(() => {
        step = (step + 1) % READING_STEPS.length;
        const label = $('readingText');
        if (!label) return;
        const fresh = label.cloneNode();
        fresh.textContent = READING_STEPS[step].replace('the hub', hubLabel(hubId));
        label.replaceWith(fresh);
    }, 1100);
}

function stopReading() {
    clearInterval(readingTimer);
    readingTimer = null;
}

async function readOrder() {
    const text = $('orderText').value.trim();
    const hubId = Number($('deskHub').value);
    if (!text) {
        shake($('orderText'));
        $('orderText').focus();
        return;
    }
    if (state.reading || !hubId) return;

    state.reading = true;
    $('readOrder').disabled = true;
    showReading(hubId);
    const shop = $('shopName').value.trim();
    say('Reading ' + (shop ? shop + '\u2019s' : 'the') + ' order with Gemini. Hold on', 'thinking', 0);
    const started = performance.now();

    try {
        const [draft] = await Promise.all([
            postJson('/orders/parse', { text, warehouseId: hubId }),
            loadCatalogue(hubId)
        ]);
        // keep the reading state on screen long enough to be seen
        await wait(Math.max(0, 700 - (performance.now() - started)));

        if (!draft.lines || draft.lines.length === 0) {
            showDeskError('Gemini could not find any items in that message. Try rewording it, or add the items yourself.');
            return;
        }

        state.draft = {
            hubId,
            rawText: text,
            model: draft.model,
            fromAi: true,
            lines: draft.lines.map((l) => ({
                key: newKey(),
                text: l.text,
                productId: l.productId,
                sku: l.sku,
                name: l.name,
                unitPrice: l.unitPrice != null ? Number(l.unitPrice) : null,
                quantity: l.quantity
            }))
        };
        showDraft(true);
        const n = state.draft.lines.length;
        const issues = state.draft.problems;
        if (issues === 0) {
            say('Found ' + n + ' item' + (n === 1 ? '' : 's') + ', all matched and in stock. Check it and hit Confirm!', 'happy', 7000);
        } else {
            say('Found ' + n + ' item' + (n === 1 ? '' : 's') + '. ' + issues + (issues === 1 ? ' needs' : ' need') +
                ' your eyes. Look for the red and amber tags.', 'worried', 8000);
        }
    } catch (err) {
        showDeskError(err.message);
    } finally {
        stopReading();
        state.reading = false;
        $('readOrder').disabled = false;
    }
}

async function startManual() {
    const hubId = Number($('deskHub').value);
    if (!hubId) return;
    try {
        await loadCatalogue(hubId);
    } catch (err) {
        toast(err.message, 'error');
        return;
    }
    state.draft = {
        hubId,
        rawText: null,
        model: null,
        fromAi: false,
        lines: [{ key: newKey(), text: null, productId: null, quantity: 1 }]
    };
    showDraft(true);
}

function showDeskError(message) {
    stopReading();
    say('I couldn\u2019t get that order read. Try again, or add the items by hand.', 'worried', 7000);
    $('draft').innerHTML =
        '<div class="desk-error"><p><strong>Couldn\'t read the order.</strong> ' + esc(message) + '</p>' +
        '<div class="btns"><button class="btn ghost" data-act="retry">Try again</button>' +
        '<button class="btn ghost" data-act="manual">Add items manually</button></div></div>';
}

/** Works out each line's status the same way the server does, so edits are checked instantly. */
function evaluateDraft() {
    const d = state.draft;
    const catalogue = state.catalogues[d.hubId] || new Map();

    const wanted = new Map();
    d.lines.forEach((l) => {
        if (l.productId) wanted.set(l.productId, (wanted.get(l.productId) || 0) + (l.quantity || 0));
    });

    let total = 0;
    let problems = 0;
    d.lines.forEach((l) => {
        const item = l.productId ? catalogue.get(l.productId) : null;
        if (item) {
            l.name = item.name;
            l.sku = item.sku;
            l.unitPrice = item.unitPrice;
        }
        l.available = item ? item.available : 0;

        let status;
        if (!l.productId) status = 'UNMATCHED';
        else if (!(l.quantity >= 1 && l.quantity <= MAX_QTY)) status = 'CHECK_QUANTITY';
        else if (wanted.get(l.productId) > l.available) status = 'SHORT';
        else status = 'MATCHED';

        l.changed = l.status !== undefined && l.status !== status;
        l.status = status;
        l.lineTotal = l.productId && l.unitPrice != null && l.quantity > 0 ? l.unitPrice * l.quantity : 0;
        total += l.lineTotal;
        if (status !== 'MATCHED') problems++;
    });

    d.total = total;
    d.problems = problems;
}

function showDraft(animate) {
    const d = state.draft;
    $('draft').innerHTML =
        '<div class="draft-head"><span id="draftCount"></span>' +
        (d.fromAi ? '<span>read by <b>' + esc(d.model || 'Gemini') + '</b></span>' : '<span>manual order</span>') +
        '</div>' +
        '<ol class="lines" id="draftLines"></ol>' +
        '<button class="btn ghost full" data-act="add" style="margin-top:8px">+ Add item</button>' +
        '<div class="draft-foot">' +
        '<div class="draft-total"><span>Order total</span><strong id="draftTotal">₹0</strong></div>' +
        '<p class="draft-note" id="draftNote"></p>' +
        '<div class="draft-actions">' +
        '<button class="btn ghost" data-act="discard">Discard</button>' +
        '<button class="btn primary" id="confirmBtn" data-act="confirm">Confirm order</button>' +
        '</div></div>';
    updateDraft(animate);
}

function updateDraft(animate = false) {
    const d = state.draft;
    if (!d) return;
    evaluateDraft();

    const catalogue = state.catalogues[d.hubId] || new Map();
    const options = [...catalogue.values()].sort((a, b) => a.name.localeCompare(b.name));

    $('draftLines').innerHTML = d.lines.map((l, i) => {
        let product;
        if (l.status === 'UNMATCHED' || l.picking) {
            l.picking = true;
            product = '<select data-field="product" aria-label="Choose a product">' +
                '<option value="">Choose a product…</option>' +
                options.map((p) => '<option value="' + p.id + '"' + (p.id === l.productId ? ' selected' : '') + '>' +
                    esc(p.name) + ' — ' + p.available + ' in stock</option>').join('') +
                '</select>';
        } else {
            product = '<div class="line-name">' + esc(l.name) + '<small>' + esc(l.sku) + ' · ' +
                      rupees(l.unitPrice) + ' each</small></div>';
        }

        let hint;
        switch (l.status) {
            case 'MATCHED': hint = l.available + ' in stock at ' + esc(hubLabel(d.hubId)); break;
            case 'SHORT': hint = 'Only ' + l.available + ' in stock at ' + esc(hubLabel(d.hubId)) + ' — lower the quantity'; break;
            case 'CHECK_QUANTITY': hint = 'Check the quantity (1 to ' + MAX_QTY + ')'; break;
            default: hint = l.text ? 'Not in your catalogue — pick a product or remove the line' : 'Pick a product';
        }

        return '<li class="line ' + l.status + (animate ? ' enter' : '') + '" style="--i:' + i + '" data-key="' + l.key + '">' +
            (l.text ? '<div class="line-said">Shop wrote <q>' + esc(l.text) + '</q></div>' : '') +
            '<div class="line-main">' + product +
            '<div class="qty"><button data-act="dec" aria-label="Decrease">−</button>' +
            '<input data-field="qty" inputmode="numeric" value="' + (l.quantity || 0) + '" aria-label="Quantity">' +
            '<button data-act="inc" aria-label="Increase">+</button></div>' +
            '<span class="line-total">' + (l.lineTotal ? rupees(l.lineTotal) : '—') + '</span>' +
            '<button class="icon-btn" data-act="remove" aria-label="Remove line">×</button>' +
            '</div>' +
            '<div class="line-foot"><span class="chip ' + l.status + (l.changed ? ' pop' : '') + '">' +
            l.status.replace('_', ' ') + '</span><span>' + hint + '</span></div>' +
            '</li>';
    }).join('');

    $('draftCount').textContent = d.lines.length + ' item' + (d.lines.length === 1 ? '' : 's');
    animateNumber($('draftTotal'), d.total, rupees, 500);

    const note = $('draftNote');
    const confirm = $('confirmBtn');
    confirm.classList.remove('loading');
    confirm.textContent = 'Confirm order';
    if (d.lines.length === 0) {
        note.className = 'draft-note';
        note.textContent = 'Add at least one item.';
        confirm.disabled = true;
    } else if (d.problems > 0) {
        note.className = 'draft-note';
        note.textContent = 'Fix ' + d.problems + ' line' + (d.problems === 1 ? '' : 's') + ' before confirming.';
        confirm.disabled = true;
    } else {
        note.className = 'draft-note ok';
        note.textContent = 'All items matched and in stock.';
        confirm.disabled = false;
    }
}

function removeLine(li, line) {
    li.classList.add('leaving');
    setTimeout(() => {
        state.draft.lines = state.draft.lines.filter((l) => l !== line);
        updateDraft();
    }, REDUCED_MOTION ? 0 : 220);
}

async function confirmOrder() {
    const d = state.draft;
    const shopInput = $('shopName');
    const shopName = shopInput.value.trim();
    if (!shopName) {
        shake(shopInput);
        shopInput.focus();
        toast('Enter the shop name first', 'warn');
        return;
    }

    const btn = $('confirmBtn');
    btn.disabled = true;
    btn.classList.add('loading');
    btn.textContent = 'Placing order…';

    try {
        const order = await postJson('/orders', {
            shopName,
            warehouseId: d.hubId,
            items: d.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
            source: d.fromAi ? 'AI_CHAT' : 'MANUAL',
            rawText: d.fromAi ? d.rawText : null
        });
        try { localStorage.setItem('kirana.shop', shopName); } catch (e) { /* storage is optional */ }

        state.draft = null;
        $('draft').innerHTML =
            '<div class="success">' +
            '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="25"/><path d="M21 33l7 7 15-16"/></svg>' +
            '<h4>Order <span class="mono">' + esc(order.orderNumber) + '</span> placed</h4>' +
            '<p>' + esc(order.shopName) + ' · ' + rupees(order.totalAmount) + ' · stock deducted at ' +
            esc(hubLabel(order.warehouseId)) + '</p>' +
            '<button class="btn ghost" data-act="new">Take the next order</button></div>';
        toast(order.orderNumber + ' confirmed for ' + order.shopName, 'success');
        dispatchVan();
        say('Packed and loaded! ' + order.orderNumber + ' is on its way to ' + order.shopName + '.', 'happy', 8000);
        $('orderText').value = '';
        await refresh();
    } catch (err) {
        toast(err.message, 'error', 6000);
        try { await loadCatalogue(d.hubId); } catch (e) { /* keep the old numbers */ }
        updateDraft();
    }
}

function resetDesk() {
    relax();
    state.draft = null;
    stopReading();
    $('draft').innerHTML = '';
    $('orderText').focus();
}

// ---------- Drawer ----------

function openDrawer(title, html) {
    $('drawerTitle').textContent = title;
    $('drawerBody').innerHTML = html;
    $('drawer').classList.add('open');
    $('overlay').classList.add('show');
}

function closeDrawer() {
    $('drawer').classList.remove('open');
    $('overlay').classList.remove('show');
    state.drill = null;
}

async function openDrill(warehouseId, category) {
    state.drill = { warehouseId, category };
    openDrawer(category + ' · ' + hubLabel(warehouseId),
        '<span class="skel" style="height:110px;margin-bottom:10px"></span><span class="skel" style="height:110px"></span>');
    await renderDrill();
}

async function renderDrill(flashProductId) {
    if (!state.drill) return;
    const { warehouseId, category } = state.drill;

    try {
        const stocks = await fetchJson('/inventory/stocks?warehouseId=' + warehouseId +
                                       '&category=' + encodeURIComponent(category));
        const stepInput = $('stepInput');
        const step = stepInput ? stepInput.value : 1;

        let html = '<div class="step-row"><span>Adjust by</span>' +
                   '<input type="number" id="stepInput" min="1" value="' + esc(step) + '">' +
                   '<span>units per click</span></div>';

        if (stocks.length === 0) {
            html += '<p class="muted">No stock records in this cell.</p>';
        }

        stocks.forEach((s, i) => {
            const p = s.product;
            const status = stockStatus(s.quantityAvailable, p.reorderThreshold);
            const animateIn = flashProductId === undefined;
            html += '<div class="item' + (p.id === flashProductId ? ' flash' : '') + '"' +
                (animateIn ? ' style="--i:' + i + '"' : ' style="animation:none"') + '>' +
                '<div class="item-top"><div>' +
                '<div class="item-name">' + esc(p.name) + '</div>' +
                '<div class="item-sku">' + esc(p.sku) + '</div></div>' +
                '<span class="chip ' + (status === 'HEALTHY' ? 'MATCHED' : status === 'WARNING' ? 'SHORT' : 'UNMATCHED') + '">' +
                STATUS_TEXT[status] + '</span></div>' +
                '<div class="item-meta"><span>' + rupees(p.unitPrice) + ' each · reorder at ' + p.reorderThreshold + '</span>' +
                '<span class="item-qty qty-' + status + '">' + s.quantityAvailable + '</span></div>' +
                '<div class="item-buttons">' +
                '<button class="mini add" data-action="adjust" data-product="' + p.id + '" data-sign="1">+ Add stock</button>' +
                '<button class="mini deduct" data-action="adjust" data-product="' + p.id + '" data-sign="-1">− Deduct</button>' +
                '</div></div>';
        });

        $('drawerBody').innerHTML = html;
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function adjustStock(productId, sign) {
    if (!state.drill) return;
    const step = parseInt($('stepInput').value, 10);
    if (!step || step < 1) {
        toast('Enter a step of 1 or more', 'warn');
        return;
    }

    try {
        await postJson('/inventory/adjust', {
            warehouseId: state.drill.warehouseId,
            productId,
            deltaQuantity: sign * step,
            reason: 'Quick adjustment'
        });
        await Promise.all([renderDrill(productId), refresh()]);
    } catch (err) {
        toast(err.message, 'error');
    }
}

function hubOptions() {
    return state.hubs.map((h) =>
        '<option value="' + h.id + '">' + esc(hubLabel(h.id)) + ' · ' + esc(h.code) + '</option>').join('');
}

function openTransfer() {
    state.drill = null;
    openDrawer('Stock transfer',
        '<form id="transferForm">' +
        '<label class="field"><span>From hub</span><select id="trSource">' + hubOptions() + '</select></label>' +
        '<label class="field"><span>To hub</span><select id="trDest">' + hubOptions() + '</select></label>' +
        '<label class="field"><span>Product (in stock at the source)</span><select id="trProduct"></select></label>' +
        '<label class="field"><span>Quantity</span><input type="number" id="trQty" min="1" value="1"></label>' +
        '<button type="submit" class="btn primary full">Transfer stock</button>' +
        '</form>');

    if (state.hubs.length > 1) $('trDest').selectedIndex = 1;
    loadTransferProducts();
}

async function loadTransferProducts() {
    const hubId = Number($('trSource').value);
    const select = $('trProduct');
    select.innerHTML = '<option>Loading…</option>';
    try {
        const catalogue = await loadCatalogue(hubId);
        const items = [...catalogue.values()].filter((p) => p.available > 0);
        select.innerHTML = items.length
            ? items.map((p) => '<option value="' + p.id + '">' + esc(p.sku) + ' — ' + esc(p.name) +
                               ' (' + p.available + ' available)</option>').join('')
            : '<option value="">No stock at this hub</option>';
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function submitTransfer(event) {
    event.preventDefault();
    const payload = {
        sourceWarehouseId: parseInt($('trSource').value, 10),
        destinationWarehouseId: parseInt($('trDest').value, 10),
        productId: parseInt($('trProduct').value, 10),
        quantity: parseInt($('trQty').value, 10)
    };
    if (!payload.productId) {
        toast('Choose a product to transfer', 'warn');
        return;
    }
    try {
        await postJson('/inventory/transfer', payload);
        toast('Transfer completed', 'success');
        dispatchVan();
        say('Moving ' + payload.quantity + ' units to ' + hubLabel(payload.destinationWarehouseId) + '. Van\u2019s on the road!', 'happy', 7000);
        closeDrawer();
        await refresh();
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function openExport() {
    state.drill = null;
    openDrawer('Stock ledger', '<span class="skel" style="height:200px"></span>');
    try {
        const ledger = await fetchJson('/inventory/ledger');
        let html = '<p class="muted">Every sale, transfer and adjustment is written to the audit ledger.</p>' +
                   '<button class="btn primary full" id="downloadCsv" style="margin-top:12px">Download CSV (' +
                   ledger.length + ' rows)</button>';
        if (ledger.length > 0) {
            html += '<table class="ledger"><thead><tr><th>Time</th><th>SKU</th><th>Type</th><th>Qty</th></tr></thead><tbody>';
            ledger.slice(0, 12).forEach((e, i) => {
                html += '<tr style="animation-delay:' + (i * 35) + 'ms"><td>' + esc(String(e.createdAt).replace('T', ' ').slice(0, 16)) + '</td>' +
                        '<td class="mono">' + esc(e.product.sku) + '</td>' +
                        '<td>' + esc(e.movementType) + '</td>' +
                        '<td class="mono">' + e.quantity + '</td></tr>';
            });
            html += '</tbody></table>';
        } else {
            html += '<p class="muted" style="margin-top:14px">No movements yet.</p>';
        }
        $('drawerBody').innerHTML = html;
    } catch (err) {
        toast(err.message, 'error');
    }
}

// ---------- Events ----------

$('heatmap').addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (cell) openDrill(Number(cell.dataset.hub), cell.dataset.cat);
});

$('examples').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-example]');
    if (!chip) return;
    $('orderText').value = chip.dataset.example;
    $('orderText').focus();
});

$('readOrder').addEventListener('click', readOrder);
$('manualOrder').addEventListener('click', startManual);

$('orderText').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        readOrder();
    }
});

$('deskHub').addEventListener('change', async () => {
    if (!state.draft) return;
    state.draft.hubId = Number($('deskHub').value);
    try {
        await loadCatalogue(state.draft.hubId);
    } catch (err) {
        toast(err.message, 'error');
    }
    updateDraft();
});

$('draft').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;

    if (act === 'retry') return readOrder();
    if (act === 'manual') return startManual();
    if (act === 'new') return resetDesk();
    if (!state.draft) return;
    if (act === 'discard') return resetDesk();
    if (act === 'confirm') return confirmOrder();
    if (act === 'add') {
        state.draft.lines.push({ key: newKey(), text: null, productId: null, quantity: 1 });
        updateDraft();
        const lines = $('draftLines').children;
        lines[lines.length - 1].classList.add('enter');
        return;
    }

    const li = btn.closest('[data-key]');
    const line = li && state.draft.lines.find((l) => l.key === li.dataset.key);
    if (!line) return;

    if (act === 'remove') return removeLine(li, line);
    if (act === 'inc') line.quantity = Math.min(MAX_QTY, (line.quantity || 0) + 1);
    if (act === 'dec') line.quantity = Math.max(1, (line.quantity || 1) - 1);
    updateDraft();
});

$('draft').addEventListener('change', (e) => {
    if (!state.draft) return;
    const li = e.target.closest('[data-key]');
    const line = li && state.draft.lines.find((l) => l.key === li.dataset.key);
    if (!line) return;

    if (e.target.dataset.field === 'product') {
        line.productId = Number(e.target.value) || null;
        line.picking = !line.productId;
    } else if (e.target.dataset.field === 'qty') {
        line.quantity = parseInt(e.target.value, 10) || 0;
    }
    updateDraft();
});

$('drawerBody').addEventListener('click', (e) => {
    const adjust = e.target.closest('[data-action="adjust"]');
    if (adjust) {
        adjustStock(Number(adjust.dataset.product), Number(adjust.dataset.sign));
        return;
    }
    if (e.target.id === 'downloadCsv') {
        window.location.href = API + '/inventory/export/csv';
    }
});

$('drawerBody').addEventListener('change', (e) => {
    if (e.target.id === 'trSource') loadTransferProducts();
});

$('drawerBody').addEventListener('submit', (e) => {
    if (e.target.id === 'transferForm') submitTransfer(e);
});

$('themeToggle').addEventListener('click', toggleTheme);
$('copyReorder').addEventListener('click', copyPurchaseList);
$('reorderFilter').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-hub]');
    if (!chip) return;
    state.reorderHub = chip.dataset.hub;
    state.reorderShowAll = false;
    renderReorder(true);
});
$('reorderMore').addEventListener('click', () => {
    state.reorderShowAll = !state.reorderShowAll;
    renderReorder(false);
});
$('scene').addEventListener('click', () => { relax(); pettiTick(); });
$('openTransfer').addEventListener('click', openTransfer);
$('openExport').addEventListener('click', openExport);
$('drawerClose').addEventListener('click', closeDrawer);
$('overlay').addEventListener('click', closeDrawer);
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
});
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
});

// ---------- Start ----------

try { $('shopName').value = localStorage.getItem('kirana.shop') || ''; } catch (e) { /* storage is optional */ }
setInterval(() => { renderLive(); }, 1000);
setInterval(pettiTick, 3000);
say('Vanakkam! I\u2019m Petti, your stock keeper. I\u2019ll shout when stock runs low or an order ships.', 'happy', 7000);
pollLoop();
