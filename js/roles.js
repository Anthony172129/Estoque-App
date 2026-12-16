/**
 * Definição central de Cargos e Permissões do Estoque-App.
 *
 * ATENÇÃO:
 * - 'admin' é o Administrador do App (controle total sobre usuários, cargos e estornos).
 * - 'administrativo' é apenas o cargo Administrativo da empresa (NÃO possui privilégios de ADM do app).
 *
 * Para definir permissões específicas para cada cargo futuramente, basta ajustar
 * o objeto `permissions` de cada cargo abaixo (e espelhar nas policies RLS no Supabase).
 */

export const ROLES = {
  admin: {
    id: 'admin',
    label: 'Admin',
    shortLabel: 'Admin (ADM)',
    description: 'Administrador do aplicativo. Controla permissões, cargos e ações restritas.',
    isAppAdmin: true,
    badgeClass: 'role-badge--admin',
    permissions: {
      manageUsers: true,
      reverseMovements: true,
      deleteRecords: true,
      registerEntries: true,
      registerExits: true,
      manageInventory: true,
      manageEmployees: true,
      accessEpi: true,
      accessProducao: true,
      manageRequisicoes: true,
      editAllProducaoColaboradores: true,
    },
  },
  tecnico_seguranca: {
    id: 'tecnico_seguranca',
    label: 'Técnico de Segurança',
    shortLabel: 'Téc. Segurança',
    description: 'Cargo da empresa voltado à segurança do trabalho e controle de EPIs.',
    isAppAdmin: false,
    badgeClass: 'role-badge--safety',
    permissions: {
      manageUsers: false,
      reverseMovements: false,
      deleteRecords: false,
      registerEntries: true,
      registerExits: true,
      manageInventory: true,
      manageEmployees: true,
      accessEpi: true,
      accessProducao: false,
      manageRequisicoes: false,
      editAllProducaoColaboradores: false,
    },
  },
  almoxarife: {
    id: 'almoxarife',
    label: 'Almoxarife',
    shortLabel: 'Almoxarife',
    description: 'Responsável pela operação diária de entradas, saídas e controle físico do estoque.',
    isAppAdmin: false,
    badgeClass: 'role-badge--warehouse',
    permissions: {
      manageUsers: false,
      reverseMovements: false,
      deleteRecords: false,
      registerEntries: true,
      registerExits: true,
      manageInventory: true,
      manageEmployees: true,
      accessEpi: true,
      accessProducao: true,
      manageRequisicoes: true,
      editAllProducaoColaboradores: true,
    },
  },
  engenheiro: {
    id: 'engenheiro',
    label: 'Engenheiro',
    shortLabel: 'Engenheiro',
    description: 'Cargo de engenharia da empresa para acompanhamento técnico de materiais.',
    isAppAdmin: false,
    badgeClass: 'role-badge--engineer',
    permissions: {
      manageUsers: false,
      reverseMovements: false,
      deleteRecords: false,
      registerEntries: true,
      registerExits: true,
      manageInventory: true,
      manageEmployees: true,
      accessEpi: false,
      accessProducao: false,
      manageRequisicoes: false,
      editAllProducaoColaboradores: false,
    },
  },
  supervisor: {
    id: 'supervisor',
    label: 'Supervisor',
    shortLabel: 'Supervisor',
    description: 'Cargo de supervisão operacional das frentes de trabalho.',
    isAppAdmin: false,
    badgeClass: 'role-badge--supervisor',
    permissions: {
      manageUsers: false,
      reverseMovements: false,
      deleteRecords: false,
      registerEntries: true,
      registerExits: true,
      manageInventory: true,
      manageEmployees: true,
      accessEpi: false,
      accessProducao: true,
      manageRequisicoes: true,
      editAllProducaoColaboradores: true,
    },
  },
  encarregado: {
    id: 'encarregado',
    label: 'Encarregado',
    shortLabel: 'Encarregado',
    description: 'Cargo de liderança direta de equipe em campo.',
    isAppAdmin: false,
    badgeClass: 'role-badge--lead',
    permissions: {
      manageUsers: false,
      reverseMovements: false,
      deleteRecords: false,
      registerEntries: true,
      registerExits: true,
      manageInventory: true,
      manageEmployees: false,
      accessEpi: false,
      accessProducao: true,
      manageRequisicoes: false,
      editAllProducaoColaboradores: false,
    },
  },
  administrativo: {
    id: 'administrativo',
    label: 'Administrativo',
    shortLabel: 'Administrativo',
    description: 'Cargo administrativo da empresa (não possui privilégios de Admin do aplicativo).',
    isAppAdmin: false,
    badgeClass: 'role-badge--office',
    permissions: {
      manageUsers: false,
      reverseMovements: false,
      deleteRecords: false,
      registerEntries: true,
      registerExits: true,
      manageInventory: true,
      manageEmployees: true,
      accessEpi: false,
      accessProducao: false,
      manageRequisicoes: false,
      editAllProducaoColaboradores: false,
    },
  },
};

export const ROLE_LIST = Object.values(ROLES);

export const EMPLOYEE_ROLE_SUGGESTIONS = [
  'Técnico de Segurança',
  'Almoxarife',
  'Engenheiro',
  'Supervisor',
  'Encarregado',
  'Administrativo',
  'Operador',
  'Auxiliar',
  'Eletricista',
  'Mecânico',
  'Soldador',
  'Outro',
];

export function getRoleInfo(roleId) {
  return ROLES[roleId] || ROLES.almoxarife;
}

export function isAppAdmin(roleId) {
  return getRoleInfo(roleId).isAppAdmin === true;
}

export function hasPermission(roleId, permissionKey) {
  const role = getRoleInfo(roleId);
  if (role.isAppAdmin) return true;
  return Boolean(role.permissions && role.permissions[permissionKey]);
}
