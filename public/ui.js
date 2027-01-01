"use strict";
const app = document.getElementById('app');
const API_BASE = location.hostname.endsWith('github.io') ? 'https://bazaar-el-nil.vercel.app' : '';
const imgSrc = (u) => u ? API_BASE + '/api/img?u=' + encodeURIComponent(u) : '';
const CART_KEY = 'bazaar_cart_v1';
const LAST_KEY = 'bazaar_last_order_v1';
const state = {
    tab: 'shop',
    catalog: null,
    category: 'all',
    q: '',
    cart: JSON.parse(localStorage.getItem(CART_KEY) || '{}'),
    zone: '',
    code: '',
    quote: null,
    quoteError: '',
    order: null,
    tracking: null,
    trackNumber: '',
    trackPhone: '',
    trackingError: '',
    busy: false
};
const egp = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ج.م';
const eur = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const saveCart = () => localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
const cartItems = () => Object.entries(state.cart).map(([code, qty]) => ({ code, qty }));
const cartCount = () => cartItems().reduce((n, i) => n + i.qty, 0);
async function api(path, options) {
    const res = await fetch(API_BASE + '/api/' + path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, options || {}));
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
        throw new Error(data.error || 'خطأ في الاتصال');
    return data;
}
function toast(msg) {
    let el = document.querySelector('.toast');
    if (!el) {
        el = document.createElement('div');
        el.className = 'toast';
        document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2000);
}
function product(code) {
    return state.catalog.products.find(p => p.code === code);
}
function setTab(tab) {
    state.tab = tab;
    document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    render();
    if (tab === 'cart')
        refreshQuote();
    window.scrollTo({ top: 0 });
}
function productCard(p, index) {
    const qty = state.cart[p.code] || 0;
    // The first row sits above the fold, so it loads straight away; the rest waits until it
    // is scrolled to. A picture that fails to load leaves a neutral tile instead of a white
    // rectangle where the product should be.
    const eager = index < 6 ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
    return `<article class="prod">
    <img src="${imgSrc(p.image_url)}" alt="${p.name}" width="300" height="130" decoding="async" ${eager} onerror="this.classList.add('noimg')">
    <div class="ph" aria-hidden="true"><span>${(p.brand || p.category || p.name || '').slice(0, 1)}</span></div>
    <div class="pbody">
      <div class="pbrand">${p.brand || p.category}</div>
      <h3>${p.name}</h3>
      <div class="pqty"><span dir="ltr">${p.quantity || ''}${p.nutriscore ? ' · Nutri-Score ' + p.nutriscore.toUpperCase() : ''}</span></div>
      <div class="prow">
        <b>${egp(p.price)}</b>
        ${qty ? `<span class="qtag">في السلة: ${qty}</span>` : (p.stock > 0 ? `<span class="qtag ok">متاح ${p.stock}</span>` : `<span class="qtag out">خلص</span>`)}
      </div>
      <div class="prow">
        <button class="add" data-add="${p.code}" ${p.stock > 0 ? '' : 'disabled'}>${qty ? '+ زوّد' : 'أضف للسلة'}</button>
        <button class="mini" data-info="${p.code}">التفاصيل</button>
      </div>
    </div>
  </article>`;
}
function renderShop() {
    const c = state.catalog;
    const q = state.q.trim().toLowerCase();
    const list = c.products.filter(p => (state.category === 'all' || p.category === state.category) &&
        (!q || (p.name + ' ' + (p.brand || '') + ' ' + p.category).toLowerCase().includes(q)));
    return `<div class="section-title"><h2>البضاعة</h2><span>${c.products.length} منتج</span></div>
  <div class="searchrow"><input id="q" placeholder="دوّر على منتج أو ماركة" value="${state.q}"></div>
  <div class="chips"><button class="chip ${state.category === 'all' ? 'active' : ''}" data-cat="all">الكل</button>${c.categories.map(k => `<button class="chip ${state.category === k ? 'active' : ''}" data-cat="${k}">${k}</button>`).join('')}</div>
  <div class="grid">${list.map(productCard).join('') || '<div class="empty">مفيش منتج بالاسم ده.</div>'}</div>`;
}
function renderCart() {
    const items = cartItems();
    if (!items.length)
        return `<div class="section-title"><h2>السلة</h2></div><div class="empty">السلة فاضية. اختار من البضاعة الأول.</div>`;
    const q = state.quote;
    return `<div class="section-title"><h2>السلة</h2><span>${cartCount()} قطعة</span></div>
  ${items.map(i => {
        const p = product(i.code);
        if (!p)
            return '';
        return `<div class="card cartline">
      <img src="${imgSrc(p.image_url)}" alt="" decoding="async" onerror="this.classList.add('noimg')">
      <div class="cl-body"><b>${p.name}</b><small>${p.brand || ''} ${p.quantity || ''}</small><div class="cl-price">${egp(p.price)} × ${i.qty} = <b>${egp(p.price * i.qty)}</b></div></div>
      <div class="stepper"><button data-inc="${i.code}">+</button><span>${i.qty}</span><button data-dec="${i.code}">−</button></div>
    </div>`;
    }).join('')}
  <div class="card">
    <label>منطقة التوصيل</label>
    <select id="zone">${state.catalog.zones.map(z => `<option value="${z.id}" ${state.zone === z.id ? 'selected' : ''}>${z.name} — ${z.fee ? egp(z.fee) : 'مجاناً'}${z.free_over ? ' (مجاناً فوق ' + egp(z.free_over) + ')' : ''}</option>`).join('')}</select>
    <label style="margin-top:10px">كود خصم</label>
    <div class="coderow"><input id="code" value="${state.code}" placeholder="BAZAAR10"><button class="mini" id="apply">طبّق</button></div>
    ${state.quoteError ? `<div class="err">${state.quoteError}</div>` : ''}
    ${q ? `<div class="totals">
      <p class="orow"><span class="olabel">الإجمالي قبل الخصم</span><span class="oamt">${egp(q.totals.subtotal)}</span></p>
      ${q.totals.discount ? `<p class="orow disc"><span class="olabel">خصم ${q.totals.discount_code}</span><span class="oamt">− ${egp(q.totals.discount)}</span></p>` : ''}
      <p class="orow"><span class="olabel">التوصيل (${q.zone ? q.zone.name : 'استلام'})</span><span class="oamt">${q.totals.delivery ? egp(q.totals.delivery) : 'مجاناً'}</span></p>
      <p class="orow grand"><span class="olabel">الإجمالي</span><span class="oamt">${egp(q.totals.total)}</span></p>
      <small>منها ضريبة قيمة مضافة ${egp(q.totals.vat_included)} (14% داخل السعر)</small>
    </div>` : ''}
  </div>
  <div class="card">
    <div class="section-title"><h2>بيانات التوصيل</h2><span></span></div>
    <label>الاسم</label><input id="name" autocomplete="name">
    <label style="margin-top:8px">الموبايل</label><input id="phone" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx">
    <label style="margin-top:8px">العنوان</label><textarea id="address" rows="2" placeholder="الشارع، رقم العمارة، الدور"></textarea>
    <button class="primary" id="checkout" ${state.busy ? 'disabled' : ''}>${state.busy ? 'جاري التأكيد…' : 'أكّد الطلب — ' + (q ? egp(q.totals.total) : '')}</button>
  </div>`;
}
function renderOrder() {
    const o = state.order;
    if (o) {
        return `<div class="section-title"><h2>تم الطلب</h2></div>
    <div class="card okcard">
      <div class="oknum">${o.number}</div>
      <p>وصلنا طلبك يا ${o.name}. هنكلمك على ${o.phone} لتأكيد التوصيل.</p>
      <div class="totals">
        ${o.items.map(i => `<p class="orow"><span class="olabel">${i.name} × ${i.qty}</span><span class="oamt">${egp(i.price * i.qty)}</span></p>`).join('')}
        ${o.discount ? `<p class="orow disc"><span class="olabel">خصم ${o.discount_code}</span><span class="oamt">− ${egp(o.discount)}</span></p>` : ''}
        <p class="orow"><span class="olabel">التوصيل</span><span class="oamt">${o.delivery ? egp(o.delivery) : 'مجاناً'}</span></p>
        <p class="orow grand"><span class="olabel">الإجمالي</span><span class="oamt">${egp(o.total)}</span></p>
      </div>
      <p class="muted">${o.zone} · ${o.address}</p>
      <button class="mini" id="again">اطلب حاجة تانية</button>
    </div>`;
    }
    const t = state.tracking;
    return `<div class="section-title"><h2>طلبك</h2></div>
  <div class="card">
    <label>رقم الطلب</label><input id="tnum" placeholder="BZ-261204-0001" value="${state.trackNumber || localStorage.getItem(LAST_KEY) || ''}">
    <label style="margin-top:8px">الموبايل</label><input id="tphone" inputmode="tel" value="${state.trackPhone}">
    <button class="primary" id="track">اعرف حالة الطلب</button>
    ${state.trackingError ? `<div class="err">${state.trackingError}</div>` : ''}
  </div>
  ${t ? `<div class="card">
    <div class="section-title"><h2>${t.number}</h2><span class="status ${t.status}">${t.status === 'new' ? 'تم الاستلام' : t.status}</span></div>
    <div class="totals">
      ${t.items.map(i => `<p class="orow"><span class="olabel">${i.name} × ${i.qty}</span><span class="oamt">${egp(i.price * i.qty)}</span></p>`).join('')}
      <p class="orow"><span class="olabel">التوصيل</span><span class="oamt">${t.delivery ? egp(t.delivery) : 'مجاناً'}</span></p>
      <p class="orow grand"><span class="olabel">الإجمالي</span><span class="oamt">${egp(t.total)}</span></p>
    </div>
    <p class="muted">${t.zone} · ${t.address}</p>
  </div>` : ''}`;
}
function render() {
    const views = { shop: renderShop, cart: renderCart, order: renderOrder };
    app.innerHTML = (views[state.tab] || renderShop)();
    bind();
}
const byId = (id) => document.getElementById(id);
function bind() {
    document.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { state.category = b.dataset.cat; render(); });
    const q = document.getElementById('q');
    if (q)
        q.oninput = () => { state.q = q.value; const pos = q.selectionStart; render(); const n = document.getElementById('q'); if (n) {
            n.focus();
            n.setSelectionRange(pos, pos);
        } };
    document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
        const code = b.dataset.add;
        const p = product(code);
        const have = state.cart[code] || 0;
        if (have + 1 > p.stock) {
            toast('المتاح ' + p.stock + ' بس');
            return;
        }
        state.cart[code] = have + 1;
        saveCart();
        toast('اتضاف للسلة');
        render();
    });
    document.querySelectorAll('[data-info]').forEach(b => b.onclick = () => showInfo(b.dataset.info));
    document.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => {
        const code = b.dataset.inc;
        const p = product(code);
        if ((state.cart[code] || 0) + 1 > p.stock) {
            toast('المتاح ' + p.stock + ' بس');
            return;
        }
        state.cart[code]++;
        saveCart();
        refreshQuote();
    });
    document.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => {
        const code = b.dataset.dec;
        state.cart[code]--;
        if (state.cart[code] <= 0)
            delete state.cart[code];
        saveCart();
        refreshQuote();
    });
    const zone = document.getElementById('zone');
    if (zone)
        zone.onchange = () => { state.zone = zone.value; refreshQuote(); };
    const apply = document.getElementById('apply');
    if (apply)
        apply.onclick = () => { state.code = byId('code').value.trim(); refreshQuote(); };
    const checkout = document.getElementById('checkout');
    if (checkout)
        checkout.onclick = placeOrder;
    const again = document.getElementById('again');
    if (again)
        again.onclick = () => { state.order = null; state.cart = {}; saveCart(); setTab('shop'); };
    const track = document.getElementById('track');
    if (track)
        track.onclick = doTrack;
}
function showInfo(code) {
    const p = product(code);
    const dlg = document.createElement('div');
    dlg.className = 'sheet';
    dlg.innerHTML = `<div class="sheet-inner">
    <img src="${imgSrc(p.image_url)}" alt="" decoding="async" onerror="this.classList.add('noimg')">
    <h3>${p.name}</h3>
    <p class="muted">${p.brand || ''} ${p.quantity ? '· ' + p.quantity : ''} ${p.nutriscore ? '· Nutri-Score ' + p.nutriscore.toUpperCase() : ''}</p>
    <div class="cmprow"><span>سعرنا</span><b>${egp(p.price)}</b></div>
    <div class="cmprow"><span>آخر سعر مرصود</span><b>${eur(p.price_eur)} · ${p.price_date}</b></div>
    <div class="cmprow"><span>مكان الرصد</span><b>${p.shop || ''} ${p.city ? '· ' + p.city : ''}</b></div>
    <div class="cmprow"><span>عدد الرصدات</span><b>${p.observations}</b></div>
    <div class="cmprow"><span>المتاح</span><b>${p.stock}</b></div>
    <div class="prow" style="margin-top:10px"><button class="add" data-close="1">تمام</button></div>
  </div>`;
    document.body.appendChild(dlg);
    dlg.onclick = e => { const target = e.target; if (target === dlg || target.dataset.close)
        dlg.remove(); };
}
async function refreshQuote() {
    if (!cartItems().length) {
        state.quote = null;
        state.quoteError = '';
        render();
        return;
    }
    try {
        const q = await api('quote', { method: 'POST', body: JSON.stringify({ items: cartItems(), zone: state.zone || undefined, code: state.code || undefined }) });
        state.quote = q;
        state.quoteError = '';
        state.zone = q.zone ? q.zone.id : state.zone;
    }
    catch (e) {
        state.quote = null;
        state.quoteError = e.message;
    }
    if (state.tab === 'cart')
        render();
}
async function placeOrder() {
    const name = byId('name').value.trim();
    const phone = byId('phone').value.trim();
    const address = byId('address').value.trim();
    if (name.length < 2)
        return toast('اكتب الاسم');
    if (phone.replace(/\D/g, '').length < 10)
        return toast('رقم الموبايل مش صحيح');
    if (address.length < 8)
        return toast('اكتب العنوان بالتفصيل');
    if (!state.zone)
        return toast('اختار منطقة التوصيل');
    state.busy = true;
    render();
    try {
        const r = await api('orders', { method: 'POST', body: JSON.stringify({ name, phone, address, zone: state.zone, code: state.code || undefined, items: cartItems() }) });
        state.order = r.order;
        state.cart = {};
        saveCart();
        localStorage.setItem(LAST_KEY, r.order.number);
        state.busy = false;
        render();
    }
    catch (e) {
        state.busy = false;
        toast(e.message);
        render();
    }
}
async function doTrack() {
    const number = byId('tnum').value.trim();
    const phone = byId('tphone').value.trim();
    state.trackNumber = number;
    state.trackPhone = phone;
    try {
        const r = await api('orders?number=' + encodeURIComponent(number) + '&phone=' + encodeURIComponent(phone));
        state.tracking = r.order;
        state.trackingError = '';
    }
    catch (e) {
        state.tracking = null;
        state.trackingError = e.message;
    }
    render();
}
async function boot() {
    try {
        state.catalog = await api('catalog');
        state.zone = state.catalog.zones[0].id;
    }
    catch (e) {
        app.innerHTML = '<div class="empty">تعذر تحميل المتجر: ' + e.message + '</div>';
        return;
    }
    document.querySelectorAll('#tabbar button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
    render();
    const params = new URLSearchParams(location.search);
    const t = params.get('tab');
    if (t && ['shop', 'cart', 'order'].includes(t))
        setTab(t);
    const num = params.get('number');
    if (num) {
        setTab('order');
        byId('tnum').value = num;
        if (params.get('phone')) {
            byId('tphone').value = params.get('phone');
            doTrack();
        }
    }
}
boot();
