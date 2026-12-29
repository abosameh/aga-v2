/**
 * إعدادات التطبيق المركزية والثوابت — مستشفى أجا النموذجي
 * جميع الثوابت مجمعة هنا لتسهيل الربط المستقبلي مع Firebase أو PostgreSQL أو Electron
 */
(function (global) {
  'use strict';

  const APP_CONFIG = {
    name: 'نظام إدارة مخزن المستلزمات الطبية',
    shortName: 'مخزن المستلزمات',
    hospitalName: 'مستشفى أجا النموذجي',
    ministryName: 'وزارة الصحة والسكان — جمهورية مصر العربية',
    governorate: 'محافظة الدقهلية — مركز أجا',
    version: '2.0.0',
    logoPath: 'logo.png',
    currency: 'ج.م',
    locale: 'ar-EG',

    // مصدر البيانات الحالي: 'local' | 'firebase' | 'rest'
    dataProvider: 'local',

    // مفاتيح التخزين المحلي (مع إصدار لسهولة الترحيل لاحقاً)
    storageKeys: {
      items: 'aga_hms_v2_items',
      inbound: 'aga_hms_v2_inbound',
      outbound: 'aga_hms_v2_outbound',
      reports: 'aga_hms_v2_reports',
      audits: 'aga_hms_v2_audits',
      messages: 'aga_hms_v2_messages',
      events: 'aga_hms_v2_events',
      users: 'aga_hms_v2_users',
      firebaseCfg: 'aga_hms_v2_firebase_cfg',
      session: 'aga_hms_v2_session',
      theme: 'aga_hms_v2_theme',
      initialized: 'aga_hms_v2_initialized',
    },

    // إعدادات الصفحات الرئيسية + لوحة الإدارة
    pages: [
      { id: 'home', href: 'index.html', title: 'الرئيسية', icon: 'home' },
      { id: 'items', href: 'page1.html', title: 'الأصناف', icon: 'box' },
      { id: 'inbound', href: 'page2.html', title: 'حركات الدخول', icon: 'arrowDown' },
      { id: 'outbound', href: 'page3.html', title: 'حركات الخروج', icon: 'arrowUp' },
      { id: 'monthly', href: 'page6.html', title: 'المنصرف الشهري', icon: 'report' },
      { id: 'reports', href: 'page4.html', title: 'التقارير', icon: 'report' },
      { id: 'audit', href: 'page5.html', title: 'الجرد', icon: 'audit' },
      { id: 'admin', href: 'admin.html', title: 'الإدارة', icon: 'shield' },
    ],

    // دفاتر / أقسام المخزن الأربعة (صفحة دليل الأصناف)
    storeDepts: [
      { id: 'المستلزمات', label: 'المستلزمات', icon: 'box', description: 'المستلزمات الطبية والجراحية' },
      { id: 'المعامل', label: 'المعامل', icon: 'layers', description: 'كواشف ومستهلكات المعامل والتحاليل' },
      { id: 'المطبوعات', label: 'المطبوعات', icon: 'report', description: 'الدفاتر والاستمارات والمطبوعات الرسمية' },
      { id: 'المنظفات', label: 'المنظفات', icon: 'shield', description: 'المطهرات ومواد النظافة والتعقيم' },
    ],

    // تصنيفات المستلزمات الطبية
    categories: [
      'المستلزمات الجراحية',
      'الحقن والمحاليل الوريدية',
      'الوقاية الشخصية والتعقيم',
      'الغيارات والضمادات',
      'مستلزمات المعامل والتحاليل',
      'العناية المركزة والتنفس الصناعي',
      'الأشعة والتشخيص',
      'المطبوعات',
      'المنظفات',
    ],

    // وحدات القياس
    units: ['عبوة', 'علبة', 'قطعة', 'زجاجة', 'طقم', 'رول', 'كرتونة', 'سرنجة'],

    // أقسام المستشفى المستفيدة من الصرف
    departments: [
      'قسم الطوارئ والاستقبال',
      'العناية المركزة (ICU)',
      'غرف العمليات الجراحية',
      'قسم الباطنة العامة',
      'قسم الأطفال والحضانات',
      'قسم النساء والتوليد',
      'المعمل المركزي',
      'العيادات الخارجية',
      'وحدة الغسيل الكلوي',
      'قسم العظام والجراحة',
    ],

    // الموردون الرئيسيون
    suppliers: [
      'الشركة المصرية لتجارة الأدوية',
      'هيئة الشراء الموحد والإمداد الطبي (UPA)',
      'الدلتا للمستلزمات الطبية',
      'النيل للأجهزة والمستلزمات الجراحية',
      'التموين الطبي بمديرية الصحة بالدقهلية',
      'ميدي كير للتوريدات الطبية',
    ],

    // أدوار المستخدمين (RBAC)
    roles: {
      admin: { label: 'مدير المخزن', canEdit: true, canDelete: true, canReconcile: true, canManageUsers: true },
      storekeeper: { label: 'أمين مخزن', canEdit: true, canDelete: false, canReconcile: false, canManageUsers: false },
      auditor: { label: 'لجنة الجرد والمراجعة', canEdit: true, canDelete: false, canReconcile: true, canManageUsers: false },
      viewer: { label: 'عرض فقط', canEdit: false, canDelete: false, canReconcile: false, canManageUsers: false },
    },

    // عتبات التنبيه
    thresholds: {
      nearExpiryDays: 60,
      criticalExpiryDays: 30,
      lowStockRatio: 1.0,
    },

    // كشف التشغيل داخل Electron لاحقاً
    isElectron() {
      return typeof window !== 'undefined' && Boolean(window.electronAPI && window.electronAPI.isElectron);
    },
  };

  global.APP_CONFIG = APP_CONFIG;
})(window);
