const API = '/api/v1';

const state = {
    heatmap: [],
    categories: [],
    warehouses: [],
    lastAlertKeys: null,
    lastAlertSig: null,
    drill: null
};

const $ = (id) => document.getElementById(id);

// ---------- Helpers ----------

function esc(value) {
    return String(value).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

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

function stockStatus(qty, threshold) {
    if (qty * 2 <= threshold) return 'CRITICAL';
    if (qty <= threshold) return 'WARNING';
    return 'HEALTHY';
}

function toast(message, type = 'info', duration = 4500) {
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = message;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), duration);
}

// ---------- Heatmap ----------

async function loadHeatmap() {
    state.heatmap = await fetchJson('/inventory/heatmap');
    state.categories = [...new Set(state.heatmap.map((c) => c.category))];

    const seen = new Map();
    state.heatmap.forEach((c) => seen.set(c.warehouseId, c.warehouseCode));
    state.warehouses = [...seen]
        .map(([id, code]) => ({ id, code }))
        .sort((a, b) => a.id - b.id);

    renderHeatmap();
    renderStats();
}

function renderStats() {
    const total = state.heatmap.reduce((sum, c) => sum + c.totalUnits, 0);
    $('statTotal').textContent = total.toLocaleString('en-IN');
    $('statWarehouses').textContent = state.warehouses.length;
}

function renderHeatmap() {
    const grid = $('heatmap');
    grid.style.gridTemplateColumns = '150px repeat(' + state.warehouses.length + ', minmax(120px, 1fr))';

    let html = '<div></div>';
    state.warehouses.forEach((w) => {
        html += '<div class="hm-head">' + esc(w.code) + '</div>';
    });

    state.categories.forEach((category) => {
        html += '<div class="hm-category">' + esc(category) + '</div>';
        state.warehouses.forEach((w) => {
            const cell = state.heatmap.find(
                (c) => c.category === category && c.warehouseId === w.id
            );
            const status = cell ? cell.status : 'HEALTHY';
            const units = cell ? cell.totalUnits : 0;
            html += '<button class="cell ' + status + '" data-wh="' + w.id +
                    '" data-cat="' + esc(category) + '">' +
                    '<span class="cell-units">' + units + '</span>' +
                    '<span class="cell-label">units</span>' +
                    '<span class="status ' + status + '">' + status + '</span>' +
                    '</button>';
        });
    });

    grid.innerHTML = html;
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

// ---------- Drill-down ----------

async function openDrill(warehouseId, category) {
    state.drill = { warehouseId, category };
    const wh = state.warehouses.find((w) => w.id === warehouseId);
    openDrawer(category + ' - ' + wh.code, '<p class="muted">Loading...</p>');
    await renderDrill();
}

async function renderDrill() {
    if (!state.drill) return;
    const { warehouseId, category } = state.drill;

    try {
        const stocks = await fetchJson(
            '/inventory/stocks?warehouseId=' + warehouseId +
            '&category=' + encodeURIComponent(category)
        );

        const stepInput = $('stepInput');
        const step = stepInput ? stepInput.value : 1;

        let html = '<div class="step-row"><span>Adjust by</span>' +
                   '<input type="number" id="stepInput" min="1" value="' + esc(step) + '">' +
                   '<span>units per click</span></div>';

        if (stocks.length === 0) {
            html += '<p class="muted">No stock records in this cell.</p>';
        }

        stocks.forEach((s) => {
            const p = s.product;
            const status = stockStatus(s.quantityAvailable, p.reorderThreshold);
            html += '<div class="item">' +
                '<div class="item-top"><div>' +
                '<div class="item-name">' + esc(p.name) + '</div>' +
                '<div class="item-sku">' + esc(p.sku) + '</div></div>' +
                '<span class="status ' + status + '">' + status + '</span></div>' +
                '<div class="item-meta">' +
                '<span>Price: &#8377;' + Number(p.unitPrice).toLocaleString('en-IN') + '</span>' +
                '<span>Reorder at: ' + p.reorderThreshold + '</span></div>' +
                '<div class="item-meta"><span>Available</span>' +
                '<span class="item-qty qty-' + status + '">' + s.quantityAvailable + '</span></div>' +
                '<div class="item-buttons">' +
                '<button class="mini add" data-action="adjust" data-product="' + p.id + '" data-sign="1">+ Quick Add</button>' +
                '<button class="mini deduct" data-action="adjust" data-product="' + p.id + '" data-sign="-1">- Deduct</button>' +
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
            productId: productId,
            deltaQuantity: sign * step,
            reason: 'Quick adjustment'
        });
        await Promise.all([renderDrill(), loadHeatmap(), pollAlerts()]);
    } catch (err) {
        toast(err.message, 'error');
    }
}

// ---------- Transfer ----------

function warehouseOptions() {
    return state.warehouses
        .map((w) => '<option value="' + w.id + '">' + esc(w.code) + '</option>')
        .join('');
}

function openTransfer() {
    state.drill = null;
    const html =
        '<form id="transferForm">' +
        '<label for="trSource">Source warehouse</label>' +
        '<select id="trSource">' + warehouseOptions() + '</select>' +
        '<label for="trDest">Destination warehouse</label>' +
        '<select id="trDest">' + warehouseOptions() + '</select>' +
        '<label for="trProduct">Product (available at source)</label>' +
        '<select id="trProduct"></select>' +
        '<label for="trQty">Quantity</label>' +
        '<input type="number" id="trQty" min="1" value="1">' +
        '<button type="submit" class="btn full">Transfer Stock</button>' +
        '</form>';

    openDrawer('Stock Transfer', html);

    if (state.warehouses.length > 1) {
        $('trDest').selectedIndex = 1;
    }
    loadTransferProducts();
}

async function loadTransferProducts() {
    const warehouseId = $('trSource').value;
    const select = $('trProduct');
    select.innerHTML = '<option>Loading...</option>';

    try {
        const lists = await Promise.all(
            state.categories.map((cat) =>
                fetchJson('/inventory/stocks?warehouseId=' + warehouseId +
                          '&category=' + encodeURIComponent(cat)))
        );
        const stocks = lists.flat().filter((s) => s.quantityAvailable > 0);

        select.innerHTML = stocks.length
            ? stocks.map((s) =>
                '<option value="' + s.product.id + '">' + esc(s.product.sku) + ' - ' +
                esc(s.product.name) + ' (' + s.quantityAvailable + ' available)</option>').join('')
            : '<option value="">No stock at this warehouse</option>';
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
        closeDrawer();
        await Promise.all([loadHeatmap(), pollAlerts()]);
    } catch (err) {
        toast(err.message, 'error');
    }
}

// ---------- Export ----------

async function openExport() {
    state.drill = null;
    openDrawer('Export Stock Movements', '<p class="muted">Loading...</p>');

    try {
        const ledger = await fetchJson('/inventory/ledger');

        let html = '<p class="muted">Every transfer and adjustment is recorded in the audit ledger. ' +
                   'Download the full history as a CSV file.</p>' +
                   '<button class="btn full" id="downloadCsv">Download CSV (' + ledger.length + ' rows)</button>';

        if (ledger.length > 0) {
            html += '<table class="ledger"><thead><tr><th>Time</th><th>SKU</th><th>Type</th><th>Qty</th></tr></thead><tbody>';
            ledger.slice(0, 8).forEach((e) => {
                html += '<tr><td>' + esc(e.createdAt.replace('T', ' ').slice(0, 16)) + '</td>' +
                        '<td>' + esc(e.product.sku) + '</td>' +
                        '<td>' + esc(e.movementType) + '</td>' +
                        '<td>' + e.quantity + '</td></tr>';
            });
            html += '</tbody></table>';
        } else {
            html += '<p class="muted" style="margin-top:14px">No movements yet. Make an adjustment or transfer first.</p>';
        }

        $('drawerBody').innerHTML = html;
    } catch (err) {
        toast(err.message, 'error');
    }
}

// ---------- Alert polling ----------

async function pollAlerts() {
    try {
        const alerts = await fetchJson('/alerts/low-stock');
        const keys = new Set(alerts.map((a) => a.warehouseId + '-' + a.productId));

        const badge = $('alertBadge');
        badge.textContent = alerts.length;
        badge.classList.toggle('active', alerts.length > 0);

        if (state.lastAlertKeys === null) {
            if (alerts.length > 0) {
                toast(alerts.length + ' items are at or below their reorder level', 'warn');
            }
        } else {
            alerts.forEach((a) => {
                if (!state.lastAlertKeys.has(a.warehouseId + '-' + a.productId)) {
                    toast('Low stock: ' + a.productName + ' at ' + a.warehouseCode +
                          ' (' + a.quantityAvailable + ' left)', 'warn');
                }
            });
        }
        state.lastAlertKeys = keys;

        const signature = [...keys].sort().join(',');
        if (state.lastAlertSig !== null && signature !== state.lastAlertSig) {
            loadHeatmap();
        }
        state.lastAlertSig = signature;
    } catch (err) {
        // ignore polling errors so the page keeps working if the server restarts
    }
}

// ---------- Events ----------

$('heatmap').addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (cell) {
        openDrill(parseInt(cell.dataset.wh, 10), cell.dataset.cat);
    }
});

$('drawerBody').addEventListener('click', (e) => {
    const adjust = e.target.closest('[data-action="adjust"]');
    if (adjust) {
        adjustStock(parseInt(adjust.dataset.product, 10), parseInt(adjust.dataset.sign, 10));
        return;
    }
    if (e.target.id === 'downloadCsv') {
        window.location.href = API + '/inventory/export/csv';
    }
});

$('drawerBody').addEventListener('change', (e) => {
    if (e.target.id === 'trSource') {
        loadTransferProducts();
    }
});

$('drawerBody').addEventListener('submit', (e) => {
    if (e.target.id === 'transferForm') {
        submitTransfer(e);
    }
});

$('openTransfer').addEventListener('click', openTransfer);
$('openExport').addEventListener('click', openExport);
$('drawerClose').addEventListener('click', closeDrawer);
$('overlay').addEventListener('click', closeDrawer);
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
});

// ---------- Start ----------

loadHeatmap().catch((err) => toast(err.message, 'error'));
pollAlerts();
setInterval(pollAlerts, 5000);