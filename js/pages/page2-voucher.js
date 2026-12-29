/**
 * وحدة نموذج "إذن إضافة" (نموذج 2 مخازن حكومية) المدمج في page2.html
 * مرتبط مباشرة بـ StorageService لتحديث الأرصدة وسجل الوارد تلقائياً
 */
(function () {
  'use strict';

  const { toast, openModal } = window.UIService;

  let tbody = null;
  let voucherDept = 'المستلزمات';
  let loadedInvoiceId = null;
  let invoiceImageData = '';
  let invoiceImgRotation = 0;
  let invoiceImgScale = 1;
  let invoiceImgPanX = 0;
  let invoiceImgPanY = 0;

  function toWesternDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
      .replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
  }

  function escText(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fieldText(id) {
    const el = document.getElementById(id);
    return el ? el.textContent.trim() : '';
  }

  function loadIssueItems() {
    if (window.StorageService) {
      const items = window.StorageService.getItemsByStoreDept(voucherDept);
      if (items && items.length) return items;
      if (voucherDept === 'all') return window.StorageService.getAll('items') || [];
      return [];
    }
    try {
      const raw = localStorage.getItem('med_inv_items');
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function renderVoucherDeptTabs() {
    const container = document.getElementById('voucherDeptTabs');
    if (!container || !window.StorageService || !window.APP_CONFIG) return;
    const allItems = window.StorageService.getAll('items');
    const depts = window.APP_CONFIG.storeDepts || [];
    const { icon } = window.UI_ICONS;
    const { formatNumber } = window.UIService;

    const counts = { all: allItems.length };
    depts.forEach((d) => { counts[d.id] = 0; });
    allItems.forEach((it) => {
      const d = window.StorageService.inferStoreDept(it);
      counts[d] = (counts[d] || 0) + 1;
    });

    const tabs = [
      ...depts.map((d) => ({ id: d.id, label: d.label, icon: d.icon, count: counts[d.id] || 0 })),
      { id: 'all', label: 'جميع الدفاتر', icon: 'home', count: counts.all },
    ];

    container.innerHTML = tabs.map((t) => `
      <button type="button" role="tab" aria-selected="${t.id === voucherDept}" class="tab-btn ${t.id === voucherDept ? 'active' : ''}" data-dept="${escText(t.id)}">
        ${icon(t.icon, 'icon-sm')}
        <span>${escText(t.label)}</span>
        <span class="badge badge-neutral" style="padding:1px 7px;font-size:0.72rem;">${formatNumber(t.count)}</span>
      </button>
    `).join('');
  }

  function populateSupplierOptions() {
    const sel = document.getElementById('store-select');
    if (!sel) return;
    const baseSuppliers = [
      'مخزن المنصورة',
      'مخزن الإدارة',
      'مقاصة',
      'إدارة المعامل',
      'فاتورة شركة',
      'مستشفى عام',
      'مخزن مطبوعات الوزارة',
      'المطابع الأميرية',
      'مخزن المبادرات',
    ];
    const cfgSuppliers = (window.APP_CONFIG && window.APP_CONFIG.suppliers) || [];
    const merged = Array.from(new Set([...baseSuppliers, ...cfgSuppliers]));
    const current = sel.value;
    sel.innerHTML = '<option value="">اختر المورد</option>' +
      merged.map((s) => `<option value="${escText(s)}">${escText(s)}</option>`).join('');
    if (current) sel.value = current;
  }

  function populateIssueDateSelects() {
    const daySel = document.getElementById('issue-date-day');
    const monthSel = document.getElementById('issue-date-month');
    const yearSel = document.getElementById('issue-date-year');
    if (!daySel || !monthSel || !yearSel) return;
    if (!daySel.options.length) {
      for (let d = 1; d <= 31; d++) daySel.add(new Option(d, d));
    }
    if (!monthSel.options.length) {
      ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
        .forEach((name, i) => monthSel.add(new Option(name, i + 1)));
    }
    if (!yearSel.options.length) {
      for (let y = 2000; y <= 2100; y++) yearSel.add(new Option(y, y));
    }
    [daySel, monthSel, yearSel].forEach((sel) => sel.addEventListener('change', syncIssueDateFromSelects));
  }

  function parseIssueDateValue(raw) {
    const s = toWesternDigits(String(raw || '')).trim();
    let m = s.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
    if (m) return { y: +m[1], mo: +m[2], d: +m[3] };
    m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
    if (m) return { y: +m[3], mo: +m[2], d: +m[1] };
    const dt = new Date(s);
    return Number.isNaN(dt.getTime()) ? null : { y: dt.getFullYear(), mo: dt.getMonth() + 1, d: dt.getDate() };
  }

  function setIssueDate(raw) {
    const hidden = document.getElementById('issue-date-input2');
    if (!hidden) return;
    const p = parseIssueDateValue(raw);
    if (!p) { hidden.value = raw ? String(raw) : ''; return; }
    const daySel = document.getElementById('issue-date-day');
    const monthSel = document.getElementById('issue-date-month');
    const yearSel = document.getElementById('issue-date-year');
    if (yearSel && !Array.from(yearSel.options).some((o) => o.value === String(p.y))) {
      const opt = new Option(p.y, p.y);
      const before = Array.from(yearSel.options).find((o) => +o.value > p.y);
      yearSel.insertBefore(opt, before || null);
    }
    const maxDay = new Date(p.y, p.mo, 0).getDate();
    const day = Math.min(p.d, maxDay);
    if (daySel) daySel.value = String(day);
    if (monthSel) monthSel.value = String(p.mo);
    if (yearSel) yearSel.value = String(p.y);
    hidden.value = `${p.y}-${String(p.mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function syncIssueDateFromSelects() {
    const daySel = document.getElementById('issue-date-day');
    const monthSel = document.getElementById('issue-date-month');
    const yearSel = document.getElementById('issue-date-year');
    if (!daySel || !monthSel || !yearSel) return;
    const y = +yearSel.value || new Date().getFullYear();
    const mo = +monthSel.value || 1;
    let d = +daySel.value || 1;
    const maxDay = new Date(y, mo, 0).getDate();
    if (d > maxDay) { d = maxDay; daySel.value = String(d); }
    document.getElementById('issue-date-input2').value = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function issueItemOptions() {
    const items = loadIssueItems();
    let html = '<option value="">اختر صنفًا</option>';
    items.forEach((it) => {
      const dept = window.StorageService ? window.StorageService.inferStoreDept(it) : (it.storeDept || '');
      html += `<option value="${escText(it.id)}" data-code="${escText(it.code || '')}" data-dept="${escText(dept)}">${escText(it.name)}</option>`;
    });
    return html;
  }

  function recalcRowTotal(row) {
    const qty = parseFloat(toWesternDigits(row.children[5].textContent)) || 0;
    const price = parseFloat(toWesternDigits(row.children[7].textContent)) || 0;
    row.children[8].textContent = (qty * price).toFixed(2);
  }

  function normalizeComboText(s) {
    return toWesternDigits(s)
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function syncComboInput(select) {
    const combo = select.closest('.issue-combo');
    if (!combo) return;
    const input = combo.querySelector('.issue-item-search');
    const opt = select.options[select.selectedIndex];
    if (input) input.value = select.value && opt ? opt.text : '';
  }

  function closeComboList(select) {
    const combo = select.closest('.issue-combo');
    const list = combo && combo.querySelector('.issue-combo-list');
    if (list) list.style.display = 'none';
  }

  function openComboList(select) {
    const combo = select.closest('.issue-combo');
    if (!combo) return;
    const input = combo.querySelector('.issue-item-search');
    const list = combo.querySelector('.issue-combo-list');
    const query = normalizeComboText(input.value);
    list.innerHTML = '';
    let firstItem = null;
    Array.from(select.options).forEach((opt) => {
      if (!opt.value) return;
      const code = opt.dataset.code || '';
      const dept = opt.dataset.dept || '';
      const searchTarget = `${code} ${opt.text} ${dept}`;
      if (query && !normalizeComboText(searchTarget).includes(query)) return;
      const div = document.createElement('div');
      div.className = 'issue-combo-item';
      const label = (voucherDept === 'all' && dept ? `[${dept}] ` : '') +
        (code ? `صفحة ${code} — ` : '') + opt.text;
      div.textContent = label;
      div.dataset.value = opt.value;
      div.addEventListener('mousedown', (e) => {
        e.preventDefault();
        select.value = opt.value;
        syncComboInput(select);
        closeComboList(select);
        if (select.onchange) select.onchange.call(select);
        input.focus();
      });
      list.appendChild(div);
      if (!firstItem) firstItem = div;
    });
    if (!list.children.length) {
      const empty = document.createElement('div');
      empty.className = 'issue-combo-empty';
      empty.textContent = 'لا توجد أصناف مطابقة';
      list.appendChild(empty);
    } else if (firstItem) {
      firstItem.classList.add('combo-active');
    }
    list.style.display = 'block';
  }

  function createIssueRow() {
    const tr = document.createElement('tr');
    const classes = [
      'col-code', 'col-name', 'col-unit', 'col-qty', 'col-qty',
      'col-qty', 'col-status', 'col-price', 'col-value', 'col-notes',
    ];
    classes.forEach((cls) => {
      const td = document.createElement('td');
      td.className = cls;
      if (cls === 'col-name') {
        const combo = document.createElement('div');
        combo.className = 'issue-combo';
        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.className = 'issue-item-search';
        searchInput.placeholder = 'ابحث عن صنف...';
        searchInput.autocomplete = 'off';
        const select = document.createElement('select');
        select.className = 'issue-item-select';
        select.style.display = 'none';
        select.innerHTML = issueItemOptions();
        const list = document.createElement('div');
        list.className = 'issue-combo-list';
        list.style.display = 'none';
        combo.appendChild(searchInput);
        combo.appendChild(select);
        combo.appendChild(list);
        td.appendChild(combo);
      } else {
        td.contentEditable = 'true';
      }
      tr.appendChild(td);
    });
    tr.children[8].contentEditable = 'false';
    tr.children[0].addEventListener('blur', () => {
      const typedCode = toWesternDigits(tr.children[0].textContent).trim();
      if (!typedCode) return;
      const items = loadIssueItems();
      const match = items.find((it) => String(it.code || '').trim() === typedCode);
      if (match) {
        const select = tr.querySelector('.issue-item-select');
        if (select) {
          select.value = match.id;
          if (select.onchange) select.onchange.call(select);
        }
      }
    });
    tr.children[5].addEventListener('input', () => recalcRowTotal(tr));
    tr.children[7].addEventListener('input', () => recalcRowTotal(tr));
    return tr;
  }

  function populateIssueDropdowns() {
    document.querySelectorAll('#issueTableBody .issue-item-select').forEach((select) => {
      const currentValue = select.value;
      select.innerHTML = issueItemOptions();
      if (currentValue) select.value = currentValue;
      syncComboInput(select);

      const combo = select.closest('.issue-combo');
      const comboInput = combo && combo.querySelector('.issue-item-search');
      if (comboInput) {
        comboInput.onfocus = () => openComboList(select);
        comboInput.oninput = () => {
          const opt = select.options[select.selectedIndex];
          if (!opt || normalizeComboText(comboInput.value) !== normalizeComboText(opt.text)) {
            select.value = '';
          }
          openComboList(select);
        };
        comboInput.onblur = () => setTimeout(() => closeComboList(select), 150);
        comboInput.onkeydown = (e) => {
          const list = combo.querySelector('.issue-combo-list');
          const items = Array.from(list.querySelectorAll('.issue-combo-item'));
          const activeIdx = items.findIndex((el) => el.classList.contains('combo-active'));
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!items.length) return;
            const nextIdx = e.key === 'ArrowDown'
              ? Math.min(items.length - 1, activeIdx + 1)
              : Math.max(0, activeIdx - 1);
            items.forEach((el) => el.classList.remove('combo-active'));
            items[nextIdx].classList.add('combo-active');
            items[nextIdx].scrollIntoView({ block: 'nearest' });
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const target = items[activeIdx] || items[0];
            if (target) target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          } else if (e.key === 'Escape') {
            closeComboList(select);
          }
        };
      }

      select.onchange = function () {
        syncComboInput(this);
        const itemId = this.value;
        const items = loadIssueItems();
        const item = items.find((it) => it.id === itemId);
        const row = this.closest('tr');
        if (!row || !item) return;

        row.children[0].textContent = item.code || '';
        row.children[2].textContent = item.unit || '';
        if (!row.children[7].textContent.trim() && item.unitPrice !== undefined) {
          row.children[7].textContent = item.unitPrice;
          recalcRowTotal(row);
        }
      };
    });
  }

  function fitInvoiceSheet() {
    const sheet = document.getElementById('voucher-sheet');
    if (!sheet || !sheet.offsetWidth) return;
    const wrap = sheet.parentElement;
    sheet.style.transform = '';
    const scale = Math.min(1, wrap.clientWidth / sheet.offsetWidth);
    sheet.style.transform = scale < 1 ? `scale(${scale})` : '';
    wrap.style.height = scale < 1 ? `${Math.round(sheet.offsetHeight * scale)}px` : '';
  }

  function addIssueRow() {
    if (!tbody) return;
    tbody.appendChild(createIssueRow());
    populateIssueDropdowns();
    fitInvoiceSheet();
  }

  function readInvoices() {
    try { return JSON.parse(localStorage.getItem('med_inv_invoices') || '[]'); }
    catch (e) { return []; }
  }

  function writeInvoices(list) {
    localStorage.setItem('med_inv_invoices', JSON.stringify(list));
  }

  function refreshSavedInvoiceSelect() {
    const sel = document.getElementById('saved-invoice-select');
    if (!sel) return;
    let html = '<option value="">— إذن محفوظ (اختر للتحميل) —</option>';
    readInvoices().forEach((inv) => {
      const label = [inv.invoiceNo, inv.supplier || inv.storeName || inv.store, inv.date || inv.requestDate].filter(Boolean).join(' - ');
      html += `<option value="${escText(inv.id)}">${escText(label)}</option>`;
    });
    sel.innerHTML = html;
    if (loadedInvoiceId) sel.value = loadedInvoiceId;
  }

  function getEditedInvoiceImageData() {
    return new Promise((resolve) => {
      if (!invoiceImageData) { resolve(''); return; }
      const rotation = ((invoiceImgRotation % 360) + 360) % 360;
      const isEdited = rotation !== 0 || invoiceImgScale !== 1 || invoiceImgPanX !== 0 || invoiceImgPanY !== 0;
      if (!isEdited) { resolve(invoiceImageData); return; }
      const preview = document.getElementById('invoice-image-preview');
      const displayW = preview && preview.clientWidth ? preview.clientWidth : 0;
      const img = new Image();
      img.onload = () => {
        try {
          const sourceW = img.naturalWidth;
          const sourceH = img.naturalHeight;
          const swap = rotation === 90 || rotation === 270;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(swap ? sourceH : sourceW));
          canvas.height = Math.max(1, Math.round(swap ? sourceW : sourceH));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          const ratio = displayW > 0 ? sourceW / displayW : 1;
          ctx.translate(canvas.width / 2, canvas.height / 2);
          ctx.rotate((rotation * Math.PI) / 180);
          ctx.scale(invoiceImgScale, invoiceImgScale);
          ctx.translate(invoiceImgPanX * ratio, invoiceImgPanY * ratio);
          ctx.drawImage(img, -sourceW / 2, -sourceH / 2);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch (e) {
          resolve(invoiceImageData);
        }
      };
      img.onerror = () => resolve(invoiceImageData);
      img.src = invoiceImageData;
    });
  }

  async function buildInvoiceFromForm() {
    const permisoNo = fieldText('permiso-no-input');
    if (!permisoNo) {
      toast('يرجى إدخال رقم الإذن بجانب "رقم الإذن:"', 'warning');
      return null;
    }
    const supplierSelect = document.getElementById('store-select');
    const supplierOpt = supplierSelect && supplierSelect.selectedIndex >= 0 ? supplierSelect.options[supplierSelect.selectedIndex] : null;
    const items = [];
    tbody.querySelectorAll('tr').forEach((row) => {
      const select = row.querySelector('.issue-item-select');
      if (!select || !select.value) return;
      const quantity = parseFloat(toWesternDigits(row.children[5].textContent.trim())) || 0;
      if (quantity <= 0) return;
      const price = parseFloat(toWesternDigits(row.children[7].textContent.trim())) || 0;
      const storedIt = window.StorageService ? window.StorageService.getById('items', select.value) : null;
      const rawOptText = select.options[select.selectedIndex] ? select.options[select.selectedIndex].text : '';
      items.push({
        itemId: select.value,
        itemName: storedIt ? storedIt.name : rawOptText,
        unit: row.children[2].textContent.trim(),
        quantity,
        price,
        total: quantity * price,
        notes: row.children[9].textContent.trim(),
      });
    });
    if (!items.length) {
      toast('لا توجد أصناف صالحة للحفظ. اختر صنفًا واكتب الكمية في عمود "الكمية المنصرفة".', 'warning');
      return null;
    }
    const leftDateEl = document.getElementById('issue-date-input2');
    const date = leftDateEl && leftDateEl.value.trim() ? toWesternDigits(leftDateEl.value.trim()) : new Date().toISOString().split('T')[0];
    const reqDateEl = document.getElementById('issue-date-input');
    const editedImageData = await getEditedInvoiceImageData();
    const user = window.AuthService ? window.AuthService.getCurrentUser() : null;
    return {
      invoiceNo: permisoNo,
      supplier: supplierSelect && supplierSelect.value ? (supplierOpt ? supplierOpt.text : supplierSelect.value) : '',
      supplierValue: supplierSelect ? supplierSelect.value : '',
      store: supplierSelect ? supplierSelect.value : '',
      storeName: supplierOpt ? supplierOpt.text : '',
      shatbNo: fieldText('shatb-no-input'),
      date,
      requestDate: reqDateEl ? reqDateEl.value.trim() : '',
      studentName: fieldText('requester-name-input'),
      sndNo: fieldText('snd-no-input'),
      items,
      totalAmount: items.reduce((sum, it) => sum + it.total, 0),
      image: editedImageData || '',
      storeDept: voucherDept,
      schemaVersion: 1,
      type: 'invoice',
      user: user ? user.name : 'أمين المخزن',
    };
  }

  /**
   * مزامنة بنود الإذن مع سجل حركات الدخول (StorageService 'inbound') وتحديث أرصدة الأصناف
   */
  function syncInvoiceToStorageInbound(invoice, previousInvoice = null) {
    if (!window.StorageService) return;
    if (previousInvoice && Array.isArray(previousInvoice.items)) {
      previousInvoice.items.forEach((oldLine, idx) => {
        const recId = `${previousInvoice.id}-L${idx + 1}`;
        const existing = window.StorageService.getById('inbound', recId);
        if (existing) {
          window.StorageService.adjustItemStock(existing.itemId, -Number(existing.qty || 0));
          window.StorageService.remove('inbound', recId);
        }
      });
    }
    invoice.items.forEach((line, idx) => {
      const recId = `${invoice.id}-L${idx + 1}`;
      window.StorageService.adjustItemStock(line.itemId, line.quantity, { unitPrice: line.price });
      window.StorageService.add('inbound', {
        id: recId,
        invoiceId: invoice.id,
        shatbNo: invoice.shatbNo || '',
        voucherNo: invoice.invoiceNo,
        date: invoice.date,
        itemId: line.itemId,
        itemName: line.itemName,
        qty: line.quantity,
        unitPrice: line.price,
        supplier: invoice.supplier || 'مورد غير محدد',
        receiver: invoice.studentName || invoice.user || 'أمين المخزن',
        batchNo: invoice.shatbNo ? `شطب ${invoice.shatbNo}` : '',
        expiryDate: '',
        notes: line.notes || (invoice.sndNo ? `سند صرف ${invoice.sndNo}` : ''),
      }, 'IN');
    });
    if (window.renderInboundPage) window.renderInboundPage();
  }

  let savingInvoiceToCloud = false;

  function setVoucherSaveStatus(kind, message) {
    const el = document.getElementById('voucher-save-status');
    if (!el) return;
    el.hidden = !message;
    el.className = 'voucher-save-status' + (kind ? ' save-status-' + kind : '');
    el.textContent = message || '';
  }

  async function saveInvoiceToFirestore(invoice, verb) {
    const adapter = window.FIREBASE_ADAPTER;
    if (!adapter || typeof adapter.saveDocumentsBatch !== 'function') {
      setVoucherSaveStatus('error', 'حُفظ إذن الإضافة محليًا فقط — خدمة Firestore غير متاحة في هذه الصفحة.');
      return;
    }
    setVoucherSaveStatus('pending', 'جارٍ حفظ إذن الإضافة في Firestore…');
    if (typeof adapter.waitForAuthUser === 'function' && !adapter.currentAuthUser()) {
      await adapter.waitForAuthUser(5000);
    }
    if (typeof adapter.currentAuthUser === 'function' && !adapter.currentAuthUser()) {
      const sessionUser = window.AuthService.getCurrentUser();
      if (sessionUser && sessionUser.uid) {
        window.AuthService.logout();
        if (window.UIService && window.UIService.openLoginModal) window.UIService.openLoginModal();
        setVoucherSaveStatus('error', 'انتهت جلسة Firebase — سجّل الدخول من جديد ثم احفظ مرة أخرى (حُفظ محليًا فقط).');
        return;
      }
    }
    const cloudInvoice = { ...invoice };
    if (cloudInvoice.image && cloudInvoice.image.length > 900000) cloudInvoice.image = '';
    const entries = [{ collection: 'invoices', id: invoice.id, payload: cloudInvoice }];
    (invoice.items || []).forEach((line, idx) => {
      const rec = window.StorageService ? window.StorageService.getById('inbound', `${invoice.id}-L${idx + 1}`) : null;
      if (rec) entries.push({ collection: 'inbound', id: rec.id, payload: rec });
      const item = window.StorageService ? window.StorageService.getById('items', line.itemId) : null;
      if (item) entries.push({ collection: 'items', id: item.id, payload: item });
    });
    let result = await adapter.saveDocumentsBatch(entries);
    if (!result || !result.ok) {
      let failedInfo = '';
      for (const entry of entries) {
        const single = await adapter.saveDocument(entry.collection, entry.id, entry.payload);
        if ((!single || !single.ok) && !failedInfo) {
          failedInfo = `(${entry.collection}/${entry.id}: ${(single && single.error) || 'خطأ غير معروف'})`;
        }
      }
      const authUid = adapter.currentAuthUser ? (adapter.currentAuthUser() || {}).uid : null;
      const sessionUser = window.AuthService.getCurrentUser();
      const diag = `authUid=${authUid || 'none'} sessionUid=${(sessionUser && sessionUser.uid) || 'none'}`;
      console.error('Voucher cloud save failed:', result && result.error, failedInfo, diag);
      result = failedInfo ? { ok: false, error: `${(result && result.error) || 'خطأ غير معروف'} — المرفوض: ${failedInfo} [${diag}]` } : { ok: true };
    }
    if (result && result.ok) {
      setVoucherSaveStatus('ok', `✓ تم ${verb} إذن الإضافة رقم ${invoice.invoiceNo} بنجاح في Firestore`);
    } else {
      setVoucherSaveStatus('error', `حُفظ إذن الإضافة محليًا فقط — تعذّر الحفظ في Firestore: ${(result && result.error) || 'خطأ غير معروف'}`);
    }
  }

  function invoiceScope(inv) {
    if (inv.storeDept) return inv.storeDept;
    const first = (inv.items || []).find((i) => i.itemId);
    if (first && window.StorageService) {
      const it = window.StorageService.getById('items', first.itemId);
      if (it) return window.StorageService.inferStoreDept(it);
    }
    return null;
  }

  function sameInvoiceScope(a, b) {
    return !a || !b || a === 'all' || b === 'all' || a === b;
  }

  function hasDuplicateInvoiceNumber(invoices, invoice, excludeIndex = -1) {
    const scope = invoiceScope(invoice);
    return invoices.some((inv, i) => i !== excludeIndex
      && inv.invoiceNo === invoice.invoiceNo
      && sameInvoiceScope(scope, invoiceScope(inv)));
  }

  async function saveInvoiceForm() {
    if (savingInvoiceToCloud) return;
    if (!window.AuthService.hasPermission('canEdit')) { toast('صلاحية التعديل مطلوبة لحفظ إذن الإضافة', 'warning'); return; }
    const invoice = await buildInvoiceFromForm();
    if (!invoice) return;
    const invoices = readInvoices();
    if (hasDuplicateInvoiceNumber(invoices, invoice)) {
      toast('يوجد إذن محفوظ بنفس رقم الإذن في نفس القسم. حمّله من قائمة "إذن محفوظ" ثم اضغط "تحديث".', 'warning');
      return;
    }
    invoice.id = 'INV-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 5).toUpperCase();
    invoice.createdAt = new Date().toISOString();
    invoices.push(invoice);
    try {
      writeInvoices(invoices);
    } catch (e) {
      toast('فشل حفظ الإذن: مساحة التخزين ممتلئة، جرّب صورة أصل أصغر حجمًا.', 'error');
      return;
    }
    syncInvoiceToStorageInbound(invoice);
    loadedInvoiceId = invoice.id;
    refreshSavedInvoiceSelect();
    savingInvoiceToCloud = true;
    try { await saveInvoiceToFirestore(invoice, 'حفظ'); }
    finally { savingInvoiceToCloud = false; }
    toast(`تم حفظ إذن الإضافة رقم ${invoice.invoiceNo} وتحديث أرصدة المخزن`, 'success');
  }

  async function updateInvoiceForm() {
    if (savingInvoiceToCloud) return;
    if (!window.AuthService.hasPermission('canEdit')) { toast('صلاحية التعديل مطلوبة لتحديث إذن الإضافة', 'warning'); return; }
    if (!loadedInvoiceId) {
      toast('اختر إذنًا محفوظًا من القائمة أولًا، ثم اضغط "تحديث".', 'warning');
      return;
    }
    const invoice = await buildInvoiceFromForm();
    if (!invoice) return;
    const invoices = readInvoices();
    const index = invoices.findIndex((inv) => inv.id === loadedInvoiceId);
    if (index === -1) {
      toast('الإذن المحمّل غير موجود في الحفظ.', 'error');
      return;
    }
    if (hasDuplicateInvoiceNumber(invoices, invoice, index)) {
      toast('رقم الإذن مستخدم في إذن آخر محفوظ في نفس القسم.', 'warning');
      return;
    }
    const prev = invoices[index];
    invoice.id = loadedInvoiceId;
    invoice.createdAt = prev.createdAt || new Date().toISOString();
    invoice.updatedAt = new Date().toISOString();
    invoices[index] = invoice;
    try {
      writeInvoices(invoices);
    } catch (e) {
      toast('فشل تحديث الإذن: مساحة التخزين ممتلئة.', 'error');
      return;
    }
    syncInvoiceToStorageInbound(invoice, prev);
    refreshSavedInvoiceSelect();
    savingInvoiceToCloud = true;
    try { await saveInvoiceToFirestore(invoice, 'تحديث'); }
    finally { savingInvoiceToCloud = false; }
    toast(`تم تحديث إذن الإضافة رقم ${invoice.invoiceNo}`, 'success');
  }

  function loadSavedInvoice(id) {
    setVoucherSaveStatus(null, '');
    if (!id) { loadedInvoiceId = null; return; }
    const inv = readInvoices().find((i) => i.id === id);
    if (!inv) return;
    loadedInvoiceId = inv.id;
    const savedScope = invoiceScope(inv);
    if (savedScope && savedScope !== 'all') {
      voucherDept = savedScope;
      renderVoucherDeptTabs();
    }
    populateSupplierOptions();
    const supplierSelect = document.getElementById('store-select');
    if (supplierSelect) supplierSelect.value = inv.supplierValue || inv.store || inv.supplier || '';
    document.getElementById('shatb-no-input').textContent = inv.shatbNo || '';
    document.getElementById('permiso-no-input').textContent = inv.invoiceNo || '';
    document.getElementById('requester-name-input').textContent = inv.studentName || '';
    document.getElementById('snd-no-input').textContent = inv.sndNo || '';
    const rightDate = document.getElementById('issue-date-input');
    setIssueDate(inv.date || inv.requestDate || '');
    if (rightDate) rightDate.value = inv.requestDate || inv.date || '';
    tbody.innerHTML = '';
    (inv.items || []).forEach((it) => {
      addIssueRow();
      const row = tbody.lastElementChild;
      const select = row.querySelector('.issue-item-select');
      select.value = it.itemId || '';
      if (!select.value && it.itemName) {
        const byName = Array.from(select.options).find((o) => o.text === it.itemName);
        if (byName) select.value = byName.value;
      }
      if (select.onchange) select.onchange.call(select);
      if (it.unit) row.children[2].textContent = it.unit;
      row.children[5].textContent = it.quantity;
      row.children[7].textContent = it.price;
      if (it.notes) row.children[9].textContent = it.notes;
      recalcRowTotal(row);
    });
    while (tbody.rows.length < 8) addIssueRow();
    invoiceImageData = inv.image || '';
    renderInvoicePic();
  }

  function newInvoiceForm() {
    setVoucherSaveStatus(null, '');
    loadedInvoiceId = null;
    const sel = document.getElementById('saved-invoice-select');
    if (sel) sel.value = '';
    populateSupplierOptions();
    const supplierSelect = document.getElementById('store-select');
    if (supplierSelect) supplierSelect.value = '';
    ['shatb-no-input', 'permiso-no-input', 'requester-name-input', 'snd-no-input'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
    const today = new Date().toISOString().split('T')[0];
    const rightDateNew = document.getElementById('issue-date-input');
    if (rightDateNew) rightDateNew.value = today;
    setIssueDate(today);
    if (tbody) {
      tbody.innerHTML = '';
      for (let i = 0; i < 8; i++) addIssueRow();
    }
    invoiceImageData = '';
    const fileInput = document.getElementById('invoice-image-input');
    if (fileInput) fileInput.value = '';
    renderInvoicePic();
  }

  function applyInvoicePicTransform() {
    const img = document.getElementById('invoice-image-preview');
    const label = document.getElementById('invoice-image-zoom-label');
    if (img) img.style.transform = `rotate(${invoiceImgRotation}deg) scale(${invoiceImgScale}) translate(${invoiceImgPanX}px, ${invoiceImgPanY}px)`;
    if (label) label.textContent = Math.round(invoiceImgScale * 100) + '%';
  }

  function resetInvoicePicView() {
    invoiceImgRotation = 0;
    invoiceImgScale = 1;
    invoiceImgPanX = 0;
    invoiceImgPanY = 0;
    applyInvoicePicTransform();
  }

  function renderInvoicePic() {
    const img = document.getElementById('invoice-image-preview');
    const placeholder = document.getElementById('invoice-image-placeholder');
    const removeBtn = document.getElementById('btn-remove-pic');
    const controls = document.getElementById('invoice-image-controls');
    if (!img) return;
    resetInvoicePicView();
    if (invoiceImageData) {
      img.src = invoiceImageData;
      img.style.display = 'block';
      if (placeholder) placeholder.style.display = 'none';
      if (removeBtn) removeBtn.style.display = '';
      if (controls) controls.style.display = 'flex';
    } else {
      img.removeAttribute('src');
      img.style.display = 'none';
      if (placeholder) placeholder.style.display = '';
      if (removeBtn) removeBtn.style.display = 'none';
      if (controls) controls.style.display = 'none';
    }
  }

  function printVoucherSheet() {
    document.body.classList.add('printing-voucher');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-voucher'), 300);
  }

  function printOriginalPic() {
    if (!invoiceImageData) {
      toast('لا توجد صورة أصل لهذا الإذن. ارفع الصورة أولًا.', 'warning');
      return;
    }
    const w = window.open('', '_blank');
    if (!w) {
      toast('تعذّر فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى.', 'warning');
      return;
    }
    const rotation = ((invoiceImgRotation % 360) + 360) % 360;
    const writePrintPage = (src) => {
      w.document.write('<!DOCTYPE html><html dir="rtl"><head><title>صورة الأصل</title><style>body{margin:0}img{width:100%;height:auto}</style></head><body><img src="' + src + '" onload="window.print()"></body></html>');
      w.document.close();
    };
    if (rotation === 0) {
      writePrintPage(invoiceImageData);
      return;
    }
    const tmpImg = new Image();
    tmpImg.onload = () => {
      const canvas = document.createElement('canvas');
      const swap = rotation === 90 || rotation === 270;
      canvas.width = swap ? tmpImg.height : tmpImg.width;
      canvas.height = swap ? tmpImg.width : tmpImg.height;
      const ctx = canvas.getContext('2d');
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(tmpImg, -tmpImg.width / 2, -tmpImg.height / 2);
      writePrintPage(canvas.toDataURL('image/jpeg', 0.9));
    };
    tmpImg.src = invoiceImageData;
  }

  function openNewVoucherModal(dept = 'المستلزمات') {
    const valid = new Set([...((window.APP_CONFIG && window.APP_CONFIG.storeDepts) || []).map((d) => d.id), 'all']);
    voucherDept = valid.has(dept) ? dept : 'المستلزمات';
    renderVoucherDeptTabs();
    newInvoiceForm();
    refreshSavedInvoiceSelect();
    openModal('inboundVoucherModal');
  }

  document.addEventListener('DOMContentLoaded', () => {
    tbody = document.getElementById('issueTableBody');
    if (!tbody) return;

    populateSupplierOptions();
    populateIssueDateSelects();
    renderVoucherDeptTabs();
    newInvoiceForm();
    refreshSavedInvoiceSelect();
    window.addEventListener('resize', fitInvoiceSheet);
    requestAnimationFrame(fitInvoiceSheet);

    const voucherTabs = document.getElementById('voucherDeptTabs');
    if (voucherTabs) {
      voucherTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-dept]');
        if (!btn) return;
        voucherDept = btn.dataset.dept;
        renderVoucherDeptTabs();
        populateIssueDropdowns();
      });
    }

    document.getElementById('saved-invoice-select').addEventListener('change', (e) => loadSavedInvoice(e.target.value));
    document.getElementById('voucherAddRowBtn').addEventListener('click', addIssueRow);
    document.getElementById('voucherSaveBtn').addEventListener('click', saveInvoiceForm);
    document.getElementById('voucherUpdateBtn').addEventListener('click', updateInvoiceForm);
    document.getElementById('voucherNewBtn').addEventListener('click', newInvoiceForm);
    document.getElementById('voucherPrintBtn').addEventListener('click', printVoucherSheet);
    document.getElementById('voucherPrintPicBtn').addEventListener('click', printOriginalPic);
    document.getElementById('btn-print-pic-panel').addEventListener('click', printOriginalPic);

    document.getElementById('btn-remove-pic').addEventListener('click', () => {
      invoiceImageData = '';
      document.getElementById('invoice-image-input').value = '';
      renderInvoicePic();
    });
    document.getElementById('btn-rotate-left').addEventListener('click', () => { invoiceImgRotation -= 90; applyInvoicePicTransform(); });
    document.getElementById('btn-rotate-right').addEventListener('click', () => { invoiceImgRotation += 90; applyInvoicePicTransform(); });
    document.getElementById('btn-zoom-in').addEventListener('click', () => { invoiceImgScale = Math.min(5, invoiceImgScale * 1.25); applyInvoicePicTransform(); });
    document.getElementById('btn-zoom-out').addEventListener('click', () => { invoiceImgScale = Math.max(0.25, invoiceImgScale / 1.25); applyInvoicePicTransform(); });
    document.getElementById('btn-reset-view').addEventListener('click', resetInvoicePicView);

    const invoicePicImg = document.getElementById('invoice-image-preview');
    invoicePicImg.addEventListener('wheel', (e) => {
      if (!invoiceImageData) return;
      e.preventDefault();
      invoiceImgScale = Math.min(5, Math.max(0.25, invoiceImgScale * (e.deltaY < 0 ? 1.1 : 0.9)));
      applyInvoicePicTransform();
    }, { passive: false });

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    invoicePicImg.addEventListener('pointerdown', (e) => {
      if (!invoiceImageData) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      invoicePicImg.setPointerCapture(e.pointerId);
    });
    invoicePicImg.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      invoiceImgPanX += e.clientX - lastX;
      invoiceImgPanY += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      applyInvoicePicTransform();
    });
    ['pointerup', 'pointercancel'].forEach((evt) => {
      invoicePicImg.addEventListener(evt, () => { dragging = false; });
    });

    document.getElementById('invoice-image-input').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) { toast('يرجى اختيار ملف صورة.', 'warning'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 1200;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          invoiceImageData = canvas.toDataURL('image/jpeg', 0.85);
          renderInvoicePic();
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('inboundVoucherModal').addEventListener('click', (e) => {
      if (e.target.id === 'inboundVoucherModal') window.UIService.closeModal('inboundVoucherModal');
    });

    window.addEventListener('afterprint', () => document.body.classList.remove('printing-voucher'));

    const urlParams = new URLSearchParams(window.location.search);
    const invoiceToOpen = urlParams.get('invoice');
    const voucherToOpen = urlParams.get('voucher');
    if (invoiceToOpen) {
      loadSavedInvoice(invoiceToOpen);
      refreshSavedInvoiceSelect();
      openModal('inboundVoucherModal');
    } else if (voucherToOpen) {
      const found = readInvoices().find((i) => String(i.invoiceNo || '') === voucherToOpen);
      if (found) {
        loadSavedInvoice(found.id);
        refreshSavedInvoiceSelect();
        openModal('inboundVoucherModal');
      }
    }
  });

  window.InboundVoucher = {
    openNew: openNewVoucherModal,
    loadSavedInvoice,
  };
})();
