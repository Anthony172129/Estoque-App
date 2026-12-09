/**
 * Camada de Dados do Estoque-App.
 *
 * Opera em dois modos:
 * 1. 'supabase' (Produção): conecta diretamente ao Supabase Auth + PostgreSQL + RPC.
 * 2. 'demo' (Prévia local): disponível apenas quando o Supabase ainda não foi configurado,
 *    permitindo testar todo o fluxo com persistência em localStorage.
 */

import { getSupabaseConfig } from './config.js';
import { isAppAdmin } from './roles.js';

const DEMO_DB_KEY = 'estoque_app_demo_db_v1';
const DEMO_SESSION_KEY = 'estoque_app_demo_session_v1';

let supabaseClient = null;
let currentMode = 'unconfigured'; // 'supabase' | 'demo' | 'unconfigured'

function translateSupabaseError(error) {
  const msg = (error && error.message) || String(error || 'Erro inesperado.');
  const lower = msg.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Gmail ou senha incorretos.';
  }
  if (lower.includes('user already registered')) {
    return 'Já existe uma conta cadastrada com este Gmail.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirme seu e-mail pelo link enviado na sua caixa de entrada antes de entrar.';
  }
  if (lower.includes('password should be at least')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.';
  }
  if (lower.includes('duplicate key') && lower.includes('codigo')) {
    return 'Já existe um material cadastrado com este código.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Não foi possível conectar ao Supabase. Verifique a URL do projeto e sua internet.';
  }
  return msg;
}

function generateId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function createInitialDemoDb() {
  const now = Date.now();
  const hour = 3600 * 1000;
  const adminId = 'demo-user-admin';
  const almoxId = 'demo-user-almox';
  const admCorpId = 'demo-user-administrativo';

  const func1 = 'demo-func-1';
  const func2 = 'demo-func-2';
  const func3 = 'demo-func-3';

  const mat1 = 'demo-mat-1';
  const mat2 = 'demo-mat-2';
  const mat3 = 'demo-mat-3';
  const mat4 = 'demo-mat-4';

  return {
    profiles: [
      {
        id: adminId,
        nome: 'Administrador (Demo)',
        email: 'admin@gmail.com',
        password: '123456',
        cargo: 'admin',
        ativo: true,
        created_at: new Date(now - 72 * hour).toISOString(),
      },
      {
        id: almoxId,
        nome: 'Carlos Almoxarife',
        email: 'carlos.almox@gmail.com',
        password: '123456',
        cargo: 'almoxarife',
        ativo: true,
        created_at: new Date(now - 48 * hour).toISOString(),
      },
      {
        id: admCorpId,
        nome: 'Juliana Escritório',
        email: 'juliana.adm@gmail.com',
        password: '123456',
        cargo: 'administrativo',
        ativo: true,
        created_at: new Date(now - 24 * hour).toISOString(),
      },
    ],
    funcionarios: [
      {
        id: func1,
        nome: 'Marcos Vinicius Silva',
        matricula: 'FUNC-014',
        cargo: 'Encarregado',
        setor: 'Manutenção Industrial',
        ativo: true,
        created_at: new Date(now - 60 * hour).toISOString(),
      },
      {
        id: func2,
        nome: 'Fernanda Costa Oliveira',
        matricula: 'FUNC-021',
        cargo: 'Técnico de Segurança',
        setor: 'SESMT',
        ativo: true,
        created_at: new Date(now - 50 * hour).toISOString(),
      },
      {
        id: func3,
        nome: 'Roberto Almeida Santos',
        matricula: 'FUNC-038',
        cargo: 'Engenheiro',
        setor: 'Obras e Projetos',
        ativo: true,
        created_at: new Date(now - 40 * hour).toISOString(),
      },
    ],
    materiais: [
      {
        id: mat1,
        codigo: 'EPI-001',
        nome: 'Luva Pigmentada de Algodão',
        categoria: 'EPI',
        unidade: 'par',
        quantidade_atual: 42,
        estoque_minimo: 15,
        localizacao: 'Prateleira A2',
        observacao: 'Tamanho G - uso geral',
        ativo: true,
        created_at: new Date(now - 65 * hour).toISOString(),
      },
      {
        id: mat2,
        codigo: 'EPI-012',
        nome: 'Óculos de Proteção Incolor',
        categoria: 'EPI',
        unidade: 'un',
        quantidade_atual: 8,
        estoque_minimo: 10,
        localizacao: 'Prateleira A1',
        observacao: 'Antirrisco com CA válido',
        ativo: true,
        created_at: new Date(now - 64 * hour).toISOString(),
      },
      {
        id: mat3,
        codigo: 'FER-045',
        nome: 'Disco de Corte Fino 4.1/2"',
        categoria: 'Consumíveis',
        unidade: 'un',
        quantidade_atual: 65,
        estoque_minimo: 20,
        localizacao: 'Estante B3',
        observacao: 'Para aço carbono e inox',
        ativo: true,
        created_at: new Date(now - 55 * hour).toISOString(),
      },
      {
        id: mat4,
        codigo: 'ELE-009',
        nome: 'Fita Isolante 19mm x 20m',
        categoria: 'Elétrica',
        unidade: 'rl',
        quantidade_atual: 0,
        estoque_minimo: 12,
        localizacao: 'Gaveta C1',
        observacao: 'Alta tensão 750V',
        ativo: true,
        created_at: new Date(now - 52 * hour).toISOString(),
      },
    ],
    movimentacoes: [
      {
        id: 'demo-mov-1',
        tipo: 'entrada',
        material_id: mat1,
        quantidade: 50,
        funcionario_id: null,
        fornecedor: 'SegurMax Distribuidora — NF 4821',
        observacao: 'Reposição mensal de EPIs',
        registrado_por: adminId,
        data_movimentacao: new Date(now - 36 * hour).toISOString(),
        created_at: new Date(now - 36 * hour).toISOString(),
      },
      {
        id: 'demo-mov-2',
        tipo: 'entrada',
        material_id: mat3,
        quantidade: 80,
        funcionario_id: null,
        fornecedor: 'Ferramentas Brasil — NF 9912',
        observacao: 'Lote para obra galpão 2',
        registrado_por: almoxId,
        data_movimentacao: new Date(now - 26 * hour).toISOString(),
        created_at: new Date(now - 26 * hour).toISOString(),
      },
    ],
    saidas: [
      {
        id: 'demo-nota-1',
        numero: 1,
        funcionario_id: func1,
        observacao: 'Kit EPI + consumíveis equipe de manutenção turno manhã',
        registrado_por: almoxId,
        data_saida: new Date(now - 10 * hour).toISOString(),
        created_at: new Date(now - 10 * hour).toISOString(),
        itens: [
          { id: 'demo-ni-1', material_id: mat1, quantidade: 8, ordem: 0 },
          { id: 'demo-ni-2', material_id: mat2, quantidade: 2, ordem: 1 },
        ],
      },
      {
        id: 'demo-nota-2',
        numero: 2,
        funcionario_id: func3,
        observacao: 'Montagem de estrutura metálica setor B',
        registrado_por: adminId,
        data_saida: new Date(now - 3 * hour).toISOString(),
        created_at: new Date(now - 3 * hour).toISOString(),
        itens: [
          { id: 'demo-ni-3', material_id: mat3, quantidade: 15, ordem: 0 },
        ],
      },
    ],
    nextNotaNumero: 3,
  };
}

function loadDemoDb() {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.saidas)) {
        // Migra saídas antigas do demo local para notas agrupadas
        let nextNum = 1;
        const grouped = new Map();
        const remainingMovs = [];
        (parsed.movimentacoes || []).forEach((m) => {
          if (m.tipo !== 'saida') {
            remainingMovs.push(m);
            return;
          }
          const key =
            m.grupo_id ||
            `${m.funcionario_id}|${(m.data_movimentacao || '').slice(0, 19)}|${m.observacao || ''}`;
          if (!grouped.has(key)) {
            grouped.set(key, {
              id: generateId(),
              numero: nextNum++,
              funcionario_id: m.funcionario_id,
              observacao: m.observacao || null,
              registrado_por: m.registrado_por || null,
              data_saida: m.data_movimentacao || m.created_at,
              created_at: m.created_at || new Date().toISOString(),
              itens: [],
            });
          }
          const nota = grouped.get(key);
          nota.itens.push({
            id: generateId(),
            material_id: m.material_id,
            quantidade: Number(m.quantidade),
            ordem: nota.itens.length,
          });
        });
        parsed.movimentacoes = remainingMovs;
        parsed.saidas = Array.from(grouped.values());
        parsed.nextNotaNumero = nextNum;
        saveDemoDb(parsed);
      }
      return parsed;
    }
  } catch {
    // Fallback
  }
  const initial = createInitialDemoDb();
  saveDemoDb(initial);
  return initial;
}

function saveDemoDb(db) {
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
}

function getDemoSessionUser() {
  const userId = localStorage.getItem(DEMO_SESSION_KEY);
  if (!userId) return null;
  const db = loadDemoDb();
  const profile = db.profiles.find((p) => p.id === userId);
  if (!profile) return null;
  const { password, ...safeProfile } = profile;
  return safeProfile;
}

export function initDataService() {
  const config = getSupabaseConfig();
  if (config.url && config.anonKey) {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error(
        'Biblioteca do Supabase não foi carregada. Verifique sua conexão com a internet.'
      );
    }
    supabaseClient = window.supabase.createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    currentMode = 'supabase';
    return currentMode;
  }

  supabaseClient = null;
  const hasDemoSession = Boolean(localStorage.getItem(DEMO_SESSION_KEY));
  currentMode = hasDemoSession ? 'demo' : 'unconfigured';
  return currentMode;
}

export function getMode() {
  return currentMode;
}

export function enableDemoMode() {
  loadDemoDb();
  currentMode = 'demo';
}

export function disableDemoMode() {
  localStorage.removeItem(DEMO_SESSION_KEY);
  const config = getSupabaseConfig();
  currentMode = config.url && config.anonKey ? 'supabase' : 'unconfigured';
}

export function resetDemoData() {
  localStorage.removeItem(DEMO_DB_KEY);
  loadDemoDb();
}

// ============================================================================
// AUTENTICAÇÃO E PERFIL
// ============================================================================

export async function getCurrentUser() {
  if (currentMode === 'demo') {
    return getDemoSessionUser();
  }
  if (currentMode !== 'supabase' || !supabaseClient) {
    return null;
  }

  const {
    data: { session },
    error,
  } = await supabaseClient.auth.getSession();

  if (error || !session || !session.user) {
    return null;
  }

  return fetchProfileForAuthUser(session.user);
}

async function fetchProfileForAuthUser(authUser) {
  const { data, error } = await supabaseClient
    .from('profiles')
    .select('id, nome, email, cargo, ativo, created_at')
    .eq('id', authUser.id)
    .maybeSingle();

  if (error) {
    throw new Error(translateSupabaseError(error));
  }

  if (data) {
    return data;
  }

  // Fallback caso o trigger ainda esteja finalizando
  return {
    id: authUser.id,
    nome:
      (authUser.user_metadata && authUser.user_metadata.nome) ||
      (authUser.email ? authUser.email.split('@')[0] : 'Usuário'),
    email: authUser.email || '',
    cargo: 'almoxarife',
    ativo: true,
    created_at: authUser.created_at,
  };
}

export async function signIn({ email, password }) {
  const cleanEmail = email.trim().toLowerCase();

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const user = db.profiles.find(
      (p) => p.email.toLowerCase() === cleanEmail && p.password === password
    );
    if (!user) {
      throw new Error('Gmail ou senha incorretos. (Demo: admin@gmail.com / 123456)');
    }
    if (!user.ativo) {
      throw new Error('Sua conta está desativada. Contate o Admin do app.');
    }
    localStorage.setItem(DEMO_SESSION_KEY, user.id);
    const { password: _pw, ...safeProfile } = user;
    return { user: safeProfile, needsEmailConfirmation: false };
  }

  if (currentMode !== 'supabase' || !supabaseClient) {
    throw new Error('Conecte o Supabase ou entre no Modo Demonstração primeiro.');
  }

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error) {
    throw new Error(translateSupabaseError(error));
  }

  const profile = await fetchProfileForAuthUser(data.user);
  if (profile.ativo === false) {
    await supabaseClient.auth.signOut();
    throw new Error('Sua conta foi desativada pelo Admin.');
  }

  return { user: profile, needsEmailConfirmation: false };
}

export async function signUp({ nome, email, password }) {
  const cleanNome = nome.trim();
  const cleanEmail = email.trim().toLowerCase();

  if (!cleanNome) throw new Error('Informe seu nome.');
  if (!cleanEmail) throw new Error('Informe seu Gmail.');
  if (!password || password.length < 6) {
    throw new Error('A senha deve ter no mínimo 6 caracteres.');
  }

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const exists = db.profiles.some((p) => p.email.toLowerCase() === cleanEmail);
    if (exists) {
      throw new Error('Já existe uma conta cadastrada com este Gmail.');
    }
    const cargo = db.profiles.length === 0 ? 'admin' : 'almoxarife';
    const newUser = {
      id: generateId(),
      nome: cleanNome,
      email: cleanEmail,
      password,
      cargo,
      ativo: true,
      created_at: new Date().toISOString(),
    };
    db.profiles.push(newUser);
    saveDemoDb(db);
    localStorage.setItem(DEMO_SESSION_KEY, newUser.id);
    const { password: _pw, ...safeProfile } = newUser;
    return { user: safeProfile, needsEmailConfirmation: false };
  }

  if (currentMode !== 'supabase' || !supabaseClient) {
    throw new Error('Conecte o Supabase ou ative o Modo Demonstração para criar conta.');
  }

  const emailRedirectTo = new URL('./', window.location.href).href;

  const { data, error } = await supabaseClient.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      emailRedirectTo,
      data: {
        nome: cleanNome,
      },
    },
  });

  if (error) {
    throw new Error(translateSupabaseError(error));
  }

  // Se o projeto Supabase exige confirmação por e-mail, session virá null
  if (!data.session) {
    return { user: null, needsEmailConfirmation: true };
  }

  const profile = await fetchProfileForAuthUser(data.user);
  return { user: profile, needsEmailConfirmation: false };
}

export function onAuthChange(callback) {
  if (currentMode !== 'supabase' || !supabaseClient) {
    return () => {};
  }
  const {
    data: { subscription },
  } = supabaseClient.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' && session && session.user) {
      try {
        const profile = await fetchProfileForAuthUser(session.user);
        callback(event, profile);
      } catch {
        callback(event, null);
      }
    } else if (event === 'SIGNED_OUT') {
      callback(event, null);
    }
  });
  return () => subscription.unsubscribe();
}

export async function signOut() {
  if (currentMode === 'demo') {
    localStorage.removeItem(DEMO_SESSION_KEY);
    return;
  }
  if (currentMode === 'supabase' && supabaseClient) {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw new Error(translateSupabaseError(error));
  }
}

export async function listProfiles() {
  if (currentMode === 'demo') {
    const db = loadDemoDb();
    return db.profiles
      .map(({ password, ...rest }) => rest)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  }

  const { data, error } = await supabaseClient
    .from('profiles')
    .select('id, nome, email, cargo, ativo, created_at')
    .order('created_at', { ascending: true });

  if (error) throw new Error(translateSupabaseError(error));
  return data || [];
}

export async function updateUserRole(userId, newCargo) {
  if (currentMode === 'demo') {
    const current = getDemoSessionUser();
    if (!current || !isAppAdmin(current.cargo)) {
      throw new Error('Apenas o Admin do app pode alterar cargos.');
    }
    const db = loadDemoDb();
    const target = db.profiles.find((p) => p.id === userId);
    if (!target) throw new Error('Usuário não encontrado.');
    target.cargo = newCargo;
    saveDemoDb(db);
    const { password, ...safe } = target;
    return safe;
  }

  const { data, error } = await supabaseClient
    .from('profiles')
    .update({ cargo: newCargo })
    .eq('id', userId)
    .select('id, nome, email, cargo, ativo, created_at')
    .single();

  if (error) throw new Error(translateSupabaseError(error));
  return data;
}

// ============================================================================
// FUNCIONÁRIOS
// ============================================================================

export async function listFuncionarios() {
  if (currentMode === 'demo') {
    const db = loadDemoDb();
    return [...db.funcionarios].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  const { data, error } = await supabaseClient
    .from('funcionarios')
    .select('*')
    .order('nome', { ascending: true });

  if (error) throw new Error(translateSupabaseError(error));
  return data || [];
}

export async function saveFuncionario(payload, id = null) {
  const cleanPayload = {
    nome: payload.nome.trim(),
    matricula: payload.matricula ? payload.matricula.trim() : null,
    cargo: payload.cargo ? payload.cargo.trim() : 'Operacional',
    setor: payload.setor ? payload.setor.trim() : null,
    ativo: payload.ativo !== false,
  };

  if (!cleanPayload.nome) throw new Error('Informe o nome do funcionário.');

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    if (id) {
      const idx = db.funcionarios.findIndex((f) => f.id === id);
      if (idx === -1) throw new Error('Funcionário não encontrado.');
      db.funcionarios[idx] = { ...db.funcionarios[idx], ...cleanPayload };
      saveDemoDb(db);
      return db.funcionarios[idx];
    }
    const item = {
      id: generateId(),
      ...cleanPayload,
      created_at: new Date().toISOString(),
    };
    db.funcionarios.push(item);
    saveDemoDb(db);
    return item;
  }

  if (id) {
    const { data, error } = await supabaseClient
      .from('funcionarios')
      .update(cleanPayload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(translateSupabaseError(error));
    return data;
  }

  const user = await getCurrentUser();
  const { data, error } = await supabaseClient
    .from('funcionarios')
    .insert({ ...cleanPayload, created_by: user ? user.id : null })
    .select('*')
    .single();
  if (error) throw new Error(translateSupabaseError(error));
  return data;
}

// ============================================================================
// MATERIAIS (ESTOQUE)
// ============================================================================

export async function listMateriais() {
  if (currentMode === 'demo') {
    const db = loadDemoDb();
    return [...db.materiais].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  const { data, error } = await supabaseClient
    .from('materiais')
    .select('*')
    .order('nome', { ascending: true });

  if (error) throw new Error(translateSupabaseError(error));
  return data || [];
}

export async function saveMaterial(payload, id = null) {
  const cleanPayload = {
    codigo: payload.codigo ? payload.codigo.trim().toUpperCase() : null,
    nome: payload.nome.trim(),
    categoria: payload.categoria ? payload.categoria.trim() : 'Geral',
    unidade: payload.unidade ? payload.unidade.trim() : 'un',
    estoque_minimo: Math.max(0, Number(payload.estoque_minimo) || 0),
    localizacao: payload.localizacao ? payload.localizacao.trim() : null,
    observacao: payload.observacao ? payload.observacao.trim() : null,
  };

  if (!cleanPayload.nome) throw new Error('Informe o nome do material.');

  const estoqueInicial = Math.max(0, Number(payload.estoque_inicial) || 0);

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    if (cleanPayload.codigo) {
      const duplicate = db.materiais.find(
        (m) => m.codigo === cleanPayload.codigo && m.id !== id
      );
      if (duplicate) {
        throw new Error('Já existe um material cadastrado com este código.');
      }
    }

    if (id) {
      const idx = db.materiais.findIndex((m) => m.id === id);
      if (idx === -1) throw new Error('Material não encontrado.');
      db.materiais[idx] = { ...db.materiais[idx], ...cleanPayload };
      saveDemoDb(db);
      return db.materiais[idx];
    }

    const newItem = {
      id: generateId(),
      ...cleanPayload,
      quantidade_atual: 0,
      ativo: true,
      created_at: new Date().toISOString(),
    };
    db.materiais.push(newItem);
    saveDemoDb(db);

    if (estoqueInicial > 0) {
      await registrarMovimentacao({
        tipo: 'entrada',
        material_id: newItem.id,
        quantidade: estoqueInicial,
        fornecedor: 'Estoque inicial',
        observacao: 'Saldo inicial no cadastro do material',
      });
    }
    return newItem;
  }

  if (id) {
    const { data, error } = await supabaseClient
      .from('materiais')
      .update(cleanPayload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(translateSupabaseError(error));
    return data;
  }

  const user = await getCurrentUser();
  const { data, error } = await supabaseClient
    .from('materiais')
    .insert({
      ...cleanPayload,
      quantidade_atual: 0,
      created_by: user ? user.id : null,
    })
    .select('*')
    .single();

  if (error) throw new Error(translateSupabaseError(error));

  // Se houver saldo inicial, registra como entrada oficial para manter o histórico auditável
  if (estoqueInicial > 0) {
    await registrarMovimentacao({
      tipo: 'entrada',
      material_id: data.id,
      quantidade: estoqueInicial,
      fornecedor: 'Estoque inicial',
      observacao: 'Saldo inicial no cadastro do material',
    });
  }

  return data;
}

export async function deleteMaterial(materialId) {
  if (!materialId) throw new Error('Material inválido.');

  if (currentMode === 'demo') {
    const current = getDemoSessionUser();
    if (!current || !isAppAdmin(current.cargo)) {
      throw new Error('Apenas o Admin do app pode apagar materiais do estoque.');
    }
    const db = loadDemoDb();
    const linkedNotas = (db.saidas || []).filter((n) =>
      (n.itens || []).some((i) => i.material_id === materialId)
    );
    if (linkedNotas.length > 0) {
      const nums = linkedNotas
        .map((n) => `#${String(n.numero || 0).padStart(4, '0')}`)
        .join(', ');
      throw new Error(
        `Este material está vinculado às Notas de Saída (${nums}). Edite ou apague essas notas antes de excluir o item.`
      );
    }

    db.movimentacoes = (db.movimentacoes || []).filter(
      (m) => m.material_id !== materialId
    );
    db.materiais = (db.materiais || []).filter((m) => m.id !== materialId);
    saveDemoDb(db);
    return;
  }

  // Verifica se o material está vinculado a alguma Nota de Saída
  const { data: linkedSaidaItens, error: saidaCheckErr } = await supabaseClient
    .from('saida_itens')
    .select('saida_id, saida:saidas ( numero )')
    .eq('material_id', materialId)
    .limit(5);

  if (!saidaCheckErr && Array.isArray(linkedSaidaItens) && linkedSaidaItens.length > 0) {
    const uniqueNums = [
      ...new Set(
        linkedSaidaItens
          .map((row) =>
            row.saida && row.saida.numero
              ? `#${String(row.saida.numero).padStart(4, '0')}`
              : null
          )
          .filter(Boolean)
      ),
    ];
    const refText = uniqueNums.length > 0 ? ` (${uniqueNums.join(', ')})` : '';
    throw new Error(
      `Não é possível apagar este material porque ele consta em Notas de Saída${refText}. Remova-o dessas notas (ou estorne-as) primeiro.`
    );
  }

  // Verifica saídas legadas em movimentacoes, caso existam
  const { data: legacySaidas } = await supabaseClient
    .from('movimentacoes')
    .select('id')
    .eq('material_id', materialId)
    .eq('tipo', 'saida')
    .limit(1);

  if (Array.isArray(legacySaidas) && legacySaidas.length > 0) {
    throw new Error(
      'Não é possível apagar este material porque ele possui saídas registradas no histórico.'
    );
  }

  // Remove entradas vinculadas ao material (ex: estoque inicial) antes de apagar o item
  const { error: movDelErr } = await supabaseClient
    .from('movimentacoes')
    .delete()
    .eq('material_id', materialId)
    .eq('tipo', 'entrada');

  if (movDelErr) {
    throw new Error(translateSupabaseError(movDelErr));
  }

  const { error: matDelErr } = await supabaseClient
    .from('materiais')
    .delete()
    .eq('id', materialId);

  if (matDelErr) {
    if (matDelErr.code === '23503') {
      throw new Error(
        'Este material ainda está vinculado a movimentações ou notas de saída e não pode ser apagado.'
      );
    }
    throw new Error(translateSupabaseError(matDelErr));
  }
}

// ============================================================================
// MOVIMENTAÇÕES (ENTRADAS E SAÍDAS)
// ============================================================================

export async function listMovimentacoes(tipo = null) {
  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const list = tipo
      ? db.movimentacoes.filter((m) => m.tipo === tipo)
      : [...db.movimentacoes];

    return list
      .map((mov) => {
        const material = db.materiais.find((m) => m.id === mov.material_id) || null;
        const funcionario =
          db.funcionarios.find((f) => f.id === mov.funcionario_id) || null;
        const autor = db.profiles.find((p) => p.id === mov.registrado_por) || null;
        return {
          ...mov,
          material: material
            ? {
                id: material.id,
                codigo: material.codigo,
                nome: material.nome,
                unidade: material.unidade,
              }
            : null,
          funcionario: funcionario
            ? {
                id: funcionario.id,
                nome: funcionario.nome,
                cargo: funcionario.cargo,
                setor: funcionario.setor,
              }
            : null,
          registrado_por_profile: autor
            ? { id: autor.id, nome: autor.nome, cargo: autor.cargo }
            : null,
        };
      })
      .sort((a, b) => new Date(b.data_movimentacao) - new Date(a.data_movimentacao));
  }

  let query = supabaseClient
    .from('movimentacoes')
    .select(
      `
      id,
      tipo,
      material_id,
      quantidade,
      funcionario_id,
      fornecedor,
      observacao,
      registrado_por,
      data_movimentacao,
      created_at,
      material:materiais ( id, codigo, nome, unidade ),
      funcionario:funcionarios ( id, nome, cargo, setor ),
      registrado_por_profile:profiles!movimentacoes_registrado_por_fkey ( id, nome, cargo )
    `
    )
    .order('data_movimentacao', { ascending: false })
    .limit(300);

  if (tipo) {
    query = query.eq('tipo', tipo);
  }

  const { data, error } = await query;
  if (error) throw new Error(translateSupabaseError(error));
  return data || [];
}

export async function registrarMovimentacao({
  tipo,
  material_id,
  quantidade,
  funcionario_id = null,
  fornecedor = null,
  observacao = null,
  data_movimentacao = null,
}) {
  const qty = Number(quantidade);
  if (!material_id) throw new Error('Selecione um material.');
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Informe uma quantidade válida maior que zero.');
  }
  if (tipo === 'saida' && !funcionario_id) {
    throw new Error('Selecione o funcionário responsável pela saída.');
  }

  const isoDate = data_movimentacao
    ? new Date(data_movimentacao).toISOString()
    : new Date().toISOString();

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const user = getDemoSessionUser();
    const material = db.materiais.find((m) => m.id === material_id);
    if (!material) throw new Error('Material não encontrado.');

    if (tipo === 'saida') {
      if (Number(material.quantidade_atual) < qty) {
        throw new Error(
          `Estoque insuficiente para "${material.nome}". Disponível: ${material.quantidade_atual} ${material.unidade}.`
        );
      }
      material.quantidade_atual = Number(
        (Number(material.quantidade_atual) - qty).toFixed(2)
      );
    } else {
      material.quantidade_atual = Number(
        (Number(material.quantidade_atual) + qty).toFixed(2)
      );
    }

    const mov = {
      id: generateId(),
      tipo,
      material_id,
      quantidade: qty,
      funcionario_id: tipo === 'saida' ? funcionario_id : null,
      fornecedor: tipo === 'entrada' && fornecedor ? fornecedor.trim() : null,
      observacao: observacao ? observacao.trim() : null,
      registrado_por: user ? user.id : null,
      data_movimentacao: isoDate,
      created_at: new Date().toISOString(),
    };
    db.movimentacoes.push(mov);
    saveDemoDb(db);
    return mov;
  }

  const { data, error } = await supabaseClient.rpc('registrar_movimentacao', {
    p_tipo: tipo,
    p_material_id: material_id,
    p_quantidade: qty,
    p_funcionario_id: tipo === 'saida' ? funcionario_id : null,
    p_fornecedor: tipo === 'entrada' ? fornecedor || null : null,
    p_observacao: observacao || null,
    p_data_movimentacao: isoDate,
  });

  if (error) throw new Error(translateSupabaseError(error));
  return data;
}

// ============================================================================
// NOTAS DE SAÍDA (1 NOTA COM MÚLTIPLOS ITENS + EDITAR + APAGAR/ESTORNAR)
// ============================================================================

function normalizeNotaItens(itens) {
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new Error('Adicione pelo menos um item na nota de saída.');
  }
  return itens.map((item, idx) => {
    const qty = Number(item.quantidade);
    if (!item.material_id) {
      throw new Error(`Selecione o material no item #${idx + 1}.`);
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Informe uma quantidade válida no item #${idx + 1}.`);
    }
    return {
      material_id: item.material_id,
      quantidade: Number(qty.toFixed(2)),
    };
  });
}

function isMissingNotasSchemaError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    msg.includes('relation "public.saidas" does not exist') ||
    msg.includes('criar_nota_saida') ||
    msg.includes('atualizar_nota_saida') ||
    msg.includes('apagar_nota_saida')
  );
}

function groupLegacyMovimentacoesIntoNotas(legacySaidas) {
  const groups = new Map();
  const sortedAsc = [...legacySaidas].sort(
    (a, b) => new Date(a.data_movimentacao) - new Date(b.data_movimentacao)
  );
  let seq = 1;

  for (const m of sortedAsc) {
    const key = `${m.funcionario_id || 'none'}|${(m.data_movimentacao || '').slice(
      0,
      19
    )}|${m.registrado_por || ''}|${m.observacao || ''}`;
    if (!groups.has(key)) {
      groups.set(key, {
        id: `legacy-${m.id}`,
        numero: seq++,
        funcionario_id: m.funcionario_id,
        funcionario: m.funcionario || null,
        observacao: m.observacao || null,
        registrado_por: m.registrado_por || null,
        registrado_por_profile: m.registrado_por_profile || null,
        data_saida: m.data_movimentacao,
        created_at: m.created_at,
        legacy: true,
        legacyMovIds: [],
        itens: [],
      });
    }
    const nota = groups.get(key);
    nota.legacyMovIds.push(m.id);
    nota.itens.push({
      id: m.id,
      material_id: m.material_id,
      quantidade: Number(m.quantidade),
      ordem: nota.itens.length,
      material: m.material || null,
    });
  }

  return Array.from(groups.values()).sort(
    (a, b) => new Date(b.data_saida) - new Date(a.data_saida)
  );
}

export async function listNotasSaida() {
  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const notas = (db.saidas || [])
      .map((nota) => {
        const func = db.funcionarios.find((f) => f.id === nota.funcionario_id) || null;
        const autor = db.profiles.find((p) => p.id === nota.registrado_por) || null;
        const itens = [...(nota.itens || [])]
          .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
          .map((item) => {
            const mat = db.materiais.find((m) => m.id === item.material_id) || null;
            return {
              ...item,
              quantidade: Number(item.quantidade),
              material: mat
                ? { id: mat.id, codigo: mat.codigo, nome: mat.nome, unidade: mat.unidade }
                : null,
            };
          });
        return {
          ...nota,
          funcionario: func
            ? {
                id: func.id,
                nome: func.nome,
                matricula: func.matricula,
                cargo: func.cargo,
                setor: func.setor,
              }
            : null,
          registrado_por_profile: autor
            ? { id: autor.id, nome: autor.nome, cargo: autor.cargo }
            : null,
          itens,
          legacy: false,
        };
      })
      .sort((a, b) => new Date(b.data_saida) - new Date(a.data_saida));

    return { notas, legacyMode: false };
  }

  const { data, error } = await supabaseClient
    .from('saidas')
    .select(
      `
      id,
      numero,
      funcionario_id,
      observacao,
      registrado_por,
      data_saida,
      created_at,
      updated_at,
      funcionario:funcionarios ( id, nome, matricula, cargo, setor ),
      registrado_por_profile:profiles!saidas_registrado_por_fkey ( id, nome, cargo ),
      itens:saida_itens (
        id,
        material_id,
        quantidade,
        ordem,
        material:materiais ( id, codigo, nome, unidade )
      )
    `
    )
    .order('data_saida', { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingNotasSchemaError(error)) {
      const legacySaidas = await listMovimentacoes('saida');
      return {
        notas: groupLegacyMovimentacoesIntoNotas(legacySaidas),
        legacyMode: true,
      };
    }
    throw new Error(translateSupabaseError(error));
  }

  const notas = (data || []).map((n) => ({
    ...n,
    itens: [...(n.itens || [])]
      .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
      .map((i) => ({ ...i, quantidade: Number(i.quantidade) })),
    legacy: false,
  }));

  return { notas, legacyMode: false };
}

export async function criarNotaSaida({
  funcionario_id,
  itens,
  observacao = null,
  data_saida = null,
}) {
  if (!funcionario_id) {
    throw new Error('Selecione o funcionário responsável pela saída.');
  }
  const normalizedItems = normalizeNotaItens(itens);
  const isoDate = data_saida
    ? new Date(data_saida).toISOString()
    : new Date().toISOString();
  const cleanObs = observacao ? observacao.trim() : null;

  const totalsByMaterial = new Map();
  for (const item of normalizedItems) {
    totalsByMaterial.set(
      item.material_id,
      Number(((totalsByMaterial.get(item.material_id) || 0) + item.quantidade).toFixed(2))
    );
  }

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const user = getDemoSessionUser();

    for (const [matId, totalQty] of totalsByMaterial.entries()) {
      const material = db.materiais.find((m) => m.id === matId);
      if (!material) throw new Error('Um dos materiais selecionados não foi encontrado.');
      if (Number(material.quantidade_atual) < totalQty) {
        throw new Error(
          `Estoque insuficiente para "${material.nome}". Solicitado: ${totalQty} ${material.unidade}, disponível: ${material.quantidade_atual} ${material.unidade}.`
        );
      }
    }

    for (const [matId, totalQty] of totalsByMaterial.entries()) {
      const material = db.materiais.find((m) => m.id === matId);
      material.quantidade_atual = Number(
        (Number(material.quantidade_atual) - totalQty).toFixed(2)
      );
    }

    const numero = db.nextNotaNumero || (db.saidas ? db.saidas.length + 1 : 1);
    db.nextNotaNumero = numero + 1;

    const nota = {
      id: generateId(),
      numero,
      funcionario_id,
      observacao: cleanObs,
      registrado_por: user ? user.id : null,
      data_saida: isoDate,
      created_at: new Date().toISOString(),
      itens: normalizedItems.map((item, ordem) => ({
        id: generateId(),
        material_id: item.material_id,
        quantidade: item.quantidade,
        ordem,
      })),
    };
    db.saidas = db.saidas || [];
    db.saidas.push(nota);
    saveDemoDb(db);
    return nota.id;
  }

  const { data, error } = await supabaseClient.rpc('criar_nota_saida', {
    p_funcionario_id: funcionario_id,
    p_itens: normalizedItems,
    p_observacao: cleanObs,
    p_data_saida: isoDate,
  });

  if (!error) return data;

  if (!isMissingNotasSchemaError(error)) {
    throw new Error(translateSupabaseError(error));
  }

  // Fallback legado caso a migração SQL das notas ainda não tenha sido aplicada
  const matIds = Array.from(totalsByMaterial.keys());
  const { data: freshMaterials, error: matErr } = await supabaseClient
    .from('materiais')
    .select('id, nome, unidade, quantidade_atual')
    .in('id', matIds);

  if (matErr) throw new Error(translateSupabaseError(matErr));

  for (const [matId, totalQty] of totalsByMaterial.entries()) {
    const material = (freshMaterials || []).find((m) => m.id === matId);
    if (!material) throw new Error('Um dos materiais selecionados não foi encontrado.');
    if (Number(material.quantidade_atual) < totalQty) {
      throw new Error(
        `Estoque insuficiente para "${material.nome}". Solicitado: ${totalQty} ${material.unidade}, disponível: ${material.quantidade_atual} ${material.unidade}.`
      );
    }
  }

  for (const item of normalizedItems) {
    await registrarMovimentacao({
      tipo: 'saida',
      material_id: item.material_id,
      quantidade: item.quantidade,
      funcionario_id,
      observacao: cleanObs,
      data_movimentacao: isoDate,
    });
  }
  return null;
}

export async function atualizarNotaSaida(
  saidaId,
  { funcionario_id, itens, observacao = null, data_saida = null }
) {
  if (!funcionario_id) {
    throw new Error('Selecione o funcionário responsável pela saída.');
  }
  const normalizedItems = normalizeNotaItens(itens);
  const isoDate = data_saida
    ? new Date(data_saida).toISOString()
    : new Date().toISOString();
  const cleanObs = observacao ? observacao.trim() : null;

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const nota = (db.saidas || []).find((n) => n.id === saidaId);
    if (!nota) throw new Error('Nota de saída não encontrada.');

    const oldTotals = new Map();
    (nota.itens || []).forEach((i) => {
      oldTotals.set(
        i.material_id,
        Number(((oldTotals.get(i.material_id) || 0) + Number(i.quantidade)).toFixed(2))
      );
    });

    const newTotals = new Map();
    normalizedItems.forEach((i) => {
      newTotals.set(
        i.material_id,
        Number(((newTotals.get(i.material_id) || 0) + i.quantidade).toFixed(2))
      );
    });

    const allMatIds = new Set([...oldTotals.keys(), ...newTotals.keys()]);
    for (const matId of allMatIds) {
      const delta = Number(
        ((newTotals.get(matId) || 0) - (oldTotals.get(matId) || 0)).toFixed(2)
      );
      if (delta === 0) continue;
      const mat = db.materiais.find((m) => m.id === matId);
      if (!mat) throw new Error('Um dos materiais selecionados não foi encontrado.');
      if (delta > 0 && Number(mat.quantidade_atual) < delta) {
        throw new Error(
          `Estoque insuficiente para "${mat.nome}". Faltam ${Number(
            (delta - Number(mat.quantidade_atual)).toFixed(2)
          )} ${mat.unidade} (disponível: ${mat.quantidade_atual} ${mat.unidade}).`
        );
      }
    }

    for (const matId of allMatIds) {
      const delta = Number(
        ((newTotals.get(matId) || 0) - (oldTotals.get(matId) || 0)).toFixed(2)
      );
      if (delta === 0) continue;
      const mat = db.materiais.find((m) => m.id === matId);
      mat.quantidade_atual = Number((Number(mat.quantidade_atual) - delta).toFixed(2));
    }

    nota.funcionario_id = funcionario_id;
    nota.observacao = cleanObs;
    nota.data_saida = isoDate;
    nota.itens = normalizedItems.map((item, ordem) => ({
      id: generateId(),
      material_id: item.material_id,
      quantidade: item.quantidade,
      ordem,
    }));

    saveDemoDb(db);
    return nota.id;
  }

  const { data, error } = await supabaseClient.rpc('atualizar_nota_saida', {
    p_saida_id: saidaId,
    p_funcionario_id: funcionario_id,
    p_itens: normalizedItems,
    p_observacao: cleanObs,
    p_data_saida: isoDate,
  });

  if (error) {
    if (isMissingNotasSchemaError(error)) {
      throw new Error(
        'Execute o SQL de migração de Notas de Saída no Supabase para habilitar edição de notas.'
      );
    }
    throw new Error(translateSupabaseError(error));
  }
  return data;
}

export async function apagarNotaSaida(nota) {
  if (!nota) throw new Error('Nota de saída inválida.');

  if (currentMode === 'demo') {
    const current = getDemoSessionUser();
    if (!current || !isAppAdmin(current.cargo)) {
      throw new Error('Apenas o Admin do app pode apagar/estornar notas de saída.');
    }
    const db = loadDemoDb();
    const idx = (db.saidas || []).findIndex((n) => n.id === nota.id);
    if (idx === -1) throw new Error('Nota de saída não encontrada.');

    const target = db.saidas[idx];
    for (const item of target.itens || []) {
      const mat = db.materiais.find((m) => m.id === item.material_id);
      if (mat) {
        mat.quantidade_atual = Number(
          (Number(mat.quantidade_atual) + Number(item.quantidade)).toFixed(2)
        );
      }
    }
    db.saidas.splice(idx, 1);
    saveDemoDb(db);
    return;
  }

  if (nota.legacy && Array.isArray(nota.legacyMovIds)) {
    for (const movId of nota.legacyMovIds) {
      await estornarMovimentacao(movId);
    }
    return;
  }

  const { error } = await supabaseClient.rpc('apagar_nota_saida', {
    p_saida_id: nota.id,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function estornarMovimentacao(movimentacaoId) {
  if (currentMode === 'demo') {
    const current = getDemoSessionUser();
    if (!current || !isAppAdmin(current.cargo)) {
      throw new Error('Apenas o Admin do app pode estornar movimentações.');
    }
    const db = loadDemoDb();
    const idx = db.movimentacoes.findIndex((m) => m.id === movimentacaoId);
    if (idx === -1) throw new Error('Movimentação não encontrada.');

    const mov = db.movimentacoes[idx];
    const material = db.materiais.find((m) => m.id === mov.material_id);
    if (material) {
      if (mov.tipo === 'saida') {
        material.quantidade_atual = Number(
          (Number(material.quantidade_atual) + Number(mov.quantidade)).toFixed(2)
        );
      } else {
        if (Number(material.quantidade_atual) < Number(mov.quantidade)) {
          throw new Error(
            'Não é possível estornar esta entrada pois parte do material já saiu do estoque.'
          );
        }
        material.quantidade_atual = Number(
          (Number(material.quantidade_atual) - Number(mov.quantidade)).toFixed(2)
        );
      }
    }
    db.movimentacoes.splice(idx, 1);
    saveDemoDb(db);
    return;
  }

  const { error } = await supabaseClient.rpc('estornar_movimentacao', {
    p_movimentacao_id: movimentacaoId,
  });
  if (error) throw new Error(translateSupabaseError(error));
}
