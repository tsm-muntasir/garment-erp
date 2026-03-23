// ============================================================
// FILE: src/auth/rbac.config.js  (CORRECTED)
// ============================================================

/**
 * Permissions matrix for the Garment ERP.
 *
 * Rules:
 * - admin is handled as a special case in canAccess() — NOT listed in arrays
 * - Each module has: read, write, delete arrays of allowed roles
 * - Use requirePermission() for fine-grained checks
 * - Use requireRole() for simpler role-only checks
 *
 * Modules defined:
 *   styles, orders, production, inventory, qc, shipments,
 *   finance, hr, procurement, costing, suppliers, buyers,
 *   users, samples   ← samples added (was missing)
 */
const permissions = {
  styles: {
    read:   ['merchandiser', 'production_manager', 'qc_officer'],
    write:  ['merchandiser'],
    delete: [],
  },
  orders: {
    read:   ['merchandiser', 'finance'],
    write:  ['merchandiser'],
    delete: [],
  },
  production: {
    read:   ['production_manager', 'qc_officer'],
    write:  ['production_manager'],
    delete: [],
  },
  inventory: {
    read:   ['qc_officer', 'store_manager', 'production_manager'],
    write:  ['store_manager'],
    delete: [],
  },
  qc: {
    read:   ['qc_officer', 'production_manager'],
    write:  ['qc_officer'],
    delete: [],
  },
  shipments: {
    read:   ['finance', 'merchandiser', 'production_manager'],
    write:  ['finance'],
    delete: [],
  },
  finance: {
    read:   ['finance'],
    write:  ['finance'],
    delete: [],
  },
  hr: {
    read:   ['hr'],
    write:  ['hr'],
    delete: [],
  },
  procurement: {
    read:   ['store_manager', 'production_manager'],
    write:  ['store_manager'],
    delete: [],
  },
  costing: {
    read:   ['merchandiser', 'finance'],
    write:  ['merchandiser'],
    delete: [],
  },
  suppliers: {
    read:   ['merchandiser', 'store_manager', 'production_manager'],
    write:  ['merchandiser', 'store_manager'],
    delete: [],
  },
  buyers: {
    read:   ['merchandiser', 'finance'],
    write:  ['merchandiser'],
    delete: [],
  },
  users: {
    read:   [],   // admin only
    write:  [],   // admin only
    delete: [],   // admin only
  },
  // FIX: samples module was missing — added now
  samples: {
    read:   ['merchandiser', 'production_manager', 'qc_officer'],
    write:  ['merchandiser'],
    delete: [],
  },
};

/**
 * canAccess(moduleName, action, role)
 *
 * - admin always returns true (single source of truth)
 * - Throws in development on unknown module/action (catches typos early)
 * - Returns false silently in production
 */
function canAccess(moduleName, action, role) {
  // Admin is always superuser
  if (role === 'admin') return true;

  const modulePerms = permissions[moduleName];

  if (!modulePerms) {
    const msg = `[rbac] Unknown module: "${moduleName}"`;
    if (process.env.NODE_ENV !== 'production') throw new Error(msg);
    console.error(msg);
    return false;
  }

  const allowedRoles = modulePerms[action];

  if (!Array.isArray(allowedRoles)) {
    const msg = `[rbac] Unknown action: "${action}" on module "${moduleName}"`;
    if (process.env.NODE_ENV !== 'production') throw new Error(msg);
    console.error(msg);
    return false;
  }

  return allowedRoles.includes(role);
}

/**
 * getModulesForRole(role)
 * Returns what a given role can access.
 * Used to build frontend nav menus dynamically.
 */
function getModulesForRole(role) {
  if (role === 'admin') {
    return Object.keys(permissions).reduce((acc, mod) => {
      acc[mod] = { read: true, write: true, delete: true };
      return acc;
    }, {});
  }

  return Object.entries(permissions).reduce((acc, [mod, actions]) => {
    const access = {
      read:   actions.read?.includes(role)   ?? false,
      write:  actions.write?.includes(role)  ?? false,
      delete: actions.delete?.includes(role) ?? false,
    };
    if (access.read || access.write || access.delete) {
      acc[mod] = access;
    }
    return acc;
  }, {});
}

module.exports = {
  permissions,
  canAccess,
  getModulesForRole,
};