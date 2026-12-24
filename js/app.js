/* ==========================================================================
   Medical Inventory Management System - Application Logic
   Hospital: Aga Model Hospital | Ministry of Health and Population
   Language: Arabic (RTL)
   Structure designed for easy migration to Firebase / backend
   ========================================================================== */

// --------------------------------------------------------------------------
// Data Storage Keys (localStorage - ready to swap for Firebase)
// --------------------------------------------------------------------------
const STORAGE_KEYS = {
  items: 'med_inv_items',
  movements: 'med_inv_movements',
  stocktakes: 'med_inv_stocktakes',
  users: 'med_inv_users',
  settings: 'med_inv_settings'
};

// --------------------------------------------------------------------------
// Default Sample Data
// --------------------------------------------------------------------------
const DEFAULT_ITEMS = [
  {
    id: 'ITEM-001',
    name: 'قفازات طبية معقمة',
    category: 'وقاية شخصية',
    unit: 'علبة',
    quantity: 150,
    minStock: 50,
    location: 'الرف أ - الطابق الأرضي',
    expiryDate: '2027-06-30',
    price: 45.00,
    description: 'قفازات نיטרيلية مقاس متوسط'
  },
  {
    id: 'ITEM-002',
    name: 'كمامات جراحية',
    category: 'وقاية شخصية',
    unit: 'علبة',
    quantity: 320,
    minStock: 100,
    location: 'الرف ب - الطابق الأرضي',
    expiryDate: '2028-01-15',
    price: 35.00,
    description: 'كمامات ثلاثية الطبقات'
  },
  {
    id: 'ITEM-003',
    name: 'مطهر أيدي كحولي',
    category: 'تنظيف وتعقيم',
    unit: 'زجاجة',
    quantity: 85,
    minStock: 30,
    location: 'الرف ج - الطابق الأول',
    expiryDate: '2026-12-01',
    price: 22.50,
    description: 'تركيز 70% كحول'
  },
  {
    id: 'ITEM-004',
    name: 'حقن طبية معقمة',
    category: 'مستهلكات طبية',
    unit: 'Piece',
    quantity: 500,
    minStock: 200,
    location: 'الرف د - الطابق الأول',
    expiryDate: '2027-09-20',
    price: 3.50,
    description: 'حقن مع إبرة معقمة مقاس 23G'
  },
  {
    id: 'ITEM-005',
    name: 'ضمادات شاش معقمة',
    category: 'جروح وحروق',
    unit: 'كرة',
    quantity: 45,
    minStock: 25,
    location: 'الرف هـ - الطابق الثاني',
    expiryDate: '2026-11-10',
    price: 18.00,
    description: 'ضمادات شاش معقمة 10×10 سم'
  }
];

// --------------------------------------------------------------------------
// Storage Layer (Abstracted for Firebase migration)
// --------------------------------------------------------------------------
class Storage {
  /**
   * Read all records for a given key
   * @param {string} key - Storage key
   * @param {Array} defaultData - Default data if none exists
   * @returns {Array}
   */
  static read(key, defaultData = []) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) {
        if (defaultData.length > 0) {
          localStorage.setItem(key, JSON.stringify(defaultData));
          return defaultData;
        }
        return [];
      }
      return JSON.parse(raw);
    } catch (error) {
      console.error(`Storage read error for ${key}:`, error);
      return defaultData || [];
    }
  }

  /**
   * Write all records for a given key
   * @param {string} key - Storage key
   * @param {Array} data - Data to persist
   */
  static write(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (error) {
      console.error(`Storage write error for ${key}:`, error);
    }
  }

  /**
   * Find a record by ID
   * @param {string} key - Storage key
   * @param {string} id - Record ID
   * @returns {Object|null}
   */
  static findById(key, id) {
    const records = this.read(key);
    return records.find(r => r.id === id) || null;
  }

  /**
   * Create a new record
   * @param {string} key - Storage key
   * @param {Object} record - Record data (without id)
   * @returns {Object} Created record with id
   */
  static create(key, record) {
    const records = this.read(key);
    const newRecord = {
      ...record,
      id: this.generateId(key),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    records.push(newRecord);
    this.write(key, records);
    return newRecord;
  }

  /**
   * Update an existing record by ID
   * @param {string} key - Storage key
   * @param {string} id - Record ID
   * @param {Object} updates - Fields to update
   * @returns {Object|null} Updated record or null
   */
  static update(key, id, updates) {
    const records = this.read(key);
    const index = records.findIndex(r => r.id === id);
    if (index === -1) return null;

    records[index] = {
      ...records[index],
      ...updates,
      updatedAt: new Date().toISOString()
    };
    this.write(key, records);
    return records[index];
  }

  /**
   * Delete a record by ID
   * @param {string} key - Storage key
   * @param {string} id - Record ID
   * @returns {boolean} True if deleted
   */
  static delete(key, id) {
    const records = this.read(key);
    const filtered = records.filter(r => r.id !== id);
    if (filtered.length === records.length) return false;
    this.write(key, filtered);
    return true;
  }

  /**
   * Generate a unique ID based on the storage key
   * @param {string} key - Storage key
   * @returns {string}
   */
  static generateId(key) {
    const prefix = key.toUpperCase().substring(0, 3);
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 5).toUpperCase();
    return `${prefix}-${timestamp}-${random}`;
  }
}

// --------------------------------------------------------------------------
// Data Manager (Business Logic)
// --------------------------------------------------------------------------
class DataManager {
  constructor() {
    this.items = Storage.read(STORAGE_KEYS.items, DEFAULT_ITEMS);
    this.movements = Storage.read(STORAGE_KEYS.movements);
    this.stocktakes = Storage.read(STORAGE_KEYS.stocktakes);
    this.settings = Storage.read(STORAGE_KEYS.settings, {
      hospitalName: 'مستشفى أجا النموذجي',
      ministry: 'وزارة الصحة والسكان',
      lowStockAlert: true,
      lastRolloverMonth: ''
    });

    this.ensureMonthRollover();
  }

  /* --------------------- Items --------------------- */

  /**
   * At the start of a new month, move the previous month's total
   * (opening balance + monthly additions) into the item's opening balance
   * ("الرصيد الحالي") and reset the monthly additions counter.
   * This runs once per month.
   */
  ensureMonthRollover() {
    const now = new Date();
    const currentMonthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

    if (this.settings.lastRolloverMonth === currentMonthKey) return;

    const prevMonthDate = new Date(now.getFullYear(), now.getMonth(), 0);
    const prevYear = prevMonthDate.getFullYear();
    const prevMonth = prevMonthDate.getMonth();

    this.items.forEach(item => {
      const prevMonthAdded = this.movements
        .filter(m => {
          if (m.itemId !== item.id || m.type !== 'in') return false;
          const d = new Date(m.date);
          return d.getFullYear() === prevYear && d.getMonth() === prevMonth;
        })
        .reduce((sum, m) => sum + (parseInt(m.quantity, 10) || 0), 0);

      if (prevMonthAdded > 0) {
        item.quantity = item.quantity + prevMonthAdded;
        item.updatedAt = new Date().toISOString();
      }
    });

    this.settings.lastRolloverMonth = currentMonthKey;

    Storage.write(STORAGE_KEYS.items, this.items);
    Storage.write(STORAGE_KEYS.settings, this.settings);
  }

  getItems() {
    return this.items;
  }

  getItemById(id) {
    return this.items.find(item => item.id === id) || null;
  }

  addItem(itemData) {
    const item = Storage.create(STORAGE_KEYS.items, {
      name: itemData.name,
      category: itemData.category,
      unit: itemData.unit,
      quantity: parseInt(itemData.quantity, 10) || 0,
      minStock: parseInt(itemData.minStock, 10) || 0,
      location: itemData.location,
      expiryDate: itemData.expiryDate,
      price: parseFloat(itemData.price) || 0,
      description: itemData.description
    });
    this.items.push(item);
    return item;
  }

  updateItem(id, itemData) {
    const updated = Storage.update(STORAGE_KEYS.items, id, {
      name: itemData.name,
      category: itemData.category,
      unit: itemData.unit,
      quantity: parseInt(itemData.quantity, 10) || 0,
      minStock: parseInt(itemData.minStock, 10) || 0,
      location: itemData.location,
      expiryDate: itemData.expiryDate,
      price: parseFloat(itemData.price) || 0,
      description: itemData.description
    });
    if (updated) {
      const index = this.items.findIndex(i => i.id === id);
      this.items[index] = updated;
    }
    return updated;
  }

  deleteItem(id) {
    const deleted = Storage.delete(STORAGE_KEYS.items, id);
    if (deleted) {
      this.items = this.items.filter(i => i.id !== id);
    }
    return deleted;
  }

  /**
   * Import items from CSV text (Arabic headers: اسم الصنف, الوحدة)
   * @param {string} csvText - Raw CSV text
   * @returns {Array} Imported items
   */
  importItemsFromCSV(csvText) {
    // Strip BOM if present
    const cleanText = csvText.replace(/^\uFEFF/, '');
    const lines = cleanText.split(/\r?\n/).filter(l => l.trim());
    if (lines.length === 0) return [];

    // Detect headers
    const headerLine = lines[0];
    const headers = headerLine.split(',').map(h => h.replace(/"/g, '').trim());
    const nameIdx = headers.indexOf('اسم الصنف');
    const unitIdx = headers.indexOf('الوحدة');

    if (nameIdx === -1) {
      throw new Error('عمود "اسم الصنف" غير موجود في ملف CSV');
    }

    const imported = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.replace(/"/g, '').trim());
      const name = cols[nameIdx];
      if (!name) continue;

      const unit = unitIdx !== -1 && cols[unitIdx] ? cols[unitIdx] : 'قطعة';

      const item = Storage.create(STORAGE_KEYS.items, {
        name: name,
        category: 'عام',
        unit: unit,
        quantity: 0,
        minStock: 0,
        location: '',
        expiryDate: '',
        price: 0,
        description: 'مستورد من ملف CSV'
      });
      this.items.push(item);
      imported.push(item);
    }

    Storage.write(STORAGE_KEYS.items, this.items);
    return imported;
  }

  searchItems(query) {
    const q = query.toLowerCase().trim();
    if (!q) return this.items;
    return this.items.filter(item =>
      item.name.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      item.location.toLowerCase().includes(q)
    );
  }

  getLowStockItems() {
    return this.items.filter(item => item.quantity <= item.minStock);
  }

  getItemStats() {
    const total = this.items.length;
    const lowStock = this.getLowStockItems().length;
    const totalQuantity = this.items.reduce((sum, item) => sum + item.quantity, 0);
    const totalValue = this.items.reduce((sum, item) => sum + (item.quantity * item.price), 0);
    return { total, lowStock, totalQuantity, totalValue };
  }

  /**
   * Get total quantity added (movement type 'in') for an item during the current month
   * @param {string} itemId
   * @returns {number}
   */
  getMonthlyAddedAmount(itemId) {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    return this.movements
      .filter(m => m.itemId === itemId && m.type === 'in')
      .reduce((sum, m) => {
        const d = new Date(m.date);
        if (d.getFullYear() === currentYear && d.getMonth() === currentMonth) {
          return sum + (parseInt(m.quantity, 10) || 0);
        }
        return sum;
      }, 0);
  }

  /* --------------------- Movements --------------------- */

  getMovements() {
    return this.movements;
  }

  addMovement(movementData) {
    const movement = Storage.create(STORAGE_KEYS.movements, {
      type: movementData.type, // 'in' or 'out'
      itemId: movementData.itemId,
      itemName: movementData.itemName,
      quantity: parseInt(movementData.quantity, 10) || 0,
      date: movementData.date || new Date().toISOString().split('T')[0],
      reason: movementData.reason,
      user: movementData.user || 'المسؤول النظام'
    });
    this.movements.push(movement);

    return movement;
  }

  deleteMovement(id) {
    const deleted = Storage.delete(STORAGE_KEYS.movements, id);
    if (deleted) {
      this.movements = this.movements.filter(m => m.id !== id);
    }
    return deleted;
  }

  searchMovements(query) {
    const q = query.toLowerCase().trim();
    if (!q) return this.movements;
    return this.movements.filter(m =>
      m.itemName.toLowerCase().includes(q) ||
      m.reason.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q)
    );
  }

  /* --------------------- Stocktakes --------------------- */

  getStocktakes() {
    return this.stocktakes;
  }

  addStocktake(stocktakeData) {
    const stocktake = Storage.create(STORAGE_KEYS.stocktakes, {
      itemId: stocktakeData.itemId,
      itemName: stocktakeData.itemName,
      countedQuantity: parseInt(stocktakeData.countedQuantity, 10) || 0,
      systemQuantity: parseInt(stocktakeData.systemQuantity, 10) || 0,
      date: stocktakeData.date || new Date().toISOString().split('T')[0],
      status: stocktakeData.status, // 'match' or 'diff'
      notes: stocktakeData.notes
    });
    this.stocktakes.push(stocktake);
    return stocktake;
  }

  deleteStocktake(id) {
    const deleted = Storage.delete(STORAGE_KEYS.stocktakes, id);
    if (deleted) {
      this.stocktakes = this.stocktakes.filter(s => s.id !== id);
    }
    return deleted;
  }

  /* --------------------- Persistence --------------------- */

  save() {
    Storage.write(STORAGE_KEYS.items, this.items);
    Storage.write(STORAGE_KEYS.movements, this.movements);
    Storage.write(STORAGE_KEYS.stocktakes, this.stocktakes);
  }

  reset() {
    localStorage.clear();
    this.items = [...DEFAULT_ITEMS];
    this.movements = [];
    this.stocktakes = [];
    Storage.write(STORAGE_KEYS.items, this.items);
    Storage.write(STORAGE_KEYS.movements, []);
    Storage.write(STORAGE_KEYS.stocktakes, []);
  }
}

// --------------------------------------------------------------------------
// UI Manager (DOM & Rendering)
// --------------------------------------------------------------------------
class UIManager {
  constructor(dataManager) {
    this.dm = dataManager;
    this.currentEditId = null;
    this.currentEditType = null; // 'item' | 'movement' | 'stocktake'
  }

  /* ----- Notifications ----- */

  showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <div class="toast-icon">${type === 'success' ? '✓' : type === 'danger' ? '✕' : 'ℹ'}</div>
      <div>${this.escapeHtml(message)}</div>
    `;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  /* ----- Formatting Helpers ----- */

  formatDate(dateString) {
    if (!dateString) return '-';
    const d = new Date(dateString);
    return d.toLocaleDateString('ar-SA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  }

  formatCurrency(amount) {
    return new Intl.NumberFormat('ar-SA', {
      style: 'currency',
      currency: 'SAR'
    }).format(amount);
  }

  formatNumber(num) {
    return new Intl.NumberFormat('ar-SA').format(num);
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  getStatusBadge(status) {
    const map = {
      match: '<span class="badge badge-success">مطابق</span>',
      diff: '<span class="badge badge-danger">فرق</span>',
      in: '<span class="badge badge-success">إدخال</span>',
      out: '<span class="badge badge-danger">إخراج</span>'
    };
    return map[status] || `<span class="badge badge-secondary">${this.escapeHtml(status)}</span>`;
  }

  /* ----- Generic Renderers ----- */

  renderTable(containerId, columns, rows, rowRenderer, emptyMessage = 'لا توجد بيانات متاحة') {
    const container = document.getElementById(containerId);
    if (!container) return;

    const thead = columns.map(col => `<th>${this.escapeHtml(col.label)}</th>`).join('');
    const tbody = rows.length
      ? rows.map(row => rowRenderer(row)).join('')
      : `<tr><td colspan="${columns.length}" class="empty-state"><div class="icon">📭</div><h3>${emptyMessage}</h3></td></tr>`;

    container.innerHTML = `
      <table>
        <thead><tr>${thead}</tr></thead>
        <tbody>${tbody}</tbody>
      </table>
    `;
  }

  /* ----- Action Buttons ----- */

  renderActionButtons(editHandler, deleteHandler, id, extraClass = '') {
    return `
      <div class="action-group">
        <button class="btn btn-icon-only btn-outline ${extraClass}" onclick="${editHandler}('${id}')" title="تعديل">
          ✏️
        </button>
        <button class="btn btn-icon-only btn-danger ${extraClass}" onclick="${deleteHandler}('${id}')" title="حذف">
          🗑️
        </button>
      </div>
    `;
  }

  /* ----- Modals ----- */

  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';
    }
  }

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('open');
      document.body.style.overflow = '';
    }
  }

  setupModalClose(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;

    const closeBtn = modal.querySelector('.modal-close');
    const overlay = modal.querySelector('.modal-overlay') || modal.parentElement;

    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.closeModal(modalId));
    }

    // Close when clicking outside
    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.classList.contains('modal-overlay')) {
        this.closeModal(modalId);
      }
    });

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeModal(modalId);
    });
  }

  /* ----- Form Helpers ----- */

  getFormValues(formId) {
    const form = document.getElementById(formId);
    if (!form) return {};
    const formData = new FormData(form);
    const values = {};
    for (const [key, value] of formData.entries()) {
      values[key] = value;
    }
    return values;
  }

  resetForm(formId) {
    const form = document.getElementById(formId);
    if (form) form.reset();
  }

  showFormError(inputId, message) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.classList.add('error');
    const existing = input.parentElement.querySelector('.form-error');
    if (!existing) {
      const errorDiv = document.createElement('div');
      errorDiv.className = 'form-error';
      errorDiv.style.color = 'var(--danger-color)';
      errorDiv.style.fontSize = '0.75rem';
      errorDiv.style.marginTop = '0.25rem';
      errorDiv.textContent = message;
      input.parentElement.appendChild(errorDiv);
    }
  }

  clearFormErrors(formId) {
    const form = document.getElementById(formId);
    if (!form) return;
    form.querySelectorAll('.error').forEach(el => el.classList.remove('error'));
    form.querySelectorAll('.form-error').forEach(el => el.remove());
  }
}

// --------------------------------------------------------------------------
// Page Controllers (Instantiated per page)
// --------------------------------------------------------------------------

class ItemsPageController {
  constructor(dm, ui) {
    this.dm = dm;
    this.ui = ui;
    this.searchQuery = '';
    this.init();
  }

  init() {
    this.bindEvents();
    this.render();
  }

  bindEvents() {
    const searchInput = document.getElementById('item-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.render();
      });
    }

    const addBtn = document.getElementById('btn-add-item');
    if (addBtn) {
      addBtn.addEventListener('click', () => this.openAddModal());
    }

    const saveBtn = document.getElementById('btn-save-item');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => this.saveItem());
    }

    const resetBtn = document.getElementById('btn-reset-item');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => this.resetItemForm());
    }

    this.ui.setupModalClose('modal-item');
  }

  render() {
    const items = this.dm.searchItems(this.searchQuery);
    const stats = this.dm.getItemStats();

    // Update stat cards
    this.updateStat('stat-total-items', stats.total);
    this.updateStat('stat-low-stock', stats.lowStock);
    this.updateStat('stat-total-qty', this.ui.formatNumber(stats.totalQuantity));
    this.updateStat('stat-total-value', this.ui.formatCurrency(stats.totalValue));

    // Render table
    const columns = [
      { label: 'رقم الصفحة' },
      { label: 'اسم الصنف' },
      { label: 'الوحدة' },
      { label: 'رصيد بداية الشهر' },
      { label: 'المضافة خلال الشهر' },
      { label: 'الرصيد الحالي' },
      { label: 'الإجراءات' }
    ];

    const ui = this.ui;
    const dm = this.dm;

    const tbody = items.map((item, index) => {
      const isLowStock = item.quantity <= item.minStock;
      const rowClass = isLowStock ? 'style="background: var(--danger-light);"' : '';
      const monthlyAdded = dm.getMonthlyAddedAmount(item.id);
      const itemTotal = item.quantity + monthlyAdded;
      return `
        <tr ${rowClass}>
          <td><strong>${index + 1}</strong></td>
          <td>${ui.escapeHtml(item.name)}</td>
          <td>${ui.escapeHtml(item.unit)}</td>
          <td><strong>${ui.formatNumber(item.quantity)}</strong></td>
          <td>${ui.formatNumber(monthlyAdded)}</td>
          <td>${ui.formatNumber(itemTotal)}</td>
          <td class="text-center">
            ${ui.renderActionButtons(
              'window.itemsController.editItem',
              'window.itemsController.deleteItem',
              item.id
            )}
          </td>
        </tr>
      `;
    }).join('');

    const container = document.getElementById('items-table-body');
    if (container) {
      container.innerHTML = `
        <table class="items-table">
          <thead>
            <tr>${columns.map(c => `<th>${c.label}</th>`).join('')}</tr>
          </thead>
          <tbody>${tbody || `<tr><td colspan="7" class="empty-state"><div class="icon">📦</div><h3>لا توجد أصناف مطابقة</h3></td></tr>`}</tbody>
        </table>
      `;
    }
  }

  updateStat(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  openAddModal() {
    this.currentEditId = null;
    const form = document.getElementById('item-form');
    if (form) form.reset();
    this.ui.clearFormErrors('item-form');
    document.getElementById('modal-item-title').textContent = 'إضافة صنف جديد';
    document.getElementById('btn-save-item').textContent = 'حفظ';
    this.ui.openModal('modal-item');
  }

  editItem(id) {
    const item = this.dm.getItemById(id);
    if (!item) return;

    this.currentEditId = id;
    const form = document.getElementById('item-form');
    form.itemName.value = item.name;
    form.itemCategory.value = item.category;
    form.itemUnit.value = item.unit;
    form.itemQuantity.value = item.quantity;
    form.itemMinStock.value = item.minStock;
    form.itemLocation.value = item.location;
    form.itemExpiry.value = item.expiryDate;
    form.itemPrice.value = item.price;
    form.itemDescription.value = item.description;

    this.ui.clearFormErrors('item-form');
    document.getElementById('modal-item-title').textContent = 'تعديل الصنف';
    document.getElementById('btn-save-item').textContent = 'تعديل';
    this.ui.openModal('modal-item');
  }

  resetItemForm() {
    const form = document.getElementById('item-form');
    if (form) form.reset();
    this.ui.clearFormErrors('item-form');
    this.currentEditId = null;
    document.getElementById('modal-item-title').textContent = 'إضافة صنف جديد';
    document.getElementById('btn-save-item').textContent = 'حفظ';
  }

  saveItem() {
    const form = document.getElementById('item-form');
    const values = this.ui.getFormValues('item-form');

    // Validation
    this.ui.clearFormErrors('item-form');
    let isValid = true;

    if (!values.itemName) {
      this.ui.showFormError('itemName', 'اسم الصنف مطلوب');
      isValid = false;
    }
    if (!values.itemCategory) {
      this.ui.showFormError('itemCategory', 'التصنيف مطلوب');
      isValid = false;
    }
    if (!values.itemQuantity || parseInt(values.itemQuantity, 10) < 0) {
      this.ui.showFormError('itemQuantity', 'الكمية يجب أن تكون رقمًا صحيحًا');
      isValid = false;
    }

    if (!isValid) return;

    const itemData = {
      name: values.itemName,
      category: values.itemCategory,
      unit: values.itemUnit || 'قطعة',
      quantity: values.itemQuantity,
      minStock: values.itemMinStock || 0,
      location: values.itemLocation || '',
      expiryDate: values.itemExpiry || '',
      price: values.itemPrice || 0,
      description: values.itemDescription || ''
    };

    let result;
    if (this.currentEditId) {
      result = this.dm.updateItem(this.currentEditId, itemData);
      this.ui.showToast(result ? 'تم تعديل الصنف بنجاح' : 'فشل تعديل الصنف', result ? 'success' : 'danger');
    } else {
      result = this.dm.addItem(itemData);
      this.ui.showToast(result ? 'تم إضافة الصنف بنجاح' : 'فشل إضافة الصنف', result ? 'success' : 'danger');
    }

    if (result) {
      this.ui.closeModal('modal-item');
      this.render();
    }
  }

  deleteItem(id) {
    if (!confirm('هل أنت متأكد من حذف هذا الصنف؟')) return;
    const success = this.dm.deleteItem(id);
    this.ui.showToast(success ? 'تم حذف الصنف بنجاح' : 'فشل الحذف', success ? 'success' : 'danger');
    if (success) this.render();
  }
}

class MovementsPageController {
  constructor(dm, ui, type) {
    this.dm = dm;
    this.ui = ui;
    this.type = type; // 'in' or 'out'
    this.searchQuery = '';
    this.init();
  }

  init() {
    this.bindEvents();
    this.render();
    this.setPageTitle();
  }

  setPageTitle() {
    const titleEl = document.getElementById('page-title');
    const iconEl = document.getElementById('page-icon');
    if (this.type === 'in') {
      if (titleEl) titleEl.textContent = 'حركات الإدخال';
      if (iconEl) iconEl.textContent = '📥';
    } else {
      if (titleEl) titleEl.textContent = 'حركات الإخراج';
      if (iconEl) iconEl.textContent = '📤';
    }
  }

  bindEvents() {
    const searchInput = document.getElementById('movement-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.render();
      });
    }

    const addBtn = document.getElementById('btn-add-movement');
    if (addBtn) {
      addBtn.addEventListener('click', () => this.openAddModal());
    }

    const saveBtn = document.getElementById('btn-save-movement');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => this.saveMovement());
    }

    const resetBtn = document.getElementById('btn-reset-movement');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => this.resetMovementForm());
    }

    const itemSelect = document.getElementById('movement-item');
    if (itemSelect) {
      itemSelect.addEventListener('change', (e) => {
        const item = this.dm.getItemById(e.target.value);
        const systemQtyEl = document.getElementById('movement-system-qty');
        if (item && systemQtyEl) {
          systemQtyEl.value = item.quantity;
        }
      });
    }

    this.ui.setupModalClose('modal-movement');
  }

  render() {
    const movements = this.dm.searchMovements(this.searchQuery);

    const columns = [
      { label: 'رقم الحركة' },
      { label: 'الصنف' },
      { label: 'الكمية' },
      { label: 'التاريخ' },
      { label: 'رقم الاذن' },
      { label: 'المستخدم' },
      { label: 'النوع' },
      { label: 'الإجراءات' }
    ];

    const ui = this.ui;
    const dm = this.dm;
    const type = this.type;

    const tbody = movements.map(m => {
      const isMatch = (type === 'in' && m.type === 'in') || (type === 'out' && m.type === 'out');
      if (!isMatch) return '';
      return `
        <tr>
          <td><strong>${ui.escapeHtml(m.reason)}</strong></td>
          <td>${ui.escapeHtml(m.itemName)}</td>
          <td>${ui.formatNumber(m.quantity)}</td>
          <td>${ui.formatDate(m.date)}</td>
          <td>${ui.escapeHtml(m.reason)}</td>
          <td>${ui.escapeHtml(m.user)}</td>
          <td>${ui.getStatusBadge(m.type)}</td>
          <td class="text-center">
            ${ui.renderActionButtons(
              'window.movementsController.editMovement',
              'window.movementsController.deleteMovement',
              m.id
            )}
          </td>
        </tr>
      `;
    }).filter(Boolean).join('');

    const container = document.getElementById('movements-table-body');
    if (container) {
      const hasData = movements.some(m => 
        (type === 'in' && m.type === 'in') || (type === 'out' && m.type === 'out')
      );
      container.innerHTML = `
        <table>
          <thead>
            <tr>${columns.map(c => `<th>${c.label}</th>`).join('')}</tr>
          </thead>
          <tbody>${tbody || `<tr><td colspan="8" class="empty-state"><div class="icon">📋</div><h3>لا توجد حركات مسجلة</h3></td></tr>`}</tbody>
        </table>
      `;
    }

    this.updateStats();
  }

  updateStats() {
    const movements = this.dm.getMovements();
    const filtered = movements.filter(m => m.type === this.type);
    const totalQty = filtered.reduce((sum, m) => sum + m.quantity, 0);

    const qtyEl = document.getElementById('stat-movement-qty');
    if (qtyEl) qtyEl.textContent = this.ui.formatNumber(totalQty);

    const countEl = document.getElementById('stat-movement-count');
    if (countEl) countEl.textContent = this.ui.formatNumber(filtered.length);
  }

  populateItemSelect() {
    const select = document.getElementById('movement-item');
    if (!select) return;
    select.innerHTML = '<option value="">اختر صنفًا</option>';
    this.dm.getItems().forEach(item => {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = `${item.name} (المتوفر: ${item.quantity} ${item.unit})`;
      select.appendChild(option);
    });
  }

  openAddModal() {
    this.currentEditId = null;
    const form = document.getElementById('movement-form');
    if (form) form.reset();
    this.ui.clearFormErrors('movement-form');

    // Set date to today
    const dateInput = document.getElementById('movement-date');
    if (dateInput) {
      dateInput.value = new Date().toISOString().split('T')[0];
    }

    const typeInput = document.getElementById('movement-type');
    if (typeInput) typeInput.value = this.type;

    this.populateItemSelect();

    document.getElementById('modal-movement-title').textContent = this.type === 'in' ? 'إضافة حركة إدخال' : 'إضافة حركة إخراج';
    document.getElementById('btn-save-movement').textContent = 'حفظ';
    this.ui.openModal('modal-movement');
  }

  editMovement(id) {
    const movement = this.dm.getMovements().find(m => m.id === id);
    if (!movement) return;

    this.currentEditId = id;
    const form = document.getElementById('movement-form');
    form.movementItem.value = movement.itemId;
    form.movementQuantity.value = movement.quantity;
    form.movementDate.value = movement.date;
    form.movementReason.value = movement.reason;

    this.ui.clearFormErrors('movement-form');
    document.getElementById('modal-movement-title').textContent = 'تعديل الحركة';
    document.getElementById('btn-save-movement').textContent = 'تعديل';
    this.ui.openModal('modal-movement');
  }

  resetMovementForm() {
    const form = document.getElementById('movement-form');
    if (form) form.reset();
    this.ui.clearFormErrors('movement-form');
    this.currentEditId = null;
    const dateInput = document.getElementById('movement-date');
    if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];
    const typeInput = document.getElementById('movement-type');
    if (typeInput) typeInput.value = this.type;
    this.populateItemSelect();
    document.getElementById('modal-movement-title').textContent = this.type === 'in' ? 'إضافة حركة إدخال' : 'إضافة حركة إخراج';
    document.getElementById('btn-save-movement').textContent = 'حفظ';
  }

  saveMovement() {
    const form = document.getElementById('movement-form');
    const values = this.ui.getFormValues('movement-form') || {};

    this.ui.clearFormErrors('movement-form');
    let isValid = true;

    if (!values.movementItem) {
      this.ui.showFormError('movementItem', 'يجب اختيار صنف');
      isValid = false;
    }
    if (!values.movementQuantity || parseInt(values.movementQuantity, 10) <= 0) {
      this.ui.showFormError('movementQuantity', 'الكمية يجب أن تكون أكبر من صفر');
      isValid = false;
    }

    if (!isValid) return;

    const item = this.dm.getItemById(values.movementItem);
    if (!item) {
      this.ui.showToast('الصنف المحدد غير موجود', 'danger');
      return;
    }

    // Validate stock for out movements
    if (this.type === 'out') {
      const currentQty = item.quantity;
      const requested = parseInt(values.movementQuantity, 10);
      // If editing, add back the old quantity first
      let availableQty = currentQty;
      if (this.currentEditId) {
        const oldMovement = this.dm.getMovements().find(m => m.id === this.currentEditId);
        if (oldMovement) availableQty += oldMovement.quantity;
      }
      if (requested > availableQty) {
        this.ui.showFormError('movementQuantity', `الكمية المتاحة فقط ${availableQty}`);
        isValid = false;
      }
    }

    if (!isValid) return;

    const movementData = {
      type: this.type,
      itemId: values.movementItem,
      itemName: item.name,
      quantity: values.movementQuantity,
      date: values.movementDate,
      reason: values.movementReason || ''
    };

    let result;
    if (this.currentEditId) {
      result = this.dm.updateItem(this.currentEditId, { ...item }); // placeholder - movements use separate storage
      // For simplicity in MVP, delete and recreate
      this.dm.deleteMovement(this.currentEditId);
      result = this.dm.addMovement(movementData);
      this.ui.showToast(result ? 'تم تعديل الحركة بنجاح' : 'فشل تعديل الحركة', result ? 'success' : 'danger');
    } else {
      result = this.dm.addMovement(movementData);
      this.ui.showToast(result ? 'تم إضافة الحركة بنجاح' : 'فشل إضافة الحركة', result ? 'success' : 'danger');
    }

    if (result) {
      this.ui.closeModal('modal-movement');
      this.render();
    }
  }

  deleteMovement(id) {
    if (!confirm('هل أنت متأكد من حذف هذه الحركة؟')) return;
    const success = this.dm.deleteMovement(id);
    this.ui.showToast(success ? 'تم حذف الحركة بنجاح' : 'فشل الحذف', success ? 'success' : 'danger');
    if (success) this.render();
  }
}

class ReportsPageController {
  constructor(dm, ui) {
    this.dm = dm;
    this.ui = ui;
    this.init();
  }

  init() {
    this.bindEvents();
    this.render();
  }

  bindEvents() {
    const exportBtn = document.getElementById('btn-export-report');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => this.exportReport());
    }

    const refreshBtn = document.getElementById('btn-refresh-report');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => this.render());
    }
  }

  render() {
    const items = this.dm.getItems();
    const stats = this.dm.getItemStats();
    const lowStock = this.dm.getLowStockItems();

    // Summary stats
    this.updateStat('stat-report-items', stats.total);
    this.updateStat('stat-report-low-stock', lowStock.length);
    this.updateStat('stat-report-qty', this.ui.formatNumber(stats.totalQuantity));
    this.updateStat('stat-report-value', this.ui.formatCurrency(stats.totalValue));

    // Items table
    const ui = this.ui;
    const tbody = items.map(item => {
      const isLowStock = item.quantity <= item.minStock;
      const statusBadge = isLowStock
        ? '<span class="badge badge-danger">مخزون منخفض</span>'
        : '<span class="badge badge-success">الحالة طبيعية</span>';
      return `
        <tr ${isLowStock ? 'style="background: var(--danger-light);"' : ''}>
          <td>${ui.escapeHtml(item.id)}</td>
          <td>${ui.escapeHtml(item.name)}</td>
          <td>${ui.escapeHtml(item.category)}</td>
          <td>${ui.formatNumber(item.quantity)} ${ui.escapeHtml(item.unit)}</td>
          <td>${ui.formatNumber(item.minStock)}</td>
          <td>${ui.formatCurrency(item.price)}</td>
          <td>${ui.formatCurrency(item.quantity * item.price)}</td>
          <td>${statusBadge}</td>
        </tr>
      `;
    }).join('');

    const container = document.getElementById('report-table-body');
    if (container) {
      container.innerHTML = tbody || `<tr><td colspan="8" class="empty-state"><div class="icon">📊</div><h3>لا توجد بيانات للتقرير</h3></td></tr>`;
    }

    this.renderChartData(items);
  }

  updateStat(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  renderChartData(items) {
    // Simple bar representation using CSS for category distribution
    const categoryCounts = {};
    items.forEach(item => {
      categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
    });

    const container = document.getElementById('category-distribution');
    if (!container) return;

    const maxCount = Math.max(...Object.values(categoryCounts), 1);
    const html = Object.entries(categoryCounts).map(([cat, count]) => {
      const percent = (count / maxCount) * 100;
      return `
        <div class="category-bar">
          <div class="cat-label">${ui_escape(cat)}</div>
          <div class="cat-bar-track">
            <div class="cat-bar-fill" style="width: ${percent}%"></div>
          </div>
          <div class="cat-value">${count}</div>
        </div>
      `;
    }).join('');

    container.innerHTML = html;
  }

  exportReport() {
    const items = this.dm.getItems();
    let csv = 'رقم الصنف,اسم الصنف,التصنيف,الكمية,الحد الأدنى,الوحدة,السعر,القيمة الإجمالية,الحالة\n';
    items.forEach(item => {
      const isLowStock = item.quantity <= item.minStock ? 'منخفض' : 'طبيعي';
      csv += `${item.id},"${item.name}","${item.category}",${item.quantity},${item.minStock},"${item.unit}",${item.price},${item.quantity * item.price},${isLowStock}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `تقرير_المستلزمات_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);

    this.ui.showToast('تم تصدير التقرير بنجاح', 'success');
  }
}

class StocktakePageController {
  constructor(dm, ui) {
    this.dm = dm;
    this.ui = ui;
    this.init();
  }

  init() {
    this.bindEvents();
    this.render();
  }

  bindEvents() {
    const addBtn = document.getElementById('btn-add-stocktake');
    if (addBtn) {
      addBtn.addEventListener('click', () => this.openAddModal());
    }

    const saveBtn = document.getElementById('btn-save-stocktake');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => this.saveStocktake());
    }

    const resetBtn = document.getElementById('btn-reset-stocktake');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => this.resetStocktakeForm());
    }

    const itemSelect = document.getElementById('stocktake-item');
    if (itemSelect) {
      itemSelect.addEventListener('change', (e) => {
        const item = this.dm.getItemById(e.target.value);
        const systemQty = document.getElementById('stocktake-system-qty');
        if (item && systemQty) systemQty.value = item.quantity;
      });
    }

    this.ui.setupModalClose('modal-stocktake');
  }

  render() {
    const stocktakes = this.dm.getStocktakes();
    const items = this.dm.getItems();

    // Summary
    const totalCount = stocktakes.length;
    const diffCount = stocktakes.filter(s => s.status === 'diff').length;

    const el1 = document.getElementById('stat-stocktake-total');
    if (el1) el1.textContent = this.ui.formatNumber(totalCount);

    const el2 = document.getElementById('stat-stocktake-diff');
    if (el2) el2.textContent = this.ui.formatNumber(diffCount);

    // Table
    const ui = this.ui;
    const dm = this.dm;
    const tbody = stocktakes.map(st => {
      const item = items.find(i => i.id === st.itemId);
      return `
        <tr>
          <td><strong>${ui.escapeHtml(st.id)}</strong></td>
          <td>${item ? ui.escapeHtml(item.name) : ui.escapeHtml(st.itemName)}</td>
          <td>${ui.formatNumber(st.systemQuantity)}</td>
          <td>${ui.formatNumber(st.countedQuantity)}</td>
          <td>${ui.formatNumber(Math.abs(st.countedQuantity - st.systemQuantity))}</td>
          <td>${ui.formatDate(st.date)}</td>
          <td>${ui.getStatusBadge(st.status)}</td>
          <td class="text-center">
            ${ui.renderActionButtons(
              'window.stocktakeController.editStocktake',
              'window.stocktakeController.deleteStocktake',
              st.id
            )}
          </td>
        </tr>
      `;
    }).join('');

    const container = document.getElementById('stocktake-table-body');
    if (container) {
      container.innerHTML = `
        <table>
          <thead>
            <tr>
              <th>رقم الجرد</th>
              <th>الصنف</th>
              <th>الكمية بالنظام</th>
              <th>الكمية المصرح بها</th>
              <th>الفرق</th>
              <th>التاريخ</th>
              <th>الحالة</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>${tbody || `<tr><td colspan="8" class="empty-state"><div class="icon">📋</div><h3>لا توجد سجلات جرد</h3></td></tr>`}</tbody>
        </table>
      `;
    }
  }

  populateItemSelect() {
    const select = document.getElementById('stocktake-item');
    if (!select) return;
    select.innerHTML = '<option value="">اختر صنفًا</option>';
    this.dm.getItems().forEach(item => {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = `${item.name} (النظام: ${item.quantity})`;
      select.appendChild(option);
    });
  }

  openAddModal() {
    this.currentEditId = null;
    const form = document.getElementById('stocktake-form');
    if (form) form.reset();
    this.ui.clearFormErrors('stocktake-form');

    const dateInput = document.getElementById('stocktake-date');
    if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];

    this.populateItemSelect();

    document.getElementById('modal-stocktake-title').textContent = 'إضافة سجل جرد جديد';
    document.getElementById('btn-save-stocktake').textContent = 'حفظ';
    this.ui.openModal('modal-stocktake');
  }

  editStocktake(id) {
    const st = this.dm.getStocktakes().find(s => s.id === id);
    if (!st) return;

    this.currentEditId = id;
    const form = document.getElementById('stocktake-form');
    form.stocktakeItem.value = st.itemId;
    form.stocktakeCounted.value = st.countedQuantity;
    form.stocktakeDate.value = st.date;
    form.stocktakeStatus.value = st.status;
    form.stocktakeNotes.value = st.notes;

    // Trigger change to populate system qty
    const event = new Event('change');
    form.stocktakeItem.dispatchEvent(event);

    this.ui.clearFormErrors('stocktake-form');
    document.getElementById('modal-stocktake-title').textContent = 'تعديل سجل الجرد';
    document.getElementById('btn-save-stocktake').textContent = 'تعديل';
    this.ui.openModal('modal-stocktake');
  }

  resetStocktakeForm() {
    const form = document.getElementById('stocktake-form');
    if (form) form.reset();
    this.ui.clearFormErrors('stocktake-form');
    this.currentEditId = null;
    const dateInput = document.getElementById('stocktake-date');
    if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];
    this.populateItemSelect();
    document.getElementById('modal-stocktake-title').textContent = 'إضافة سجل جرد جديد';
    document.getElementById('btn-save-stocktake').textContent = 'حفظ';
  }

  saveStocktake() {
    const form = document.getElementById('stocktake-form');
    const values = this.ui.getFormValues('stocktake-form');

    this.ui.clearFormErrors('stocktake-form');
    let isValid = true;

    if (!values.stocktakeItem) {
      this.ui.showFormError('stocktakeItem', 'يجب اختيار صنف');
      isValid = false;
    }
    if (!values.stocktakeCounted || parseInt(values.stocktakeCounted, 10) < 0) {
      this.ui.showFormError('stocktakeCounted', 'الكمية المصرح بها يجب أن تكون رقمًا صحيحًا');
      isValid = false;
    }

    if (!isValid) return;

    const item = this.dm.getItemById(values.stocktakeItem);
    if (!item) {
      this.ui.showToast('الصنف المحدد غير موجود', 'danger');
      return;
    }

    const counted = parseInt(values.stocktakeCounted, 10);
    const status = counted === item.quantity ? 'match' : 'diff';

    const stocktakeData = {
      itemId: values.stocktakeItem,
      itemName: item.name,
      countedQuantity: counted,
      systemQuantity: item.quantity,
      date: values.stocktakeDate,
      status: status,
      notes: values.stocktakeNotes || ''
    };

    let result;
    if (this.currentEditId) {
      this.dm.deleteStocktake(this.currentEditId);
      result = this.dm.addStocktake(stocktakeData);
      this.ui.showToast(result ? 'تم تعديل سجل الجرد بنجاح' : 'فشل التعديل', result ? 'success' : 'danger');
    } else {
      result = this.dm.addStocktake(stocktakeData);
      this.ui.showToast(result ? 'تم إضافة سجل الجرد بنجاح' : 'فشل الإضافة', result ? 'success' : 'danger');
    }

    if (result) {
      this.ui.closeModal('modal-stocktake');
      this.render();
    }
  }

  deleteStocktake(id) {
    if (!confirm('هل أنت متأكد من حذف سجل الجرد هذا؟')) return;
    const success = this.dm.deleteStocktake(id);
    this.ui.showToast(success ? 'تم الحذف بنجاح' : 'فشل الحذف', success ? 'success' : 'danger');
    if (success) this.render();
  }
}

// --------------------------------------------------------------------------
// Escape helper used by chart renderer
// --------------------------------------------------------------------------
function ui_escape(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// --------------------------------------------------------------------------
// Global Initialization (runs on DOM ready)
// --------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  const dm = new DataManager();
  const ui = new UIManager(dm);

  // Expose controllers globally for inline event handlers (HTML-first approach)
  // This keeps HTML simple while logic stays in classes
  if (document.getElementById('items-table-body')) {
    window.itemsController = new ItemsPageController(dm, ui);
  }
  if (document.getElementById('movements-table-body')) {
    window.movementsController = new MovementsPageController(dm, ui, document.body.dataset.type || 'in');
  }
  if (document.getElementById('report-table-body')) {
    window.reportsController = new ReportsPageController(dm, ui);
  }
  if (document.getElementById('stocktake-table-body')) {
    window.stocktakeController = new StocktakePageController(dm, ui);
  }
});

// Export for module-based usage (future Firebase/ESM migration)
window.MedicalInventory = { DataManager, UIManager, Storage };