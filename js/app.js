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
  settings: 'med_inv_settings',
  invoices: 'med_inv_invoices',
  requisitions: 'med_inv_requisitions'
};

// --------------------------------------------------------------------------
// Default Items (empty: start with no items)
// --------------------------------------------------------------------------
const DEFAULT_ITEMS = [];

const DEPARTMENTS = ['المستلزمات', 'المعامل', 'المطبوعات', 'المنظفات'];

const DEPARTMENT_KEYWORDS = {
  'المنظفات': ['منظف', 'مطهر', 'بيتادين', 'كلورهيكسيدين', 'كحول', 'ماء أكسجين', 'جافيل', 'ديتول', 'صابون', 'سائل غسيل', 'مسحوق', 'معقم أيدي', 'غسول'],
  'المعامل': ['معمل', 'تحاليل', 'تحليل', 'عينات', 'عينة', 'سحب دم', 'شرائط سكر', 'شرائط قياس السكر', 'شكاكات', 'كاشف', 'هيموجلوبين', 'مزرعة', 'جلوكوز', 'يوريا'],
  'المطبوعات': ['مطبوع', 'مطبوعات', 'طباعة', 'نموذج', 'استمارة', 'كراسة', 'دفتر', 'ملصقات', 'استيكر']
};

function classifyDepartment(name, category) {
  const text = String(name || '') + ' ' + String(category || '');
  for (const dept of ['المنظفات', 'المعامل', 'المطبوعات']) {
    if (DEPARTMENT_KEYWORDS[dept].some(k => text.includes(k))) return dept;
  }
  return 'المستلزمات';
}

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

    this.ensureDepartments();
    this.ensureMonthRollover();
  }

  ensureDepartments() {
    let changed = false;
    this.items.forEach(item => {
      if (!DEPARTMENTS.includes(item.department)) {
        item.department = classifyDepartment(item.name, item.category);
        changed = true;
      }
    });
    if (changed) Storage.write(STORAGE_KEYS.items, this.items);
  }

  getDepartment(item) {
    return item && DEPARTMENTS.includes(item.department) ? item.department : 'المستلزمات';
  }

  getItemsByDepartment(department) {
    if (!department || department === 'الكل') return this.items;
    return this.items.filter(item => this.getDepartment(item) === department);
  }

  /* --------------------- Items --------------------- */

  /**
   * At the start of a new month, move the previous month's closing balance
   * (opening + totalIn - totalOut) into the item's quantity as the new opening balance.
   * This runs once per month.
   */
  ensureMonthRollover() {
    const now = new Date();
    const currentMonthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

    if (this.settings.lastRolloverMonth === currentMonthKey) return;

    const prevMonthDate = new Date(now.getFullYear(), now.getMonth(), 0);
    const prevYear = prevMonthDate.getFullYear();
    const prevMonth = prevMonthDate.getMonth() + 1;

    this.items.forEach(item => {
      const prevTotalOut = this.getSavedRequisitionDispensedAmount(item.id, prevYear, prevMonth);

      // Invoice additions are counted all-time in the added column, so only outs roll into the opening balance
      const prevClosingBalance = (parseInt(item.quantity, 10) || 0) - prevTotalOut;

      item.quantity = prevClosingBalance;
      item.updatedAt = new Date().toISOString();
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
      category: itemData.category || 'عام',
      department: DEPARTMENTS.includes(itemData.department) ? itemData.department : classifyDepartment(itemData.name, itemData.category),
      unit: itemData.unit || 'قطعة',
      quantity: parseInt(itemData.quantity, 10) || 0,
      minStock: parseInt(itemData.minStock, 10) || 0,
      location: itemData.location || '',
      expiryDate: itemData.expiryDate || '',
      price: parseFloat(itemData.price) || 0,
      description: itemData.description || '',
      supplier: itemData.supplier || ''
    });
    this.items.push(item);
    AuditLog.log('create', 'item', item.id, `إضافة صنف: ${item.name}`);
    return item;
  }

  updateItem(id, itemData) {
    const existingItem = this.getItemById(id);
    const updated = Storage.update(STORAGE_KEYS.items, id, {
      name: itemData.name,
      category: itemData.category || 'عام',
      department: DEPARTMENTS.includes(itemData.department)
        ? itemData.department
        : (existingItem && DEPARTMENTS.includes(existingItem.department)
          ? existingItem.department
          : classifyDepartment(itemData.name || (existingItem && existingItem.name), itemData.category)),
      unit: itemData.unit || 'قطعة',
      quantity: parseInt(itemData.quantity, 10) || 0,
      minStock: parseInt(itemData.minStock, 10) || 0,
      location: itemData.location || '',
      expiryDate: itemData.expiryDate || '',
      price: parseFloat(itemData.price) || 0,
      description: itemData.description || '',
      supplier: itemData.supplier || ''
    });
    if (updated) {
      const index = this.items.findIndex(i => i.id === id);
      this.items[index] = updated;
    }
    AuditLog.log('update', 'item', id, `تعديل صنف: ${updated ? updated.name : id}`);
    return updated;
  }

  deleteItem(id) {
    const item = this.getItemById(id);
    const deleted = Storage.delete(STORAGE_KEYS.items, id);
    if (deleted) {
      this.items = this.items.filter(i => i.id !== id);
    }
    AuditLog.log('delete', 'item', id, `حذف صنف: ${item ? item.name : id}`);
    return deleted;
  }

  /**
   * Delete all items from the inventory
   * @returns {number} Count of deleted items
   */
  deleteAllItems() {
    const count = this.items.length;
    this.items.forEach(item => {
      AuditLog.log('delete', 'item', item.id, `مسح جماعي للصنف: ${item.name}`);
    });
    this.items = [];
    Storage.write(STORAGE_KEYS.items, []);
    AuditLog.log('delete', 'item', 'all', `مسح جميع الأصناف (${count} صنف)`);
    return count;
  }

  deleteItemsByDepartment(department) {
    if (!department || department === 'الكل') return this.deleteAllItems();
    const toDelete = this.items.filter(item => this.getDepartment(item) === department);
    const count = toDelete.length;
    if (count === 0) return 0;
    toDelete.forEach(item => {
      AuditLog.log('delete', 'item', item.id, `مسح جماعي للصنف: ${item.name} (قسم ${department})`);
    });
    this.items = this.items.filter(item => this.getDepartment(item) !== department);
    Storage.write(STORAGE_KEYS.items, this.items);
    AuditLog.log('delete', 'item', 'department:' + department, `مسح أصناف قسم ${department} (${count} صنف)`);
    return count;
  }

  /**
   * Import all 287 items from نموذج 2 مخازن حكومية catalog CSV
   * @returns {Array} Imported items
   */
  importGovernmentCatalog() {
    // First try to load from CSV file, fall back to embedded catalog
    try {
      const csvContent = this.loadGovernmentCatalogCSV();
      if (csvContent) {
        const imported = this.importItemsFromCSV(csvContent);
        // Update to set proper category for government catalog items
        imported.forEach(item => {
          item.category = 'مخازن حكومية';
          this.updateItem(item.id, { category: item.category });
        });
        AuditLog.log('import', 'item', 'all', `استيراد ${imported.length} صنف من كتل المخازن الحكومية من ملف CSV`);
        return imported;
      }
    } catch (e) {
      console.error('Error loading government catalog CSV:', e);
    }

    // Fallback: import from embedded catalog data
    return this.importGovernmentCatalogFromData();
  }

  /**
   * Load government catalog CSV content (287 items)
   * @returns {string|null} CSV content or null if file not found
   */
  loadGovernmentCatalogCSV() {
    // This would be implemented when loading from actual CSV file
    // For now, return null to trigger embedded catalog fallback
    return null;
  }

  /**
   * Import from embedded government catalog data (all 287 items)
   * @returns {Array} Imported items
   */
  importGovernmentCatalogFromData() {
    const catalog = [
      { name: "سرنجة طبية 1 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 1)" },
      { name: "سرنجة طبية 3 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 2)" },
      { name: "سرنجة طبية 5 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 3)" },
      { name: "سرنجة طبية 10 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 4)" },
      { name: "سرنجة طبية 20 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 5)" },
      { name: "سرنجة طبية 50 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 6)" },
      { name: "سرنجة أنسولين", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 7)" },
      { name: "كانيولا وريدية مقاس 14", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 8)" },
      { name: "كانيولا وريدية مقاس 16", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 9)" },
      { name: "كانيولا وريدية مقاس 18", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 10)" },
      { name: "كانيولا وريدية مقاس 20", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 11)" },
      { name: "كانيولا وريدية مقاس 22", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 12)" },
      { name: "كانيولا وريدية مقاس 24", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 13)" },
      { name: "كانيولا وريدية مقاس 26", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 14)" },
      { name: "جهاز إعطاء محاليل عادي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 15)" },
      { name: "جهاز إعطاء محاليل أطفال", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 16)" },
      { name: "جهاز نقل دم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 17)" },
      { name: "وصلة ثلاثية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 18)" },
      { name: "وصلة إطالة وريدية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 19)" },
      { name: "بلاستر تثبيت كانيولا", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 20)" },
      { name: "سكالب فين / فراشة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 21)" },
      { name: "سنون سرنجات منفصلة", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 22)" },
      { name: "تورنيكيت / رباط ضاغط", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 23)" },
      { name: "شاش طبي رول", category: "مخازن حكومية", unit: "رول", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 24)" },
      { name: "شاش طبي مقصوص مربعات معقم", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 25)" },
      { name: "شاش طبي مقصوص مربعات غير معقم", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 26)" },
      { name: "شاش فازلين", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 27)" },
      { name: "قطن طبي رول", category: "مخازن حكومية", unit: "لفة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 28)" },
      { name: "كرات قطن طبي", category: "مخازن حكومية", unit: "كيس", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 29)" },
      { name: "رباط شاش 5 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 30)" },
      { name: "رباط شاش 10 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 31)" },
      { name: "رباط شاش 15 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 32)" },
      { name: "رباط شاش 20 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 33)" },
      { name: "رباط ضاغط 5 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 34)" },
      { name: "رباط ضاغط 7.5 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 35)" },
      { name: "رباط ضاغط 10 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 36)" },
      { name: "رباط ضاغط 15 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 37)" },
      { name: "رباط ضاغط 20 سم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 38)" },
      { name: "بلاستر طبي قماش", category: "مخازن حكومية", unit: "بكرة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 39)" },
      { name: "بلاستر طبي ورقي", category: "مخازن حكومية", unit: "بكرة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 40)" },
      { name: "بلاستر طبي سيلك / ضد الماء", category: "مخازن حكومية", unit: "بكرة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 41)" },
      { name: "ضمادة لاصقة معقمة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 42)" },
      { name: "بلاستر جروح جاهز", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 43)" },
      { name: "غيارات متقدمة للجروح", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 44)" },
      { name: "خيوط جراحية قابلة للامتصاص", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 45)" },
      { name: "خيوط جراحية غير قابلة للامتصاص", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 46)" },
      { name: "دباسة جراحية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 47)" },
      { name: "نازع دبابيس جراحية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 48)" },
      { name: "قفازات فحص لاتكس/نيتريل مقاس", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 49)" },
      { name: "قفازات فحص لاتكس/نيتريل مقاس", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 50)" },
      { name: "قفازات فحص لاتكس/نيتريل مقاس", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 51)" },
      { name: "قفازات جراحية معقمة مقاس 6 / 6.5", category: "مخازن حكومية", unit: "زوج", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 52)" },
      { name: "قفازات جراحية معقمة مقاس 7 / 7.5", category: "مخازن حكومية", unit: "زوج", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 53)" },
      { name: "قفازات جراحية معقمة مقاس 8 / 8.5", category: "مخازن حكومية", unit: "زوج", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 54)" },
      { name: "كمامات طبية 3 طبقات", category: "مخازن حكومية", unit: "علبة (50 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 55)" },
      { name: "كمامات تنفس عالية الكفاءة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 56)" },
      { name: "أغطية رأس", category: "مخازن حكومية", unit: "كيس (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 57)" },
      { name: "أغطية أحذية", category: "مخازن حكومية", unit: "كيس (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 58)" },
      { name: "جاون طبي / مريلة عزل", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 59)" },
      { name: "مريلة بلاستيك", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 60)" },
      { name: "واقي وجه / نظارة واقية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 61)" },
      { name: "صندوق تخلص من النفايات الحادة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 62)" },
      { name: "أكياس نفايات طبية حمراء", category: "مخازن حكومية", unit: "كيلو / رول", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 63)" },
      { name: "أكياس نفايات طبية سوداء", category: "مخازن حكومية", unit: "كيلو / رول", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 64)" },
      { name: "كحول إيثيلي 70%", category: "مخازن حكومية", unit: "لتر", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 65)" },
      { name: "مسحات كحولية", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 66)" },
      { name: "بيتادين غسول 7.5%", category: "مخازن حكومية", unit: "زجاجة / لتر", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 67)" },
      { name: "بيتادين مس 10%", category: "مخازن حكومية", unit: "زجاجة / لتر", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 68)" },
      { name: "كلورهيكسيدين محلول", category: "مخازن حكومية", unit: "زجاجة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 69)" },
      { name: "ماء أكسجين", category: "مخازن حكومية", unit: "زجاجة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 70)" },
      { name: "معقم أيدي كحولي", category: "مخازن حكومية", unit: "زجاجة / لتر", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 71)" },
      { name: "مطهرات أسطح وأرضيات طبية", category: "مخازن حكومية", unit: "جالون", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 72)" },
      { name: "قسطرة بولية فولي لاتكس/سيليكون", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 73)" },
      { name: "كيس جمع بول عادي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 74)" },
      { name: "كيس جمع بول بمقياس", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 75)" },
      { name: "قسطرة شفط", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 76)" },
      { name: "أنبوبة تغذية أنفية معدية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 77)" },
      { name: "أنبوبة حنجرية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 78)" },
      { name: "ماسك أكسجين عادي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 79)" },
      { name: "ماسك نيبولايزر", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 80)" },
      { name: "ماسك أكسجين ريزيرفوار", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 81)" },
      { name: "وصلة أنف أكسجين كبار/أطفال", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 82)" },
      { name: "ممر هوائي فموي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 83)" },
      { name: "كيس تنفس يدوي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 84)" },
      { name: "فلتر تنفس صناعي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 85)" },
      { name: "مشارط جراحية", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 86)" },
      { name: "حامل مشرط جراحي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 87)" },
      { name: "درنقة جراحية ريديفاك / بنروز", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 88)" },
      { name: "جبس طبي", category: "مخازن حكومية", unit: "لفة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 89)" },
      { name: "رباط فايبر جلاس", category: "مخازن حكومية", unit: "لفة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 90)" },
      { name: "بطانة تحت الجبس", category: "مخازن حكومية", unit: "لفة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 91)" },
      { name: "حامل ذراع / رقبة طبية / دعامات مفاصل", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 92)" },
      { name: "أنابيب سحب دم", category: "مخازن حكومية", unit: "باكت (100 أنبوبة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 93)" },
      { name: "أنابيب سحب دم صوديوم سترات", category: "مخازن حكومية", unit: "باكت (100 أنبوبة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 94)" },
      { name: "أنابيب سحب دم هيبارين", category: "مخازن حكومية", unit: "باكت (100 أنبوبة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 95)" },
      { name: "أنابيب سحب دم جل/سيروم", category: "مخازن حكومية", unit: "باكت (100 أنبوبة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 96)" },
      { name: "أنابيب سحب دم سادة", category: "مخازن حكومية", unit: "باكت (100 أنبوبة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 97)" },
      { name: "إبر سحب دم وهولدر", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 98)" },
      { name: "شرائط قياس السكر", category: "مخازن حكومية", unit: "علبة (50 شريط)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 99)" },
      { name: "شكاكات سكر", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 100)" },
      { name: "علب عينات", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 101)" },
      { name: "خافض لسان خشبي", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 102)" },
      { name: "جل سونار / جل رسم قلب", category: "مخازن حكومية", unit: "زجاجة / جالون", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 103)" },
      { name: "ألكترودات رسم قلب", category: "مخازن حكومية", unit: "كيس (50 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 104)" },
      { name: "أوراق طباعة رسم قلب / تخطيط", category: "مخازن حكومية", unit: "بكرة / باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 105)" },
      { name: "أغطية ترمومتر", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 106)" },
      { name: "قسطرة وريدية مركزية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 107)" },
      { name: "قسطرة شريانية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 108)" },
      { name: "مستشعر أكسجين كبار/أطفال", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 109)" },
      { name: "أنبوب صدر مقاسات مختلفة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 110)" },
      { name: "جهاز تفريغ صدر", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 111)" },
      { name: "كمامة تنفس صناعي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 112)" },
      { name: "وصلة جهاز تنفس صناعي", category: "مخازن حكومية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 113)" },
      { name: "أنبوب حنجري مزدوج", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 114)" },
      { name: "ماسك حنجري", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 115)" },
      { name: "جهاز تدفئة مريض", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 116)" },
      { name: "منظم أكسجين", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 117)" },
      { name: "برطمان شفاط سوائل", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 118)" },
      { name: "أنابيب شفاط سوائل", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 119)" },
      { name: "بلاسترات صدمات كهربائية", category: "مخازن حكومية", unit: "زوج", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 120)" },
      { name: "كف قياس ضغط دم كبار/أطفال", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 121)" },
      { name: "إبر بزل قطني", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 122)" },
      { name: "طقم تخدير فوق الجافية", category: "مخازن حكومية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 123)" },
      { name: "حاقن محاليل آلي / سرنجة بومب", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 124)" },
      { name: "مشبك سرة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 125)" },
      { name: "قسطرة سرة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 126)" },
      { name: "منظار مهبلي بلاستيك معقم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 127)" },
      { name: "فوط صحية طبية بعد الولادة", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 128)" },
      { name: "حفاضات أطفال / كبار", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 129)" },
      { name: "مفارش سرير ضد التسرب", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 130)" },
      { name: "شريط قياس محيط رأس/طول الطفل", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 131)" },
      { name: "نظارة حماية للعلاج الضوئي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 132)" },
      { name: "سرنجة تغذية أطفال", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 133)" },
      { name: "أنبوبة تغذية معدية أطفال", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 134)" },
      { name: "علب فحص مسحة عنق الرحم", category: "مخازن حكومية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 135)" },
      { name: "فلتر غسيل كلوي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 136)" },
      { name: "خطوط دم غسيل كلوي", category: "مخازن حكومية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 137)" },
      { name: "إبر فيستولا للغسيل الكلوي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 138)" },
      { name: "جالون محلول غسيل كلوي", category: "مخازن حكومية", unit: "جالون", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 139)" },
      { name: "قسطرة غسيل كلوي مؤقتة/دائمة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 140)" },
      { name: "قسطرة حالب", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 141)" },
      { name: "طقم منظار مسالك", category: "مخازن حكومية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 142)" },
      { name: "جل مخدر موضعي للقساطر", category: "مخازن حكومية", unit: "أنبوبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 143)" },
      { name: "أكياس تعقيم بالبخار/البلازما", category: "مخازن حكومية", unit: "رول", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 144)" },
      { name: "مؤشرات تعقيم كيميائية وبيولوجية", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 145)" },
      { name: "شريط أوتوكلاف", category: "مخازن حكومية", unit: "بكرة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 146)" },
      { name: "ملاءات وفرش عمليات معقمة", category: "مخازن حكومية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 147)" },
      { name: "قلم كي جراحي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 148)" },
      { name: "لوح إرجاع كي جراحي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 149)" },
      { name: "شاش بطن عمليات", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 150)" },
      { name: "ماص نزيف جراحي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 151)" },
      { name: "منظار أسنان ومرايا فحص أحادية الاستخدام", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 152)" },
      { name: "شاش وقطن رول للأسنان", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 153)" },
      { name: "ماص لعاب للأسنان", category: "مخازن حكومية", unit: "كيس (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 154)" },
      { name: "إبر بنج أسنان", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 155)" },
      { name: "غسول عين وملح فسيولوجي", category: "مخازن حكومية", unit: "زجاجة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 156)" },
      { name: "ضمادة عين معقمة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 157)" },
      { name: "حشو أنف", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 158)" },
      { name: "أقماع مناظير أذن أحادية الاستخدام", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 159)" },
      { name: "محاليل وريدية", category: "مخازن حكومية", unit: "زجاجة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 160)" },
      { name: "ماء مقطر للحقن", category: "مخازن حكومية", unit: "أمبول / زجاجة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 161)" },
      { name: "أساور تعريف المرضى", category: "مخازن حكومية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 162)" },
      { name: "ترمومتر زئبقي أو ديجيتال", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 163)" },
      { name: "خافض لسان بلاستيك / أعواد قطن معقمة", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 164)" },
      { name: "مفارش فحص ورقية", category: "مخازن حكومية", unit: "رول", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 165)" },
      { name: "كحول جراحي / جل معقم بغطاء ضاغط", category: "مخازن حكومية", unit: "زجاجة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 166)" },
      { name: "كمادات باردة وساخنة طبية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 167)" },
      { name: "صبغات أشعة مقطعية ورنين", category: "مخازن حكومية", unit: "زجاجة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 168)" },
      { name: "سرنجة حاقن صبغة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 169)" },
      { name: "أغطية بروب سونار معقمة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 170)" },
      { name: "أفلام أشعة سينية / ديجيتال", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 171)" },
      { name: "واقي رصاص للمريض / الفني", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 172)" },
      { name: "حافظات أفلام ومشابك أشعة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 173)" },
      { name: "شرائح ومسامير عظام تيتانيوم/ستانلس", category: "مخازن حكومية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 174)" },
      { name: "مسمار نخاعي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 175)" },
      { name: "مثبت خارجي للكسور", category: "مخازن حكومية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 176)" },
      { name: "ضمادة كاحل / معصم / كوع مطاطية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 177)" },
      { name: "حزام فتق سري / أربي", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 178)" },
      { name: "حزام تثبيت أضلاع / صدر", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 179)" },
      { name: "شريط لاصق رياضي وعلاجي", category: "مخازن حكومية", unit: "بكرة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 180)" },
      { name: "عكاز طبي / مشاية ألمنيوم", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 181)" },
      { name: "قطب تحفيز كهربائي للعلاج الطبيعي", category: "مخازن حكومية", unit: "زوج", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 182)" },
      { name: "عدسات داخل العين", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 183)" },
      { name: "خيوط جراحية دقيقة للعيون", category: "مخازن حكومية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 184)" },
      { name: "محلول متوازن للعيون", category: "مخازن حكومية", unit: "زجاجة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 185)" },
      { name: "أنابيب تهوية أذن", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 186)" },
      { name: "أسفنجة جراحية للأنف والأذن", category: "مخازن حكومية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 187)" },
      { name: "بلاسترات تثبيت أنف بعد الجراحة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 188)" },
      { name: "قسطرة قلبية تشخيصية / علاجية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 189)" },
      { name: "دعامة قلبية دوائية / معدنية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 190)" },
      { name: "سلك مرشد للقسطرة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 191)" },
      { name: "بالون توسيع شرايين", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 192)" },
      { name: "صمام إدخال قسطرة", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 193)" },
      { name: "مضخة نفخ بالون", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 194)" },
      { name: "جوارب ضاغطة لمنع الجلطات", category: "مخازن حكومية", unit: "زوج", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 195)" },
      { name: "تروكار منظار بطن", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 196)" },
      { name: "كليبسات تيتانيوم للمناظير", category: "مخازن حكومية", unit: "خرطوشة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 197)" },
      { name: "دباسة مناظير خطية", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 198)" },
      { name: "كيس استخراج عينات منظار", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 199)" },
      { name: "فرشاة تنظيف مناظير", category: "مخازن حكومية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكومية (كود 200)" },
      { name: "أكياس دم مفردة / مزدوجة / ثلاثية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 201)" },
      { name: "شرائح ميكروسكوب زجاجية", category: "مخازن حكامية", unit: "علبة (50 شريحة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 202)" },
      { name: "أغطية شرائح ميكروسكوب", category: "مخازن حكامية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 203)" },
      { name: "ماصات بلاستيك / تيبسات مايكروبيبت", category: "مخازن حكامية", unit: "كيس (1000 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 204)" },
      { name: "أطباق بتري للزراعة البكتيرية", category: "مخازن حكامية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 205)" },
      { name: "مسحات مزرعة معقمة مع وسط ناقل", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 206)" },
      { name: "أنابيب طرد مركزي", category: "مخازن حكامية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 207)" },
      { name: "كواشف فصائل الدم", category: "مخازن حكامية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 208)" },
      { name: "شرائط تحليل بول", category: "مخازن حكامية", unit: "علبة (100 شريط)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 209)" },
      { name: "كروت اختبار سريع (حمل، فيروسات، كوفيد، تروبونين)", category: "مخازن حكامية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 210)" },
      { name: "كريم سلفاديازين الفضة للحروق", category: "مخازن حكامية", unit: "أنبوبة / برطمان", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 211)" },
      { name: "ضمادات حروق مبردة / هيدروجل", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 212)" },
      { name: "شاش مشبع بالبارافين", category: "مخازن حكامية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 213)" },
      { name: "مشارط جلدية وأداة أخذ خزعة", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 214)" },
      { name: "وعاء تبول / نونية مريض", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 215)" },
      { name: "حوض قيء بلاستيك أحادي الاستخدام", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 216)" },
      { name: "قشارة / ماكينة حلاقة طبية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 217)" },
      { name: "مناديل مبللة طبية للتنظيف", category: "مخازن حكامية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 218)" },
      { name: "أغطية وسائد وملاءات سرير أحادية الاستخدام", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 219)" },
      { name: "كيس ماء ساخن / بارد", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 220)" },
      { name: "فرشاة تنظيف أيدي جراحية بالبيتادين أو الكلورهيكسيدين", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 221)" },
      { name: "أربطة تعريف أنابيب ومحاليل", category: "مخازن حكامية", unit: "رول", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 222)" },
      { name: "مقص تمريض / مقص إزالة غرز", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 223)" },
      { name: "سرنجة ري وتنظيف أذن أو مثانة", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 224)" },
      { name: "كمامة أطفال / رضع للنيبولايزر", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 225)" },
      { name: "جهاز قياس تدفق الزفير", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 226)" },
      { name: "قسطرة تصريف سائل نخاعي", category: "مخازن حكامية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 227)" },
      { name: "صمام تحويل سائل نخاعي", category: "مخازن حكامية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 228)" },
      { name: "شمع عظام جراحي", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 229)" },
      { name: "رقعة جافية صناعية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 230)" },
      { name: "غراء جراحي نسيجي", category: "مخازن حكامية", unit: "أمبول / طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 231)" },
      { name: "مسامير وأعمدة تثبيت فقرات", category: "مخازن حكامية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 232)" },
      { name: "قفص بين فقري", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 233)" },
      { name: "أسمنت عظام طبي", category: "مخازن حكامية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 234)" },
      { name: "صمام قلب صناعي ميكانيكي / حيوي", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 235)" },
      { name: "رقع تامور / أوعية دموية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 236)" },
      { name: "موصلات قلب صناعي / أوكسجينيتور", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 237)" },
      { name: "سلك منظم ضربات قلب مؤقت", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 238)" },
      { name: "جهاز تنظيم ضربات قلب", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 239)" },
      { name: "مشارط/أسلاك قطع عظمة القص", category: "مخازن حكامية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 240)" },
      { name: "موسع أنسجة", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 241)" },
      { name: "شبكة جراحية لترميم الفتق", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 242)" },
      { name: "شبكة جراحية مزدوجة الوجه", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 243)" },
      { name: "أربطة ضغط سيليكون للندبات", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 244)" },
      { name: "جهاز علاج الجروح بالضغط السلبي", category: "مخازن حكامية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 245)" },
      { name: "برطمان تجميع سوائل جهاز الضغط السلبي", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 246)" },
      { name: "طقم فغرة معدة بالمنظار", category: "مخازن حكامية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 247)" },
      { name: "كيس تغذية معوية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 248)" },
      { name: "وصلة مضخة تغذية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 249)" },
      { name: "قسطرة إخراج غازات / شرجية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 250)" },
      { name: "كيس فغرة قولونية / مئوية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 251)" },
      { name: "قاعدة كيس فغرة قولونية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 252)" },
      { name: "معجون وحلقات تثبيت أكياس الفغرة", category: "مخازن حكامية", unit: "أنبوبة / علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 253)" },
      { name: "كيس حقنة شرجية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 254)" },
      { name: "سلك توجيه أنبوب حنجري", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 255)" },
      { name: "شفرات منظار حنجري أحادية الاستخدام", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 256)" },
      { name: "دائرة تخدير مغلقة", category: "مخازن حكامية", unit: "طقم", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 257)" },
      { name: "كيس تخدير / ريزيرفوار", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 258)" },
      { name: "جهاز شفط مخاط / فم", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 259)" },
      { name: "صودا لايم لامتصاص ثاني أكسيد الكربون", category: "مخازن حكامية", unit: "جالون / عبوة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 260)" },
      { name: "وصلة قياس ثاني أكسيد الكربون", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 261)" },
      { name: "مجس حرارة للمريض", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 262)" },
      { name: "جبيرة عنق قابلة للتعديل", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 263)" },
      { name: "جبائر هوائية / قابلة للتشكيل للكسور", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 264)" },
      { name: "بطانية طوارئ حرارية", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 265)" },
      { name: "تورنيكيت طوارئ للنزيف الحاد", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 266)" },
      { name: "ضمادة ضغط طوارئ", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 267)" },
      { name: "شاش مرقئ للنزيف الحاد", category: "مخازن حكامية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 268)" },
      { name: "أكياس تقيؤ أحادية الاستخدام", category: "مخازن حكامية", unit: "رول / باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 269)" },
      { name: "فوط تنظيف وتطهير أسطح", category: "مخازن حكامية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 270)" },
      { name: "محلول إنزيمي لتنظيف الآلات الجراحية", category: "مخازن حكامية", unit: "جالون", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 271)" },
      { name: "محلول تعقيم بارد للآلات والمناظير", category: "مخازن حكامية", unit: "جالون", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 272)" },
      { name: "مؤشر تعقيم بوي ديكل", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 273)" },
      { name: "حاوية تجميع آلات جراحية ملوثة", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 274)" },
      { name: "أغطية أحذية ضد الانزلاق", category: "مخازن حكامية", unit: "زوج", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 275)" },
      { name: "قفازات فحص طويلة حتى الكوع", category: "مخازن حكامية", unit: "علبة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 276)" },
      { name: "قلم ضوئي للفحص الطبي", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 277)" },
      { name: "شريط قياس طول ومحيط", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 278)" },
      { name: "ورق طباعة سونار حراري", category: "مخازن حكامية", unit: "رول", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 279)" },
      { name: "سدادات أذن للفحص أو الراحة", category: "مخازن حكامية", unit: "زوج", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 280)" },
      { name: "أكواب دواء بلاستيك مدرجة", category: "مخازن حكامية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 281)" },
      { name: "ملاعق / قطارات دواء للأطفال", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 282)" },
      { name: "حقنة إنسولين بأقلام / سنون قلم إنسولين", category: "مخازن حكامية", unit: "علبة (100 قطعة)", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 283)" },
      { name: "علب حفظ حبوب الدواء", category: "مخازن حكامية", unit: "قطعة", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 284)" },
      { name: "ملصقات تحذير طبي / حساسية", category: "مخازن حكامية", unit: "رول", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 285)" },
      { name: "أغطية فحص قوالب الأسنان / التمريض", category: "مخازن حكامية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 286)" },
      { name: "أغطية فحص قوالب الأسنان / التمريض", category: "مخازن حكامية", unit: "باكت", quantity: 0, minStock: 0, location: "", expiryDate: "", price: 0, description: "من نموذج 2 مخازن حكامية (كود 287)" },
    ];
    const imported = [];
    catalog.forEach(cat => {
      const item = this.addItem({
        name: cat.name,
        category: cat.category,
        unit: cat.unit,
        quantity: cat.quantity,
        minStock: cat.minStock,
        location: cat.location,
        expiryDate: cat.expiryDate,
        price: cat.price,
        description: cat.description
      });
      imported.push(item);
    });

    AuditLog.log('import', 'item', 'all', `استيراد ${imported.length} صنف من نموذج 2 مخازن حكومية`);
    return imported;
  }

  /**
   * Import items from CSV text (Arabic headers: اسم الصنف, الوحدة)
   * @param {string} csvText - Raw CSV text
   * @returns {Array} Imported items
   */
  importItemsFromCSV(csvText, departmentOverride) {
    const overrideDepartment = DEPARTMENTS.includes(departmentOverride) ? departmentOverride : null;
    const cleanText = csvText.replace(/^\uFEFF/, '');
    const lines = cleanText.split(/\r?\n/).filter(l => l.trim());
    if (lines.length === 0) return [];

    function parseCSVLine(line) {
      const out = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQuotes) {
          if (ch === '"') {
            if (line[i + 1] === '"') { cur += '"'; i++; } else { inQuotes = false; }
          } else { cur += ch; }
        } else if (ch === '"' && cur === '') {
          inQuotes = true;
        } else if (ch === ',') {
          out.push(cur); cur = '';
        } else { cur += ch; }
      }
      out.push(cur);
      return out.map(c => c.trim());
    }

    function toLatinDigits(value) {
      return String(value)
        .replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
        .replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
    }

    function normalizeName(value) {
      return toLatinDigits(value).replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function parseQty(value) {
      if (value === undefined || value === null) return 0;
      const cleaned = toLatinDigits(value).replace(/[,٬\s]/g, '');
      const num = parseInt(cleaned, 10);
      return isNaN(num) ? 0 : num;
    }

    const headers = parseCSVLine(lines[0]).map(h => h.replace(/"/g, '').trim());
    const nameIdx = headers.indexOf('اسم الصنف');
    const unitIdx = headers.indexOf('الوحدة');
    const deptAliases = ['القسم', 'القائمة', 'department'];
    let deptIdx = -1;
    for (const alias of deptAliases) {
      const idx = headers.indexOf(alias);
      if (idx !== -1) { deptIdx = idx; break; }
    }
    const balanceAliases = ['الرصيد في نهاية الشهر', 'رصيد بداية الشهر', 'الرصيد', 'الكمية', 'quantity'];
    let balanceIdx = -1;
    for (const alias of balanceAliases) {
      const idx = headers.indexOf(alias);
      if (idx !== -1) { balanceIdx = idx; break; }
    }

    if (nameIdx === -1) {
      throw new Error('عمود "اسم الصنف" غير موجود في ملف CSV');
    }

    const byNormalizedName = new Map();
    this.items.forEach(item => { byNormalizedName.set(normalizeName(item.name), item); });

    const imported = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCSVLine(lines[i]);
      const name = cols[nameIdx];
      if (!name) continue;

      const unit = unitIdx !== -1 && cols[unitIdx] ? cols[unitIdx] : 'قطعة';
      const quantity = balanceIdx !== -1 ? parseQty(cols[balanceIdx]) : 0;

      const csvDepartment = deptIdx !== -1 && DEPARTMENTS.includes(cols[deptIdx]) ? cols[deptIdx] : null;
      const existing = byNormalizedName.get(normalizeName(name));
      if (existing) {
        const updated = Storage.update(STORAGE_KEYS.items, existing.id, {
          quantity: quantity,
          department: csvDepartment || overrideDepartment || (DEPARTMENTS.includes(existing.department) ? existing.department : classifyDepartment(name))
        });
        if (updated) {
          const index = this.items.findIndex(item => item.id === existing.id);
          if (index !== -1) this.items[index] = updated;
          imported.push(updated);
        }
        continue;
      }

      const item = Storage.create(STORAGE_KEYS.items, {
        name: name,
        category: 'عام',
        department: csvDepartment || overrideDepartment || classifyDepartment(name),
        unit: unit,
        supplier: 'مستورد من CSV',
        location: '',
        minStock: 5,
        quantity: quantity,
        expiryDate: '',
        price: 0,
        description: 'مستورد من ملف CSV'
      });
      this.items.push(item);
      byNormalizedName.set(normalizeName(name), item);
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
      item.location.toLowerCase().includes(q) ||
      this.getDepartment(item).includes(q) ||
      classifyDepartment(item.name, item.category).includes(q)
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

  // Sum of field 7 (الكمية المنصرفة) for an item across saved page‑2 supplier invoices.
  // No year/month = all saved invoices; with year+month = that month only (monthly reports).
  getSavedInvoiceAddedAmount(itemId, year, month) {
    let total = 0;
    this.getInvoices().forEach(inv => {
      if (year !== undefined && month !== undefined) {
        const d = this._invoiceDate(inv);
        if (!d || d.getFullYear() !== year || d.getMonth() + 1 !== month) return;
      }
      (inv.items || []).forEach(it => {
        if (it.itemId === itemId) total += parseInt(it.quantity, 10) || 0;
      });
    });
    return total;
  }

  // Sum of المنصرف (dispensed) for an item across saved page‑3 requisitions in the given month (default: current month)
  getSavedRequisitionDispensedAmount(itemId, year, month) {
    const now = new Date();
    const y = year === undefined ? now.getFullYear() : year;
    const m = month === undefined ? now.getMonth() + 1 : month;
    const item = this.getItemById(itemId);
    let total = 0;
    let requisitions = [];
    try { requisitions = Storage.read(STORAGE_KEYS.requisitions, []); } catch (e) { requisitions = []; }
    requisitions.forEach(req => {
      const ym = this._requisitionYearMonth(req);
      if (!ym || ym.y !== y || ym.mo !== m) return;
      (req.rows || []).forEach(row => {
        if (row.itemId === itemId || (item && row.name === item.name)) {
          total += parseInt(row.dispensed, 10) || 0;
        }
      });
    });
    return total;
  }

  _requisitionYearMonth(req) {
    if (req.date && req.date.year && req.date.month) {
      return { y: parseInt(req.date.year, 10), mo: parseInt(req.date.month, 10) };
    }
    const m = String(req.dateDisplay || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return { y: +m[3], mo: +m[2] };
    const d = new Date(req.createdAt || '');
    return isNaN(d) ? null : { y: d.getFullYear(), mo: d.getMonth() + 1 };
  }

  _invoiceDate(inv) {
    const raw = String(inv.date || inv.requestDate || inv.createdAt || '')
      .replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
      .replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
      .trim();
    if (!raw) return null;
    let m = raw.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
    const d = new Date(raw);
    if (!isNaN(d)) return d;
    const c = new Date(inv.createdAt || '');
    return isNaN(c) ? null : c;
  }

  /**
   * Get total quantity removed (movement type 'out') for an item during the current month
   * @param {string} itemId
   * @returns {number}
   */
  getMonthlyOutAmount(itemId) {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    return this.movements
      .filter(m => m.itemId === itemId && m.type === 'out')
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
      reason: movementData.reason, // رقم الإذن
      writeOffNumber: movementData.writeOffNumber || '', // رقم الشطب
      user: movementData.user || 'المسؤول النظام'
    });
    this.movements.push(movement);
    AuditLog.log('create', 'movement', movement.id, `حركة ${movement.type} للصنف ${movement.itemName} - الكمية: ${movement.quantity}`);

    return movement;
  }

  /**
   * @param {string} itemId
   * @param {number} year
   * @param {number} month (1-12)
   * @returns {Array}
   */
  getMovementsByItemAndMonth(itemId, year, month) {
    return this.movements.filter(m => {
      if (m.itemId !== itemId) return false;
      const d = new Date(m.date);
      return d.getFullYear() === year && d.getMonth() + 1 === month;
    });
  }

  /**
   * Get monthly summary for an item
   * @param {string} itemId
   * @param {number} year
   * @param {number} month (1-12)
   * @returns {Object} {openingBalance, totalIn, totalOut, closingBalance, movements}
   */
  getMonthlySummary(itemId, year, month) {
    const item = this.getItemById(itemId);
    if (!item) return null;

    const movements = this.getMovementsByItemAndMonth(itemId, year, month);

    // Opening balance = item.quantity (stored as the opening balance for this month)
    const openingBalance = parseInt(item.quantity, 10) || 0;

    const totalIn = this.getSavedInvoiceAddedAmount(itemId, year, month);

    const totalOut = this.getSavedRequisitionDispensedAmount(itemId, year, month);

    const closingBalance = openingBalance + totalIn - totalOut;

    return {
      item,
      openingBalance,
      totalIn,
      totalOut,
      closingBalance,
      movements
    };
  }

  deleteMovement(id) {
    const movement = this.movements.find(m => m.id === id);
    const deleted = Storage.delete(STORAGE_KEYS.movements, id);
    if (deleted) {
      this.movements = this.movements.filter(m => m.id !== id);
    }
    AuditLog.log('delete', 'movement', id, `حذف حركة ${movement ? movement.type : ''} للصنف ${movement ? movement.itemName : id}`);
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
    AuditLog.log('create', 'stocktake', stocktake.id, `جرد للصنف ${stocktake.itemName} - الحالات: ${stocktake.status}`);
    return stocktake;
  }

  deleteStocktake(id) {
    const st = this.stocktakes.find(s => s.id === id);
    const deleted = Storage.delete(STORAGE_KEYS.stocktakes, id);
    if (deleted) {
      this.stocktakes = this.stocktakes.filter(s => s.id !== id);
    }
    AuditLog.log('delete', 'stocktake', id, `حذف سجل جرد للصنف ${st ? st.itemName : id}`);
    return deleted;
  }

  /* --------------------- Invoices --------------------- */

  getInvoices() {
    return Storage.read(STORAGE_KEYS.invoices, []);
  }

  saveInvoice(invoiceData) {
    const invoices = this.getInvoices();
    const invoice = {
      ...invoiceData,
      id: 'INV-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 5).toUpperCase(),
      createdAt: new Date().toISOString()
    };
    invoices.push(invoice);
    Storage.write(STORAGE_KEYS.invoices, invoices);
    AuditLog.log('create', 'invoice', invoice.id, `حفظ إذن صرف/إذن مشتريات: ${invoice.invoiceNo || invoice.id}`);
    return invoice;
  }

  updateInvoice(id, invoiceData) {
    const invoices = this.getInvoices();
    const index = invoices.findIndex(i => i.id === id);
    if (index === -1) return null;
    invoices[index] = { ...invoices[index], ...invoiceData, id, updatedAt: new Date().toISOString() };
    Storage.write(STORAGE_KEYS.invoices, invoices);
    AuditLog.log('update', 'invoice', id, `تعديل إذن صرف: ${invoiceData.invoiceNo || id}`);
    return invoices[index];
  }

  deleteInvoice(id) {
    const deleted = Storage.delete(STORAGE_KEYS.invoices, id);
    AuditLog.log('delete', 'invoice', id, `حذف إذن: ${id}`);
    return deleted;
  }

  /* --------------------- Persistence --------------------- */

  save() {
    Storage.write(STORAGE_KEYS.items, this.items);
    Storage.write(STORAGE_KEYS.movements, this.movements);
    Storage.write(STORAGE_KEYS.stocktakes, this.stocktakes);
    Storage.write(STORAGE_KEYS.invoices, this.getInvoices());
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

  /**
   * Remove parenthetical content like "(40 وحدة / 100 وحدة)" from display text
   * @param {string} text
   * @returns {string}
   */
  stripParentheses(text) {
    if (!text) return text;
    return text.replace(/\([^)]*\)/g, '').trim();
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

  renderActionButtons(editHandler, deleteHandler, id) {
    const linkedItem = this.dm && typeof this.dm.getItemById === 'function' ? this.dm.getItemById(id) : null;
    const linkId = encodeURIComponent(linkedItem ? linkedItem.name : id).replace(/'/g, '%27');
    return `
      <div class="action-group">
        <button class="btn btn-icon-only btn-edit" onclick="${editHandler}('${id}')" title="تعديل" aria-label="تعديل">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path><path d="m15 5 4 4"></path></svg>
        </button>
        <button class="btn btn-icon-only btn-delete" onclick="${deleteHandler}('${id}')" title="حذف" aria-label="حذف">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
        </button>
        <button class="btn btn-icon-only btn-action" type="button" onclick="event.preventDefault(); window.location.href='item-details.html?id=${linkId}'" title="عرض" aria-label="عرض">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z"></path><path d="M1 4.633a5 5 0 0 1 10.286 0L10.286 15a5 5 0 0 1-10.286 0Z"></path></svg>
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
    this.departmentFilter = 'الكل';
    this.init();
  }

  init() {
    this.bindEvents();
    this.render();
  }

  bindEvents() {
    document.querySelectorAll('.dept-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.departmentFilter = btn.dataset.dept || 'الكل';
        this.render();
      });
    });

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
    const searchedItems = this.dm.searchItems(this.searchQuery);
    const items = this.departmentFilter === 'الكل'
      ? searchedItems
      : searchedItems.filter(item => this.dm.getDepartment(item) === this.departmentFilter);
    const stats = this.dm.getItemStats();

    document.querySelectorAll('.dept-filter-btn').forEach(btn => {
      const dept = btn.dataset.dept || 'الكل';
      const countSpan = btn.querySelector('.dept-count');
      if (countSpan) {
        countSpan.textContent = dept === 'الكل'
          ? searchedItems.length
          : searchedItems.filter(item => this.dm.getDepartment(item) === dept).length;
      }
      const isActive = dept === this.departmentFilter;
      btn.classList.toggle('btn-primary', isActive);
      btn.classList.toggle('btn-outline', !isActive);
    });

    const btnDeleteAll = document.getElementById('btn-delete-all-items');
    if (btnDeleteAll) {
      btnDeleteAll.textContent = this.departmentFilter === 'الكل'
        ? '🗑️ مسح جميع الأصناف'
        : `🗑️ حذف قسم ${this.departmentFilter}`;
    }

    // Render table
    const columns = [
      { label: 'رقم' },
      { label: 'اسم الصنف' },
      { label: 'القسم' },
      { label: 'الوحدة' },
      { label: 'رصيد بداية الشهر' },
      { label: 'الكميات المضافة' },
      { label: 'الكميات المنصرفة' },
      { label: 'الرصيد الحالي' },
      { label: 'الإجراءات' }
    ];

    const ui = this.ui;
    const dm = this.dm;

    const tbody = items.map((item, index) => {
      const isLowStock = item.quantity <= item.minStock;
      const rowClass = isLowStock ? 'class="low-stock"' : '';
      const monthlyAdded = typeof dm.getSavedInvoiceAddedAmount === 'function'
        ? dm.getSavedInvoiceAddedAmount(item.id)
        : dm.getMonthlyAddedAmount(item.id);
      const monthlyOut = typeof dm.getSavedRequisitionDispensedAmount === 'function'
        ? dm.getSavedRequisitionDispensedAmount(item.id)
        : dm.getMonthlyOutAmount(item.id);
      const itemTotal = item.quantity + monthlyAdded - monthlyOut;
      return `
        <tr ${rowClass}>
          <td><strong>${index + 1}</strong></td>
          <td class="col-name-tight">${ui.escapeHtml(ui.stripParentheses(item.name))}</td>
          <td><span class="badge">${ui.escapeHtml(dm.getDepartment(item))}</span></td>
          <td class="col-unit-tight">${ui.escapeHtml(item.unit)}</td>
          <td><strong>${ui.formatNumber(item.quantity)}</strong></td>
          <td>${ui.formatNumber(monthlyAdded)}</td>
          <td>${ui.formatNumber(monthlyOut)}</td>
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
          <tbody>${tbody || `<tr><td colspan="9" class="empty-state"><div class="icon">📦</div><h3>لا توجد أصناف مطابقة</h3></td></tr>`}</tbody>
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
    form.itemId.value = item.id;
    form.itemName.value = item.name;
    form.itemCategory.value = item.category || 'عام';
    if (form.itemDepartment) form.itemDepartment.value = this.dm.getDepartment(item);
    form.itemUnit.value = item.unit || 'قطعة';
    form.itemSupplier.value = item.supplier || '';
    form.itemLocation.value = item.location || '';
    form.itemPrice.value = item.price || 0;
    form.itemMinStock.value = item.minStock || 0;
    form.itemOpeningQty.value = item.quantity || 0;
    form.itemExpiryDate.value = item.expiryDate || '';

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

    if (!values.itemId) {
      this.ui.showFormError('itemId', 'رقم الصفحة مطلوب');
      isValid = false;
    }
    if (!values.itemName) {
      this.ui.showFormError('itemName', 'اسم الصنف مطلوب');
      isValid = false;
    }

    if (!isValid) return;

    const itemData = {
      name: values.itemName,
      category: values.itemCategory || 'عام',
      department: values.itemDepartment || 'المستلزمات',
      unit: values.itemUnit || 'قطبة',
      supplier: values.itemSupplier || '',
      location: values.itemLocation || '',
      minStock: parseInt(values.itemMinStock) || 0,
      quantity: parseInt(values.itemOpeningQty) || 0,
      expiryDate: values.itemExpiryDate || '',
      price: parseFloat(values.itemPrice) || 0,
      description: ''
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
      // For simplicity in MVP, delete and recreate the movement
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
document.addEventListener('DOMContentLoaded', async () => {
  if (window.FirestoreSync) await window.FirestoreSync.pullAll();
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

// ============================================================================
// Audit Log - tracks every CRUD action for compliance & traceability
// ============================================================================
class AuditLog {
  static KEY = 'med_inv_audit_log';

  static log(action, entity, entityId, details = '') {
    try {
      const logs = JSON.parse(localStorage.getItem(this.KEY) || '[]');
      const entry = {
        id: 'AUD-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 5).toUpperCase(),
        action, // create | update | delete | import | export | stocktake
        entity, // item | movement | stocktake | settings
        entityId,
        details,
        timestamp: new Date().toISOString(),
        user: (window.Auth && window.Auth.getCurrentUser ? window.Auth.getCurrentUser() : null) || { name: 'النظام', role: 'system' }
      };
      logs.unshift(entry);
      // Keep last 1000 entries
      if (logs.length > 1000) logs.length = 1000;
      localStorage.setItem(this.KEY, JSON.stringify(logs));
      return entry;
    } catch (e) {
      console.error('AuditLog write error:', e);
    }
  }

  static getLogs(limit = 100) {
    try {
      const logs = JSON.parse(localStorage.getItem(this.KEY) || '[]');
      return logs.slice(0, limit);
    } catch (e) {
      return [];
    }
  }

  static clear() {
    localStorage.removeItem(this.KEY);
  }
}

// ============================================================================
// DataManager extensions - expiry, master data, backup/restore
// ============================================================================
DataManager.prototype.getExpiringItems = function (days = 30) {
  const now = new Date();
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return this.items.filter(item => {
    if (!item.expiryDate) return false;
    const exp = new Date(item.expiryDate);
    return exp >= now && exp <= cutoff;
  });
};

DataManager.prototype.getExpiredItems = function () {
  const now = new Date();
  return this.items.filter(item => {
    if (!item.expiryDate) return false;
    return new Date(item.expiryDate) < now;
  });
};

DataManager.prototype.getCategories = function () {
  const cats = new Set();
  this.items.forEach(i => { if (i.category) cats.add(i.category); });
  // Add common categories for management
  const defaultCategories = ['عام', 'وقاية شخصية', 'مخازن حكومية', 'جروح وحروق', 'تنظيف وتعقيم', 'مستهلكات طبية', 'أدوية', 'مواد بديلة', 'إجراءات طبية', 'معدات تشخيصية', 'مواد تشغيلية', 'مستلزمات بيطرية'];
  defaultCategories.forEach(c => { if (!cats.has(c)) cats.add(c); });
  return Array.from(cats).sort();
};

DataManager.prototype.getUnits = function () {
  const units = new Set();
  this.items.forEach(i => { if (i.unit) units.add(i.unit); });
  // Add common units for management
  const defaultUnits = ['قطعة', 'علبة', 'زجاجة', 'باكت', 'لفة', 'عقد', 'قطع', 'جالون', 'رول', 'كيس', 'قلم', 'طقم', 'قرينة', 'ملعقة', 'وحدة'];
  defaultUnits.forEach(u => { if (!units.has(u)) units.add(u); });
  return Array.from(units).sort();
};

DataManager.prototype.getLocations = function () {
  const locs = new Set();
  this.items.forEach(i => { if (i.location) locs.add(i.location); });
  // Add common locations
  const defaultLocations = ['الرف أ - الطابق الأرضي', 'الرف ب - الطابق الأرضي', 'الرف ج - الطابق الأول', 'الرف د - الطابق الثاني', 'المخزن المتنقل', 'صندوق حفظ', 'خزانة حفظ'];
  defaultLocations.forEach(l => { if (!locs.has(l)) locs.add(l); });
  return Array.from(locs).sort();
};

DataManager.prototype.getSuppliers = function () {
  const suppliers = new Set();
  this.items.forEach(i => { if (i.supplier) suppliers.add(i.supplier); });
  // Add common supplier names for management
  const defaultSuppliers = ['منظمة الصحة العامة', 'وزارة الصحة', 'مركز الدواء المركزي', 'شركة أدوية محلية', 'موردين دوليين'];
  defaultSuppliers.forEach(s => { if (!suppliers.has(s)) suppliers.add(s); });
  return Array.from(suppliers).sort();
};

DataManager.prototype.exportAllData = function () {
  const payload = {
    exportedAt: new Date().toISOString(),
    hospital: this.settings.hospitalName,
    ministry: this.settings.ministry,
    items: this.items,
    movements: this.movements,
    stocktakes: this.stocktakes,
    invoices: this.getInvoices(),
    requisitions: Storage.read(STORAGE_KEYS.requisitions, []),
    settings: this.settings,
    auditLog: JSON.parse(localStorage.getItem(AuditLog.KEY) || '[]')
  };
  AuditLog.log('export', 'settings', 'all', 'نسخة احتياطية كاملة من جميع البيانات');
  return payload;
};

DataManager.prototype.importAllData = function (data, options = { replace: false }) {
  if (!data) throw new Error('لا توجد بيانات للاستيراد');
  if (options.replace !== false) {
    this.items = data.items || [];
    this.movements = data.movements || [];
    this.stocktakes = data.stocktakes || [];
    this.invoices = data.invoices || [];
    this.requisitions = data.requisitions || [];
    this.settings = data.settings || this.settings;
    if (data.auditLog) {
      try { localStorage.setItem(AuditLog.KEY, JSON.stringify(data.auditLog)); } catch (e) {}
    }
    Storage.write(STORAGE_KEYS.items, this.items);
    Storage.write(STORAGE_KEYS.movements, this.movements);
    Storage.write(STORAGE_KEYS.stocktakes, this.stocktakes);
    Storage.write(STORAGE_KEYS.invoices, this.invoices);
    Storage.write(STORAGE_KEYS.requisitions, this.requisitions);
    Storage.write(STORAGE_KEYS.settings, this.settings);
  } else {
    // Merge mode
    const byId = (arr, incoming) => {
      const map = new Map(arr.map(x => [x.id, x]));
      incoming.forEach(x => map.set(x.id, x));
      return Array.from(map.values());
    };
    this.items = byId(this.items, data.items || []);
    this.movements = byId(this.movements, data.movements || []);
    this.stocktakes = byId(this.stocktakes, data.stocktakes || []);
    const mergedInvoices = byId(this.getInvoices(), data.invoices || []);
    const mergedRequisitions = byId(Storage.read(STORAGE_KEYS.requisitions, []), data.requisitions || []);
    Storage.write(STORAGE_KEYS.items, this.items);
    Storage.write(STORAGE_KEYS.movements, this.movements);
    Storage.write(STORAGE_KEYS.stocktakes, this.stocktakes);
    Storage.write(STORAGE_KEYS.invoices, mergedInvoices);
    Storage.write(STORAGE_KEYS.requisitions, mergedRequisitions);
  }
  AuditLog.log('import', 'settings', 'all', options.replace ? 'استبدال كامل للبيانات' : 'دمج البيانات المستوردة');
  return true;
};

// ============================================================================
// UIManager extensions - expiry badge, audit log rendering
// ============================================================================
UIManager.prototype.formatExpiryBadge = function (dateString) {
  if (!dateString) return '<span class="badge badge-secondary">بدون انتهاء</span>';
  const exp = new Date(dateString);
  const now = new Date();
  const diffDays = Math.ceil((exp - now) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return `<span class="badge badge-expiry-expired">منتهي الصلاحية (منذ ${Math.abs(diffDays)} يوم)</span>`;
  if (diffDays <= 30) return `<span class="badge badge-expiry-soon">ينتهي خلال ${diffDays} يوم</span>`;
  if (diffDays <= 90) return `<span class="badge badge-expiry-ok">صالحة حتى ${diffDays} يوم</span>`;
  return `<span class="badge badge-expiry-ok">صالحة</span>`;
};

UIManager.prototype.renderAuditLog = function (containerId, limit = 50) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const logs = AuditLog.getLogs(limit);
  const ui = this;
  const rows = logs.map(log => {
    const actionClass = 'audit-action-' + (log.action || 'info');
    const userName = (log.user && log.user.name) ? log.user.name : 'النظام';
    const date = log.timestamp ? ui.formatDate(log.timestamp) : '-';
    return `
      <tr>
        <td>${ui.escapeHtml(log.action)}</td>
        <td><span class="audit-action-badge ${actionClass}">${ui.escapeHtml(log.action)}</span></td>
        <td>${ui.escapeHtml(log.entity)}</td>
        <td>${ui.escapeHtml(log.entityId)}</td>
        <td>${ui.escapeHtml(log.details)}</td>
        <td>${ui.escapeHtml(userName)}</td>
        <td>${date}</td>
      </tr>
    `;
  }).join('');
  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>الإجراء</th>
          <th>النوع</th>
          <th>الكائن</th>
          <th>المعرف</th>
          <th>التفاصيل</th>
          <th>المستخدم</th>
          <th>التاريخ</th>
        </tr>
      </thead>
      <tbody>${rows || `<tr><td colspan="7" class="empty-state"><div class="icon">📭</div><h3>لا توجد سجلات تدقيق</h3></td></tr>`}</tbody>
    </table>
  `;
};

// ============================================================================
// Global initialization for new features (backup/restore UI + audit log)
// ============================================================================
(function initEnhancements() {
  document.addEventListener('DOMContentLoaded', () => {
    // Only run on pages that have the main app.js controller block
    if (!window.itemsController && !window.movementsController && !window.reportsController && !window.stocktakeController) return;

    const dm = window.itemsController ? window.itemsController.dm :
               window.movementsController ? window.movementsController.dm :
               window.reportsController ? window.reportsController.dm :
               window.stocktakeController.dm;
    const ui = window.itemsController ? window.itemsController.ui :
               window.movementsController ? window.movementsController.ui :
               window.reportsController ? window.reportsController.ui :
               window.stocktakeController.ui;

    // Expiry alert banner on dashboard / items page
    function renderExpiryAlert() {
      const expired = dm.getExpiredItems();
      const expiring = dm.getExpiringItems(30);
      const banner = document.getElementById('expiry-alert-banner');
      if (!banner) return;
      if (expired.length === 0 && expiring.length === 0) {
        banner.style.display = 'none';
        return;
      }
      banner.style.display = 'block';
      let html = '';
      if (expired.length > 0) {
        html += `<div class="alert alert-danger"><strong>⚠ ${expired.length} صنف منتهي الصلاحية:</strong> ${expired.slice(0,5).map(i=>i.name).join('، ')}${expired.length>5?' و '+ (expired.length-5) +' أخرى':''}</div>`;
      }
      if (expiring.length > 0) {
        html += `<div class="alert alert-warning"><strong>⏰ ${expiring.length} صنف ينتهي خلال 30 يوماً:</strong> ${expiring.slice(0,5).map(i=>i.name).join('، ')}${expiring.length>5?' و '+ (expiring.length-5) +' أخرى':''}</div>`;
      }
      banner.innerHTML = html;
    }

    // Backup / Restore handlers
    const btnExport = document.getElementById('btn-export-backup');
    const btnImportFile = document.getElementById('btn-import-backup-file');
    const backupFileInput = document.getElementById('backup-file-input');

    if (btnExport) {
      btnExport.addEventListener('click', () => {
        try {
          const data = dm.exportAllData();
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `نسخة_احتياطية_المخزون_${new Date().toISOString().split('T')[0]}.json`;
          link.click();
          URL.revokeObjectURL(url);
          ui.showToast('تم تحميل النسخة الاحتياطية بنجاح', 'success');
        } catch (e) {
          ui.showToast('فشل التصدير: ' + e.message, 'danger');
        }
      });
    }

    if (backupFileInput) {
      backupFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            const data = JSON.parse(ev.target.result);
            dm.importAllData(data, { replace: true });
            ui.showToast('تم استعادة النسخة الاحتياطية بنجاح', 'success');
            if (window.itemsController) window.itemsController.render();
            if (window.movementsController) window.movementsController.render();
            if (window.reportsController) window.reportsController.render();
            if (window.stocktakeController) window.stocktakeController.render();
            renderExpiryAlert();
          } catch (err) {
            ui.showToast('فشل الاستيراد: ' + err.message, 'danger');
          }
        };
        reader.readAsText(file, 'UTF-8');
      });
    }

    if (btnImportFile) {
      btnImportFile.addEventListener('click', () => {
        if (backupFileInput) backupFileInput.click();
      });
    }

    // Render expiry alert if banner exists
    renderExpiryAlert();
  });
})();


