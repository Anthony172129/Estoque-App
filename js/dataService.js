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

function compareByDateTimeDesc(a, b, dateField = 'data_saida') {
  const timeA = new Date((a && (a[dateField] || a.created_at)) || 0).getTime() || 0;
  const timeB = new Date((b && (b[dateField] || b.created_at)) || 0).getTime() || 0;
  if (timeB !== timeA) return timeB - timeA;

  const createdA = new Date((a && a.created_at) || 0).getTime() || 0;
  const createdB = new Date((b && b.created_at) || 0).getTime() || 0;
  if (createdB !== createdA) return createdB - createdA;

  const numA = Number((a && (a.numero !== undefined ? a.numero : a.nota_numero)) || 0);
  const numB = Number((b && (b.numero !== undefined ? b.numero : b.nota_numero)) || 0);
  return numB - numA;
}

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
  if (payload.encarregado_id !== undefined) {
    cleanPayload.encarregado_id = payload.encarregado_id
      ? String(payload.encarregado_id).trim()
      : null;
  }
  if (payload.emprestado_para_id !== undefined) {
    cleanPayload.emprestado_para_id = payload.emprestado_para_id
      ? String(payload.emprestado_para_id).trim()
      : null;
  }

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
      encarregado_id: null,
      emprestado_para_id: null,
      ...cleanPayload,
      created_at: new Date().toISOString(),
    };
    db.funcionarios.push(item);
    saveDemoDb(db);
    return item;
  }

  const optionalCols = ['encarregado_id', 'emprestado_para_id'];
  const stripUnsupported = (obj, errMsg) => {
    const next = { ...obj };
    optionalCols.forEach((c) => {
      if (errMsg.includes(c)) delete next[c];
    });
    return next;
  };
  const hasUnsupportedErr = (errMsg) => optionalCols.some((c) => errMsg.includes(c));

  if (id) {
    let payloadToSend = { ...cleanPayload };
    let { data, error } = await supabaseClient
      .from('funcionarios')
      .update(payloadToSend)
      .eq('id', id)
      .select('*')
      .single();
    for (let attempt = 0; attempt < optionalCols.length && error; attempt += 1) {
      const msg = String(error.message || '').toLowerCase();
      if (!hasUnsupportedErr(msg)) break;
      payloadToSend = stripUnsupported(payloadToSend, msg);
      const retry = await supabaseClient
        .from('funcionarios')
        .update(payloadToSend)
        .eq('id', id)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw new Error(translateSupabaseError(error));
    return data;
  }

  const user = await getCurrentUser();
  let insertPayload = { ...cleanPayload, created_by: user ? user.id : null };
  let { data, error } = await supabaseClient
    .from('funcionarios')
    .insert(insertPayload)
    .select('*')
    .single();
  for (let attempt = 0; attempt < optionalCols.length && error; attempt += 1) {
    const msg = String(error.message || '').toLowerCase();
    if (!hasUnsupportedErr(msg)) break;
    insertPayload = stripUnsupported(insertPayload, msg);
    const retry = await supabaseClient
      .from('funcionarios')
      .insert(insertPayload)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }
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
    codigo_barras: payload.codigo_barras ? payload.codigo_barras.trim() : null,
    nome: payload.nome.trim(),
    marca: payload.marca ? payload.marca.trim() : null,
    categoria: payload.categoria ? payload.categoria.trim() : 'Geral',
    categoria_id: payload.categoria_id ? String(payload.categoria_id).trim() : null,
    subcategoria: payload.subcategoria ? payload.subcategoria.trim() : null,
    subcategoria_id: payload.subcategoria_id ? String(payload.subcategoria_id).trim() : null,
    unidade: payload.unidade ? payload.unidade.trim() : 'un',
    estoque_minimo: Math.max(0, Number(payload.estoque_minimo) || 0),
    localizacao: payload.localizacao ? payload.localizacao.trim() : null,
    observacao: payload.observacao ? payload.observacao.trim() : null,
  };
  if (payload.foto_url !== undefined) {
    cleanPayload.foto_url = payload.foto_url ? String(payload.foto_url).trim() : null;
  }
  if (id && payload.quantidade_atual !== undefined && payload.quantidade_atual !== '') {
    const novaQtd = Number(payload.quantidade_atual);
    if (!Number.isFinite(novaQtd) || novaQtd < 0) {
      throw new Error('Informe uma quantidade válida (zero ou maior).');
    }
    cleanPayload.quantidade_atual = Number(novaQtd.toFixed(2));
  }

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
      foto_url: null,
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

  const optionalCols = [
    'foto_url',
    'marca',
    'codigo_barras',
    'categoria_id',
    'subcategoria_id',
    'subcategoria',
  ];
  const stripUnsupportedMat = (obj, errMsg) => {
    const next = { ...obj };
    optionalCols.forEach((col) => {
      if (errMsg.includes(col)) delete next[col];
    });
    return next;
  };
  const hasUnsupportedColErr = (errMsg) =>
    optionalCols.some((col) => errMsg.includes(col));

  if (id) {
    let payloadToSend = { ...cleanPayload };
    let { data, error } = await supabaseClient
      .from('materiais')
      .update(payloadToSend)
      .eq('id', id)
      .select('*')
      .single();
    for (let attempt = 0; attempt < optionalCols.length && error; attempt += 1) {
      const msg = String(error.message || '').toLowerCase();
      if (!hasUnsupportedColErr(msg)) break;
      payloadToSend = stripUnsupportedMat(payloadToSend, msg);
      const retry = await supabaseClient
        .from('materiais')
        .update(payloadToSend)
        .eq('id', id)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw new Error(translateSupabaseError(error));
    return data;
  }

  const user = await getCurrentUser();
  let insertPayload = {
    ...cleanPayload,
    quantidade_atual: 0,
    created_by: user ? user.id : null,
  };
  let { data, error } = await supabaseClient
    .from('materiais')
    .insert(insertPayload)
    .select('*')
    .single();

  for (let attempt = 0; attempt < optionalCols.length && error; attempt += 1) {
    const msg = String(error.message || '').toLowerCase();
    if (!hasUnsupportedColErr(msg)) break;
    insertPayload = stripUnsupportedMat(insertPayload, msg);
    const retry = await supabaseClient
      .from('materiais')
      .insert(insertPayload)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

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

export async function updateCatalogFoto(tableName, recordId, fotoUrl) {
  if (
    !recordId ||
    (tableName !== 'materiais' && tableName !== 'epis' && tableName !== 'tubos')
  ) {
    return;
  }
  const cleanUrl = fotoUrl ? String(fotoUrl).trim() : null;

  if (currentMode === 'demo') {
    const db =
      tableName === 'epis'
        ? ensureDemoEpiStructures(loadDemoDb())
        : tableName === 'tubos'
        ? ensureDemoTubosStructures(loadDemoDb())
        : loadDemoDb();
    const list =
      tableName === 'epis'
        ? db.epis
        : tableName === 'tubos'
        ? db.tubos
        : db.materiais;
    const item = (list || []).find((row) => row.id === recordId);
    if (item) {
      item.foto_url = cleanUrl;
      saveDemoDb(db);
    }
    return;
  }

  const { error } = await supabaseClient
    .from(tableName)
    .update({ foto_url: cleanUrl })
    .eq('id', recordId);

  if (error && !String(error.message || '').toLowerCase().includes('foto_url')) {
    throw new Error(translateSupabaseError(error));
  }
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
          fotos_urls: Array.isArray(mov.fotos_urls) ? mov.fotos_urls : [],
          material: material
            ? {
                id: material.id,
                codigo: material.codigo,
                nome: material.nome,
                marca: material.marca || null,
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

  const buildQuery = (withFotos, withMarca) => {
    let q = supabaseClient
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
        ${withFotos ? 'fotos_urls,' : ''}
        registrado_por,
        data_movimentacao,
        created_at,
        material:materiais ( id, codigo, nome, unidade${withMarca ? ', marca' : ''} ),
        funcionario:funcionarios ( id, nome, cargo, setor ),
        registrado_por_profile:profiles!movimentacoes_registrado_por_fkey ( id, nome, cargo )
      `
      )
      .order('data_movimentacao', { ascending: false })
      .limit(300);
    if (tipo) q = q.eq('tipo', tipo);
    return q;
  };

  let withFotos = true;
  let withMarca = true;
  let { data, error } = await buildQuery(withFotos, withMarca);
  for (let attempt = 0; attempt < 2 && error; attempt += 1) {
    const msg = String(error.message || '').toLowerCase();
    let changed = false;
    if (withFotos && msg.includes('fotos_urls')) {
      withFotos = false;
      changed = true;
    }
    if (withMarca && msg.includes('marca')) {
      withMarca = false;
      changed = true;
    }
    if (!changed) break;
    const retry = await buildQuery(withFotos, withMarca);
    data = retry.data;
    error = retry.error;
  }

  if (error) throw new Error(translateSupabaseError(error));
  return (data || []).map((row) => ({
    ...row,
    fotos_urls: Array.isArray(row.fotos_urls) ? row.fotos_urls : [],
  }));
}

export async function registrarMovimentacao({
  tipo,
  material_id,
  quantidade,
  funcionario_id = null,
  fornecedor = null,
  observacao = null,
  data_movimentacao = null,
  fotos_urls = [],
}) {
  const qty = Number(quantidade);
  if (!material_id) throw new Error('Selecione um material.');
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Informe uma quantidade válida maior que zero.');
  }
  if (tipo === 'saida' && !funcionario_id) {
    throw new Error('Selecione o colaborador responsável pela saída.');
  }

  const isoDate = data_movimentacao
    ? new Date(data_movimentacao).toISOString()
    : new Date().toISOString();
  const cleanFotos = Array.isArray(fotos_urls) ? fotos_urls.filter(Boolean) : [];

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
      fotos_urls: tipo === 'entrada' ? cleanFotos : [],
      registrado_por: user ? user.id : null,
      data_movimentacao: isoDate,
      created_at: new Date().toISOString(),
    };
    db.movimentacoes.push(mov);
    saveDemoDb(db);
    return mov;
  }

  const baseParams = {
    p_tipo: tipo,
    p_material_id: material_id,
    p_quantidade: qty,
    p_funcionario_id: tipo === 'saida' ? funcionario_id : null,
    p_fornecedor: tipo === 'entrada' ? fornecedor || null : null,
    p_observacao: observacao || null,
    p_data_movimentacao: isoDate,
  };

  let { data, error } = await supabaseClient.rpc('registrar_movimentacao', {
    ...baseParams,
    p_fotos_urls: cleanFotos,
  });

  if (
    error &&
    (error.code === 'PGRST202' ||
      error.code === '42883' ||
      String(error.message || '').toLowerCase().includes('p_fotos_urls') ||
      String(error.message || '').toLowerCase().includes('could not find the function'))
  ) {
    const retry = await supabaseClient.rpc('registrar_movimentacao', baseParams);
    data = retry.data;
    error = retry.error;
  }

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
    const cleanObs = item.observacao ? String(item.observacao).trim() : null;
    const cleanFoto = item.foto_url ? String(item.foto_url).trim() : null;
    return {
      material_id: item.material_id,
      quantidade: Number(qty.toFixed(2)),
      observacao: cleanObs || null,
      foto_url: cleanFoto || null,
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
      observacao: null,
      foto_url: null,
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
              quantidade_devolvida: Number(item.quantidade_devolvida) || 0,
              observacao: item.observacao || null,
              foto_url: item.foto_url || null,
              material: mat
                ? {
                    id: mat.id,
                    codigo: mat.codigo,
                    nome: mat.nome,
                    marca: mat.marca || null,
                    unidade: mat.unidade,
                    categoria: mat.categoria || 'Geral',
                    localizacao: mat.localizacao || null,
                    observacao: mat.observacao || null,
                    foto_url: mat.foto_url || null,
                  }
                : null,
            };
          });
        return {
          ...nota,
          assinada: Boolean(nota.assinada),
          assinada_em: nota.assinada_em || null,
          foto_assinatura_url: nota.foto_assinatura_url || null,
          continua: Boolean(nota.continua),
          continua_em: nota.continua_em || null,
          finalizada: Boolean(nota.finalizada),
          finalizada_em: nota.finalizada_em || null,
          devolucao_registrada_em: nota.devolucao_registrada_em || null,
          devolucao_observacao: nota.devolucao_observacao || null,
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
      .sort((a, b) => compareByDateTimeDesc(a, b, 'data_saida'));

    return {
      notas,
      legacyMode: false,
      assinaturaSupported: true,
      devolucaoContinuoSupported: true,
      finalizadaSupported: true,
      itemFotoObsSupported: true,
    };
  }

  const buildSelect = ({
    withAssinatura,
    withDevolucaoContinuo,
    withFinalizada,
    withItemFotoObs,
    withMarca,
  }) => `
    id,
    numero,
    funcionario_id,
    observacao,
    ${withAssinatura ? 'assinada, assinada_em, foto_assinatura_url,' : ''}
    ${
      withDevolucaoContinuo
        ? 'continua, continua_em, devolucao_registrada_em, devolucao_observacao,'
        : ''
    }
    ${withFinalizada ? 'finalizada, finalizada_em,' : ''}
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
      ${withDevolucaoContinuo ? 'quantidade_devolvida,' : ''}
      ${withItemFotoObs ? 'observacao, foto_url,' : ''}
      ordem,
      material:materiais ( id, codigo, nome, unidade, categoria, localizacao, observacao${
        withItemFotoObs ? ', foto_url' : ''
      }${withMarca ? ', marca' : ''} )
    )
  `;

  let assinaturaSupported = true;
  let devolucaoContinuoSupported = true;
  let finalizadaSupported = true;
  let itemFotoObsSupported = true;
  let marcaSupported = true;

  const runQuery = () =>
    supabaseClient
      .from('saidas')
      .select(
        buildSelect({
          withAssinatura: assinaturaSupported,
          withDevolucaoContinuo: devolucaoContinuoSupported,
          withFinalizada: finalizadaSupported,
          withItemFotoObs: itemFotoObsSupported,
          withMarca: marcaSupported,
        })
      )
      .order('data_saida', { ascending: false })
      .order('created_at', { ascending: false })
      .order('numero', { ascending: false })
      .limit(200);

  let { data, error } = await runQuery();

  for (let attempt = 0; attempt < 5 && error; attempt += 1) {
    const msg = String(error.message || '').toLowerCase();
    let changed = false;
    if (marcaSupported && msg.includes('marca')) {
      marcaSupported = false;
      changed = true;
    }
    if (finalizadaSupported && msg.includes('finalizada')) {
      finalizadaSupported = false;
      changed = true;
    }
    if (
      itemFotoObsSupported &&
      (msg.includes('foto_url') || msg.includes('saida_itens.observacao'))
    ) {
      itemFotoObsSupported = false;
      changed = true;
    }
    if (
      devolucaoContinuoSupported &&
      (msg.includes('continua') ||
        msg.includes('devolucao') ||
        msg.includes('quantidade_devolvida'))
    ) {
      devolucaoContinuoSupported = false;
      changed = true;
    }
    if (assinaturaSupported && msg.includes('assinada')) {
      assinaturaSupported = false;
      devolucaoContinuoSupported = false;
      itemFotoObsSupported = false;
      changed = true;
    }
    if (!changed) break;
    const retry = await runQuery();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isMissingNotasSchemaError(error)) {
      const legacySaidas = await listMovimentacoes('saida');
      return {
        notas: groupLegacyMovimentacoesIntoNotas(legacySaidas),
        legacyMode: true,
        assinaturaSupported: false,
        devolucaoContinuoSupported: false,
        finalizadaSupported: false,
        itemFotoObsSupported: false,
      };
    }
    throw new Error(translateSupabaseError(error));
  }

  const notas = (data || [])
    .map((n) => ({
      ...n,
      assinada: Boolean(n.assinada),
      assinada_em: n.assinada_em || null,
      foto_assinatura_url: n.foto_assinatura_url || null,
      continua: Boolean(n.continua),
      continua_em: n.continua_em || null,
      finalizada: Boolean(n.finalizada),
      finalizada_em: n.finalizada_em || null,
      devolucao_registrada_em: n.devolucao_registrada_em || null,
      devolucao_observacao: n.devolucao_observacao || null,
      itens: [...(n.itens || [])]
        .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
        .map((i) => ({
          ...i,
          quantidade: Number(i.quantidade),
          quantidade_devolvida: Number(i.quantidade_devolvida) || 0,
          observacao: i.observacao || null,
          foto_url: i.foto_url || null,
        })),
      legacy: false,
    }))
    .sort((a, b) => compareByDateTimeDesc(a, b, 'data_saida'));

  return {
    notas,
    legacyMode: false,
    assinaturaSupported,
    devolucaoContinuoSupported,
    finalizadaSupported,
    itemFotoObsSupported,
  };
}

function buildDestinoFlags(destino) {
  const nowIso = new Date().toISOString();
  if (destino === 'continuo') {
    return {
      assinada: true,
      assinada_em: nowIso,
      continua: true,
      continua_em: nowIso,
    };
  }
  if (destino === 'assinadas') {
    return {
      assinada: true,
      assinada_em: nowIso,
      continua: false,
      continua_em: null,
    };
  }
  return {
    assinada: false,
    assinada_em: null,
    continua: false,
    continua_em: null,
  };
}

async function applyDestinoNotaSupabase(saidaId, destino) {
  if (!saidaId || !destino) return;
  const flags = buildDestinoFlags(destino);
  const { error } = await supabaseClient
    .from('saidas')
    .update(flags)
    .eq('id', saidaId);

  if (!error) return;
  const msg = String(error.message || '').toLowerCase();
  // Fallback se a coluna continua ainda não existir
  if (msg.includes('continua') && !msg.includes('assinada')) {
    const { error: err2 } = await supabaseClient
      .from('saidas')
      .update({ assinada: flags.assinada, assinada_em: flags.assinada_em })
      .eq('id', saidaId);
    if (err2 && !String(err2.message || '').toLowerCase().includes('assinada')) {
      throw new Error(translateSupabaseError(err2));
    }
    return;
  }
  if (!msg.includes('assinada') && !msg.includes('continua')) {
    throw new Error(translateSupabaseError(error));
  }
}

export async function criarNotaSaida({
  funcionario_id,
  itens,
  observacao = null,
  data_saida = null,
  destino = 'nao_assinadas',
}) {
  if (!funcionario_id) {
    throw new Error('Selecione o colaborador responsável pela saída.');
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
    const destinoFlags = buildDestinoFlags(destino);

    const nota = {
      id: generateId(),
      numero,
      funcionario_id,
      observacao: cleanObs,
      ...destinoFlags,
      foto_assinatura_url: null,
      devolucao_registrada_em: null,
      devolucao_observacao: null,
      registrado_por: user ? user.id : null,
      data_saida: isoDate,
      created_at: new Date().toISOString(),
      itens: normalizedItems.map((item, ordem) => ({
        id: generateId(),
        material_id: item.material_id,
        quantidade: item.quantidade,
        quantidade_devolvida: 0,
        observacao: item.observacao || null,
        foto_url: item.foto_url || null,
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

  if (!error) {
    if (data && destino && destino !== 'nao_assinadas') {
      await applyDestinoNotaSupabase(data, destino);
    }
    return data;
  }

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
  { funcionario_id, itens, observacao = null, data_saida = null, destino = null }
) {
  if (!funcionario_id) {
    throw new Error('Selecione o colaborador responsável pela saída.');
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
      const netOut = Math.max(0, Number(i.quantidade) - (Number(i.quantidade_devolvida) || 0));
      oldTotals.set(
        i.material_id,
        Number(((oldTotals.get(i.material_id) || 0) + netOut).toFixed(2))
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
    nota.devolucao_registrada_em = null;
    nota.devolucao_observacao = null;
    if (destino) {
      Object.assign(nota, buildDestinoFlags(destino));
    }
    nota.itens = normalizedItems.map((item, ordem) => ({
      id: generateId(),
      material_id: item.material_id,
      quantidade: item.quantidade,
      quantidade_devolvida: 0,
      observacao: item.observacao || null,
      foto_url: item.foto_url || null,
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

  if (destino) {
    await applyDestinoNotaSupabase(saidaId, destino);
  }
  return data;
}

export async function registrarDevolucaoNotaSaida(
  saidaId,
  { itens, observacao = null, finalizar = false }
) {
  if (!saidaId) throw new Error('Nota de saída inválida.');
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new Error('Informe os itens para registrar a devolução.');
  }

  const normalized = itens.map((item) => {
    const qty = Number(item.quantidade_devolvida);
    if (!item.item_id) throw new Error('Item da nota inválido.');
    if (!Number.isFinite(qty) || qty < 0) {
      throw new Error('Informe uma quantidade devolvida válida (0 ou maior).');
    }
    return {
      item_id: item.item_id,
      quantidade_devolvida: Number(qty.toFixed(2)),
    };
  });

  const cleanObs = observacao ? observacao.trim() : null;

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const nota = (db.saidas || []).find((n) => n.id === saidaId);
    if (!nota) throw new Error('Nota de saída não encontrada.');

    for (const entry of normalized) {
      const item = (nota.itens || []).find((i) => i.id === entry.item_id);
      if (!item) throw new Error('Item da nota não encontrado.');
      if (entry.quantidade_devolvida > Number(item.quantidade)) {
        throw new Error(
          `A quantidade devolvida (${entry.quantidade_devolvida}) não pode ultrapassar a saída (${item.quantidade}).`
        );
      }
      const delta = Number(
        (entry.quantidade_devolvida - (Number(item.quantidade_devolvida) || 0)).toFixed(2)
      );
      if (delta < 0) {
        const mat = db.materiais.find((m) => m.id === item.material_id);
        if (mat && Number(mat.quantidade_atual) < Math.abs(delta)) {
          throw new Error(
            `Estoque insuficiente para reduzir a devolução de "${mat.nome}".`
          );
        }
      }
    }

    for (const entry of normalized) {
      const item = (nota.itens || []).find((i) => i.id === entry.item_id);
      const delta = Number(
        (entry.quantidade_devolvida - (Number(item.quantidade_devolvida) || 0)).toFixed(2)
      );
      if (delta !== 0) {
        const mat = db.materiais.find((m) => m.id === item.material_id);
        if (mat) {
          mat.quantidade_atual = Number((Number(mat.quantidade_atual) + delta).toFixed(2));
        }
      }
      item.quantidade_devolvida = entry.quantidade_devolvida;
    }

    const temDevolucao = (nota.itens || []).some(
      (i) => (Number(i.quantidade_devolvida) || 0) > 0
    );
    nota.devolucao_registrada_em = temDevolucao ? new Date().toISOString() : null;
    nota.devolucao_observacao = cleanObs;
    if (finalizar) {
      nota.finalizada = true;
      nota.finalizada_em = new Date().toISOString();
      nota.assinada = true;
      nota.continua = false;
      nota.continua_em = null;
    }
    saveDemoDb(db);
    return nota.id;
  }

  const { data, error } = await supabaseClient.rpc('registrar_devolucao_nota_saida', {
    p_saida_id: saidaId,
    p_itens: normalized,
    p_observacao: cleanObs,
  });

  if (error) {
    if (
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      String(error.message || '').toLowerCase().includes('registrar_devolucao_nota_saida')
    ) {
      throw new Error(
        'Execute o SQL supabase/migration_devolucao_continuo.sql no Supabase para habilitar o controle de Devolução/Finalização.'
      );
    }
    throw new Error(translateSupabaseError(error));
  }

  if (finalizar) {
    await atualizarStatusFinalizadaNota(saidaId, true);
  }
  return data;
}

export async function atualizarStatusFinalizadaNota(notaId, finalizada = true) {
  if (!notaId) throw new Error('Nota de saída inválida.');
  const nowIso = new Date().toISOString();
  const payload = finalizada
    ? {
        finalizada: true,
        finalizada_em: nowIso,
        assinada: true,
        continua: false,
        continua_em: null,
      }
    : {
        finalizada: false,
        finalizada_em: null,
      };

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const target = (db.saidas || []).find((n) => n.id === notaId);
    if (!target) throw new Error('Nota não encontrada.');
    Object.assign(target, payload);
    saveDemoDb(db);
    return target;
  }

  const { data, error } = await supabaseClient
    .from('saidas')
    .update(payload)
    .eq('id', notaId)
    .select('id, finalizada, finalizada_em, continua')
    .single();

  if (error) {
    if (String(error.message || '').toLowerCase().includes('finalizada')) {
      throw new Error(
        'Execute o SQL supabase/migration_notas_finalizadas.sql no Supabase para ativar a aba Finalizadas.'
      );
    }
    throw new Error(translateSupabaseError(error));
  }
  return data;
}

export async function atualizarStatusContinuoNota(notaId, continua = true) {
  if (!notaId) throw new Error('Nota de saída inválida.');
  const payload = {
    continua: Boolean(continua),
    continua_em: continua ? new Date().toISOString() : null,
  };

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const target = (db.saidas || []).find((n) => n.id === notaId);
    if (!target) throw new Error('Nota não encontrada.');
    Object.assign(target, payload);
    saveDemoDb(db);
    return target;
  }

  const { data, error } = await supabaseClient
    .from('saidas')
    .update(payload)
    .eq('id', notaId)
    .select('id, continua, continua_em')
    .single();

  if (error) {
    if (String(error.message || '').toLowerCase().includes('continua')) {
      throw new Error(
        'Execute o SQL supabase/migration_devolucao_continuo.sql no Supabase para habilitar a aba Contínuo.'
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
      const pendente = Math.max(
        0,
        Number(item.quantidade) - (Number(item.quantidade_devolvida) || 0)
      );
      if (mat && pendente > 0) {
        mat.quantidade_atual = Number(
          (Number(mat.quantidade_atual) + pendente).toFixed(2)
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

// ============================================================================
// ASSINATURA E FOTO NAS NOTAS (MATERIAIS E EPI)
// ============================================================================

export function compressImageFile(file, maxDimension = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      reject(new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida ou corrompida.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob(
          (blob) => {
            resolve({ blob, dataUrl });
          },
          'image/jpeg',
          quality
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadNotaFoto(notaId, file, prefix = 'nota') {
  const { blob, dataUrl } = await compressImageFile(file);

  if (currentMode === 'demo' || !supabaseClient) {
    return dataUrl;
  }

  const rand = Math.random().toString(36).slice(2, 7);
  const filePath = `${prefix}/${notaId}_${Date.now()}_${rand}.jpg`;
  const { error: uploadErr } = await supabaseClient.storage
    .from('notas-fotos')
    .upload(filePath, blob, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (uploadErr) {
    // Fallback para dataUrl caso o bucket ainda não tenha sido criado
    return dataUrl;
  }

  const { data } = supabaseClient.storage.from('notas-fotos').getPublicUrl(filePath);
  return (data && data.publicUrl) || dataUrl;
}

export async function uploadMultiplasFotos(refId, files, prefix = 'entrada') {
  const list = Array.from(files || []).filter(Boolean);
  if (list.length === 0) return [];
  const safeRef = refId || generateId();
  const urls = [];
  for (let i = 0; i < list.length; i += 1) {
    const url = await uploadNotaFoto(`${safeRef}_${i + 1}`, list[i], prefix);
    if (url) urls.push(url);
  }
  return urls;
}

export async function atualizarAssinaturaNota(
  notaId,
  { assinada, foto_assinatura_url },
  tableName = 'saidas'
) {
  const updatePayload = {};
  if (typeof assinada === 'boolean') {
    updatePayload.assinada = assinada;
    updatePayload.assinada_em = assinada ? new Date().toISOString() : null;
  }
  if (foto_assinatura_url !== undefined) {
    updatePayload.foto_assinatura_url = foto_assinatura_url || null;
  }

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const list = tableName === 'epi_saidas' ? db.epi_saidas || [] : db.saidas || [];
    const target = list.find((n) => n.id === notaId);
    if (!target) throw new Error('Nota não encontrada.');
    Object.assign(target, updatePayload);
    saveDemoDb(db);
    return target;
  }

  const { data, error } = await supabaseClient
    .from(tableName)
    .update(updatePayload)
    .eq('id', notaId)
    .select('id, assinada, assinada_em, foto_assinatura_url')
    .single();

  if (error) {
    if (String(error.message || '').toLowerCase().includes('assinada')) {
      throw new Error(
        'Execute o SQL supabase/migration_epi_relatorio_assinatura.sql no Supabase para habilitar Assinatura e Foto nas notas.'
      );
    }
    throw new Error(translateSupabaseError(error));
  }
  return data;
}

// ============================================================================
// MÓDULO EPI (CATÁLOGO, ENTRADAS, KITS E SAÍDAS SEPARADAS DE MATERIAIS)
// ============================================================================

function ensureDemoEpiStructures(db) {
  if (!Array.isArray(db.epis)) {
    const now = Date.now();
    const hour = 3600 * 1000;
    const e1 = 'demo-epi-1';
    const e2 = 'demo-epi-2';
    const e3 = 'demo-epi-3';
    db.epis = [
      {
        id: e1,
        codigo: 'EPI-CAP',
        ca: 'CA 31469',
        nome: 'Capacete de Segurança Aba Frontal',
        tamanho: 'Único',
        unidade: 'un',
        valor_unitario: 38.5,
        quantidade_atual: 18,
        estoque_minimo: 5,
        localizacao: 'Armário EPI 1',
        observacao: 'Com jugular',
        ativo: true,
        created_at: new Date(now - 20 * hour).toISOString(),
      },
      {
        id: e2,
        codigo: 'EPI-BOT',
        ca: 'CA 42150',
        nome: 'Botina de Segurança com Biqueira',
        tamanho: '41',
        unidade: 'par',
        valor_unitario: 129.9,
        quantidade_atual: 12,
        estoque_minimo: 4,
        localizacao: 'Armário EPI 2',
        observacao: 'Couro nobuck',
        ativo: true,
        created_at: new Date(now - 19 * hour).toISOString(),
      },
      {
        id: e3,
        codigo: 'EPI-LUV',
        ca: 'CA 35112',
        nome: 'Luva Nitrílica Tátil',
        tamanho: 'G',
        unidade: 'par',
        valor_unitario: 6.0,
        quantidade_atual: 200,
        estoque_minimo: 20,
        localizacao: 'Gaveta EPI 1',
        observacao: 'Uso geral em obra',
        ativo: true,
        created_at: new Date(now - 18 * hour).toISOString(),
      },
    ];
    db.epi_entradas = [
      {
        id: 'demo-ee-1',
        epi_id: e3,
        quantidade: 100,
        valor_unitario: 5.0,
        valor_total: 500.0,
        fornecedor: 'SegurMax — NF 101',
        observacao: '1ª compra (R$ 5,00/par)',
        fotos_urls: [],
        registrado_por: 'demo-user-admin',
        data_entrada: new Date(now - 72 * hour).toISOString(),
      },
      {
        id: 'demo-ee-2',
        epi_id: e3,
        quantidade: 100,
        valor_unitario: 6.0,
        valor_total: 600.0,
        fornecedor: 'SegurMax — NF 214',
        observacao: '2ª compra com reajuste (R$ 6,00/par)',
        fotos_urls: [],
        registrado_por: 'demo-user-admin',
        data_entrada: new Date(now - 24 * hour).toISOString(),
      },
      {
        id: 'demo-ee-3',
        epi_id: e2,
        quantidade: 12,
        valor_unitario: 129.9,
        valor_total: 1558.8,
        fornecedor: 'Calçados Obra Segura — NF 880',
        observacao: 'Lote inicial de botinas',
        fotos_urls: [],
        registrado_por: 'demo-user-almox',
        data_entrada: new Date(now - 48 * hour).toISOString(),
      },
      {
        id: 'demo-ee-4',
        epi_id: e1,
        quantidade: 18,
        valor_unitario: 38.5,
        valor_total: 693.0,
        fornecedor: 'Proteção Total — NF 502',
        observacao: 'Capacetes com jugular',
        fotos_urls: [],
        registrado_por: 'demo-user-admin',
        data_entrada: new Date(now - 30 * hour).toISOString(),
      },
    ];
    db.epi_kits = [
      {
        id: 'demo-kit-1',
        nome: 'Kit Admissão Padrão',
        descricao: 'Kit básico para novos colaboradores em obra',
        ativo: true,
        created_at: new Date(now - 15 * hour).toISOString(),
        itens: [
          { id: 'demo-ki-1', epi_id: e1, quantidade: 1, ordem: 0 },
          { id: 'demo-ki-2', epi_id: e2, quantidade: 1, ordem: 1 },
          { id: 'demo-ki-3', epi_id: e3, quantidade: 2, ordem: 2 },
        ],
      },
    ];
    db.epi_saidas = [];
    db.nextEpiNotaNumero = 1;
    saveDemoDb(db);
  }
  return db;
}

function isMissingEpiSchemaError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    msg.includes('public.epis') ||
    msg.includes('public.epi_kits') ||
    msg.includes('public.epi_saidas')
  );
}

export async function listEpiBundle() {
  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    const epis = [...db.epis]
      .map((e) => ({ ...e, valor_unitario: Number(e.valor_unitario) || 0 }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

    const entradas = (db.epi_entradas || [])
      .map((ent) => {
        const epi = db.epis.find((e) => e.id === ent.epi_id) || null;
        const autor = db.profiles.find((p) => p.id === ent.registrado_por) || null;
        const qty = Number(ent.quantidade) || 0;
        const unit = Number(ent.valor_unitario) || 0;
        const total =
          ent.valor_total !== undefined && ent.valor_total !== null
            ? Number(ent.valor_total)
            : Number((qty * unit).toFixed(2));
        return {
          ...ent,
          quantidade: qty,
          valor_unitario: unit,
          valor_total: total,
          fotos_urls: Array.isArray(ent.fotos_urls) ? ent.fotos_urls : [],
          epi: epi
            ? {
                id: epi.id,
                codigo: epi.codigo,
                ca: epi.ca,
                nome: epi.nome,
                marca: epi.marca || null,
                tamanho: epi.tamanho,
                unidade: epi.unidade,
                valor_unitario: Number(epi.valor_unitario) || 0,
              }
            : null,
          registrado_por_profile: autor
            ? { id: autor.id, nome: autor.nome, cargo: autor.cargo }
            : null,
        };
      })
      .sort((a, b) => new Date(b.data_entrada) - new Date(a.data_entrada));

    const kits = (db.epi_kits || [])
      .map((k) => ({
        ...k,
        itens: [...(k.itens || [])]
          .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
          .map((item) => {
            const tipo = item.tipo === 'variado' ? 'variado' : 'fixo';
            const epi =
              tipo === 'fixo' && item.epi_id
                ? db.epis.find((e) => e.id === item.epi_id) || null
                : null;
            return {
              ...item,
              tipo,
              epi_id: tipo === 'fixo' ? item.epi_id || null : null,
              categoria_id: tipo === 'variado' ? item.categoria_id || null : null,
              subcategoria_id: tipo === 'variado' ? item.subcategoria_id || null : null,
              categoria_nome: tipo === 'variado' ? item.categoria_nome || null : null,
              subcategoria_nome: tipo === 'variado' ? item.subcategoria_nome || null : null,
              quantidade: Number(item.quantidade),
              epi: epi
                ? {
                    id: epi.id,
                    codigo: epi.codigo,
                    ca: epi.ca,
                    nome: epi.nome,
                    marca: epi.marca || null,
                    tamanho: epi.tamanho,
                    unidade: epi.unidade,
                    quantidade_atual: Number(epi.quantidade_atual),
                  }
                : null,
            };
          }),
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

    const saidas = (db.epi_saidas || [])
      .map((nota) => {
        const func = db.funcionarios.find((f) => f.id === nota.funcionario_id) || null;
        const autor = db.profiles.find((p) => p.id === nota.registrado_por) || null;
        return {
          ...nota,
          assinada: Boolean(nota.assinada),
          assinada_em: nota.assinada_em || null,
          foto_assinatura_url: nota.foto_assinatura_url || null,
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
          itens: [...(nota.itens || [])]
            .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
            .map((item) => {
              const epi = db.epis.find((e) => e.id === item.epi_id) || null;
              return {
                ...item,
                quantidade: Number(item.quantidade),
                observacao: item.observacao || null,
                foto_url: item.foto_url || null,
                epi: epi
                  ? {
                      id: epi.id,
                      codigo: epi.codigo,
                      ca: epi.ca,
                      nome: epi.nome,
                      marca: epi.marca || null,
                      tamanho: epi.tamanho,
                      unidade: epi.unidade,
                      localizacao: epi.localizacao || null,
                      observacao: epi.observacao || null,
                      foto_url: epi.foto_url || null,
                    }
                  : null,
              };
            }),
        };
      })
      .sort((a, b) => compareByDateTimeDesc(a, b, 'data_saida'));

    return {
      epis,
      entradas,
      kits,
      saidas,
      schemaReady: true,
      precosFotosReady: true,
      itemFotoObsReady: true,
    };
  }

  const fetchEntradas = async (withExtras, withMarca) =>
    supabaseClient
      .from('epi_entradas')
      .select(
        `
        id,
        epi_id,
        quantidade,
        ${withExtras ? 'valor_unitario, valor_total, fotos_urls,' : ''}
        fornecedor,
        observacao,
        registrado_por,
        data_entrada,
        created_at,
        epi:epis ( id, codigo, ca, nome, tamanho, unidade${withMarca ? ', marca' : ''} ),
        registrado_por_profile:profiles!epi_entradas_registrado_por_fkey ( id, nome, cargo )
      `
      )
      .order('data_entrada', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(400);

  const fetchKits = async (withMarca, withVariados) =>
    supabaseClient
      .from('epi_kits')
      .select(
        `
        id,
        nome,
        descricao,
        ativo,
        created_at,
        itens:epi_kit_itens (
          id,
          ${withVariados ? 'tipo, categoria_id, subcategoria_id, categoria_nome, subcategoria_nome,' : ''}
          epi_id,
          quantidade,
          ordem,
          epi:epis ( id, codigo, ca, nome, tamanho, unidade, quantidade_atual${
            withMarca ? ', marca' : ''
          } )
        )
      `
      )
      .order('nome', { ascending: true });

  const fetchSaidas = async (withItemFotoObs, withMarca) =>
    supabaseClient
      .from('epi_saidas')
      .select(
        `
        id,
        numero,
        funcionario_id,
        kit_id,
        kit_nome,
        observacao,
        assinada,
        assinada_em,
        foto_assinatura_url,
        registrado_por,
        data_saida,
        created_at,
        funcionario:funcionarios ( id, nome, matricula, cargo, setor ),
        registrado_por_profile:profiles!epi_saidas_registrado_por_fkey ( id, nome, cargo ),
        itens:epi_saida_itens (
          id,
          epi_id,
          quantidade,
          ${withItemFotoObs ? 'observacao, foto_url,' : ''}
          ordem,
          epi:epis ( id, codigo, ca, nome, tamanho, unidade, localizacao, observacao${
            withItemFotoObs ? ', foto_url' : ''
          }${withMarca ? ', marca' : ''} )
        )
      `
      )
      .order('data_saida', { ascending: false })
      .order('created_at', { ascending: false })
      .order('numero', { ascending: false })
      .limit(200);

  const [episRes, entradasInitialRes, kitsInitialRes, saidasInitialRes] = await Promise.all([
    supabaseClient.from('epis').select('*').order('nome', { ascending: true }),
    fetchEntradas(true, true),
    fetchKits(true, true),
    fetchSaidas(true, true),
  ]);

  let entradasRes = entradasInitialRes;
  let precosFotosReady = true;
  let entradasWithMarca = true;
  for (let attempt = 0; attempt < 2 && entradasRes.error; attempt += 1) {
    const msg = String(entradasRes.error.message || '').toLowerCase();
    let changed = false;
    if (
      precosFotosReady &&
      (msg.includes('valor_unitario') ||
        msg.includes('valor_total') ||
        msg.includes('fotos_urls'))
    ) {
      precosFotosReady = false;
      changed = true;
    }
    if (entradasWithMarca && msg.includes('marca')) {
      entradasWithMarca = false;
      changed = true;
    }
    if (!changed) break;
    entradasRes = await fetchEntradas(precosFotosReady, entradasWithMarca);
  }

  let kitsRes = kitsInitialRes;
  let kitsWithMarca = true;
  let kitsVariadosReady = true;
  for (let attempt = 0; attempt < 2 && kitsRes.error; attempt += 1) {
    const msg = String(kitsRes.error.message || '').toLowerCase();
    let changed = false;
    if (kitsWithMarca && msg.includes('marca')) {
      kitsWithMarca = false;
      changed = true;
    }
    if (
      kitsVariadosReady &&
      (msg.includes('tipo') ||
        msg.includes('categoria_id') ||
        msg.includes('subcategoria_id') ||
        msg.includes('categoria_nome'))
    ) {
      kitsVariadosReady = false;
      changed = true;
    }
    if (!changed) break;
    kitsRes = await fetchKits(kitsWithMarca, kitsVariadosReady);
  }

  let saidasRes = saidasInitialRes;
  let itemFotoObsReady = true;
  let saidasWithMarca = true;
  for (let attempt = 0; attempt < 2 && saidasRes.error; attempt += 1) {
    const msg = String(saidasRes.error.message || '').toLowerCase();
    let changed = false;
    if (
      itemFotoObsReady &&
      (msg.includes('foto_url') || msg.includes('epi_saida_itens.observacao'))
    ) {
      itemFotoObsReady = false;
      changed = true;
    }
    if (saidasWithMarca && msg.includes('marca')) {
      saidasWithMarca = false;
      changed = true;
    }
    if (!changed) break;
    saidasRes = await fetchSaidas(itemFotoObsReady, saidasWithMarca);
  }

  if (episRes.error || kitsRes.error || saidasRes.error || entradasRes.error) {
    const firstErr = episRes.error || kitsRes.error || saidasRes.error || entradasRes.error;
    if (isMissingEpiSchemaError(firstErr)) {
      return {
        epis: [],
        entradas: [],
        kits: [],
        saidas: [],
        schemaReady: false,
        precosFotosReady: false,
        itemFotoObsReady: false,
        kitsVariadosReady: false,
      };
    }
    throw new Error(translateSupabaseError(firstErr));
  }

  const epis = (episRes.data || []).map((e) => ({
    ...e,
    valor_unitario: Number(e.valor_unitario) || 0,
    foto_url: e.foto_url || null,
  }));

  const entradas = (entradasRes.data || []).map((ent) => {
    const qty = Number(ent.quantidade) || 0;
    const unit = Number(ent.valor_unitario) || 0;
    const total =
      ent.valor_total !== undefined && ent.valor_total !== null
        ? Number(ent.valor_total)
        : Number((qty * unit).toFixed(2));
    return {
      ...ent,
      quantidade: qty,
      valor_unitario: unit,
      valor_total: total,
      fotos_urls: Array.isArray(ent.fotos_urls) ? ent.fotos_urls : [],
    };
  });

  const kits = (kitsRes.data || []).map((k) => ({
    ...k,
    itens: [...(k.itens || [])]
      .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
      .map((i) => ({
        ...i,
        tipo: i.tipo === 'variado' ? 'variado' : 'fixo',
        categoria_id: i.categoria_id || null,
        subcategoria_id: i.subcategoria_id || null,
        categoria_nome: i.categoria_nome || null,
        subcategoria_nome: i.subcategoria_nome || null,
        quantidade: Number(i.quantidade),
      })),
  }));

  const saidas = (saidasRes.data || [])
    .map((n) => ({
      ...n,
      assinada: Boolean(n.assinada),
      assinada_em: n.assinada_em || null,
      foto_assinatura_url: n.foto_assinatura_url || null,
      itens: [...(n.itens || [])]
        .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
        .map((i) => ({
          ...i,
          quantidade: Number(i.quantidade),
          observacao: i.observacao || null,
          foto_url: i.foto_url || null,
        })),
    }))
    .sort((a, b) => compareByDateTimeDesc(a, b, 'data_saida'));

  return {
    epis,
    entradas,
    kits,
    saidas,
    schemaReady: true,
    precosFotosReady,
    itemFotoObsReady,
    kitsVariadosReady,
  };
}

export async function listEpisReadOnly() {
  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    return [...(db.epis || [])]
      .map((e) => ({ ...e, valor_unitario: Number(e.valor_unitario) || 0 }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  const { data, error } = await supabaseClient
    .from('epis')
    .select('*')
    .order('nome', { ascending: true });

  if (error) {
    if (isMissingEpiSchemaError(error)) return [];
    return [];
  }
  return (data || []).map((e) => ({
    ...e,
    valor_unitario: Number(e.valor_unitario) || 0,
    foto_url: e.foto_url || null,
  }));
}

export async function saveEpi(payload, id = null) {
  const valorUnitario = Math.max(
    0,
    Number(Number(payload.valor_unitario || 0).toFixed(2)) || 0
  );
  const cleanPayload = {
    codigo: payload.codigo ? payload.codigo.trim().toUpperCase() : null,
    codigo_barras: payload.codigo_barras ? payload.codigo_barras.trim() : null,
    ca: payload.ca ? payload.ca.trim() : null,
    nome: payload.nome.trim(),
    marca: payload.marca ? payload.marca.trim() : null,
    categoria: payload.categoria ? payload.categoria.trim() : null,
    categoria_id: payload.categoria_id ? String(payload.categoria_id).trim() : null,
    subcategoria: payload.subcategoria ? payload.subcategoria.trim() : null,
    subcategoria_id: payload.subcategoria_id ? String(payload.subcategoria_id).trim() : null,
    tamanho: payload.tamanho ? payload.tamanho.trim() : null,
    unidade: payload.unidade ? payload.unidade.trim() : 'un',
    valor_unitario: valorUnitario,
    estoque_minimo: Math.max(0, Number(payload.estoque_minimo) || 0),
    localizacao: payload.localizacao ? payload.localizacao.trim() : null,
    observacao: payload.observacao ? payload.observacao.trim() : null,
  };
  if (payload.foto_url !== undefined) {
    cleanPayload.foto_url = payload.foto_url ? String(payload.foto_url).trim() : null;
  }
  if (id && payload.quantidade_atual !== undefined && payload.quantidade_atual !== '') {
    const novaQtd = Number(payload.quantidade_atual);
    if (!Number.isFinite(novaQtd) || novaQtd < 0) {
      throw new Error('Informe uma quantidade válida (zero ou maior).');
    }
    cleanPayload.quantidade_atual = Number(novaQtd.toFixed(2));
  }

  if (!cleanPayload.nome) throw new Error('Informe o nome do EPI.');
  const estoqueInicial = Math.max(0, Number(payload.estoque_inicial) || 0);

  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    if (id) {
      const idx = db.epis.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('EPI não encontrado.');
      db.epis[idx] = { ...db.epis[idx], ...cleanPayload };
      saveDemoDb(db);
      return db.epis[idx];
    }
    const item = {
      id: generateId(),
      foto_url: null,
      ...cleanPayload,
      quantidade_atual: 0,
      ativo: true,
      created_at: new Date().toISOString(),
    };
    db.epis.push(item);
    saveDemoDb(db);

    if (estoqueInicial > 0) {
      await registrarEntradaEpi({
        epi_id: item.id,
        quantidade: estoqueInicial,
        valor_unitario: valorUnitario,
        fornecedor: 'Estoque inicial',
        observacao: 'Saldo inicial no cadastro do EPI',
      });
    }
    return item;
  }

  const optionalCols = [
    'foto_url',
    'valor_unitario',
    'marca',
    'codigo_barras',
    'categoria_id',
    'subcategoria_id',
    'subcategoria',
    'categoria',
  ];
  const stripUnsupported = (obj, errMsg) => {
    const next = { ...obj };
    optionalCols.forEach((col) => {
      if (errMsg.includes(col)) delete next[col];
    });
    return next;
  };
  const hasUnsupportedColErr = (errMsg) =>
    optionalCols.some((col) => errMsg.includes(col));

  if (id) {
    let payloadToSend = { ...cleanPayload };
    let { data, error } = await supabaseClient
      .from('epis')
      .update(payloadToSend)
      .eq('id', id)
      .select('*')
      .single();
    for (let attempt = 0; attempt < optionalCols.length && error; attempt += 1) {
      const msg = String(error.message || '').toLowerCase();
      if (!hasUnsupportedColErr(msg)) break;
      payloadToSend = stripUnsupported(payloadToSend, msg);
      const retry = await supabaseClient
        .from('epis')
        .update(payloadToSend)
        .eq('id', id)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw new Error(translateSupabaseError(error));
    return data;
  }

  const user = await getCurrentUser();
  let insertPayload = {
    ...cleanPayload,
    quantidade_atual: 0,
    created_by: user ? user.id : null,
  };
  let { data, error } = await supabaseClient
    .from('epis')
    .insert(insertPayload)
    .select('*')
    .single();

  for (let attempt = 0; attempt < optionalCols.length && error; attempt += 1) {
    const msg = String(error.message || '').toLowerCase();
    if (!hasUnsupportedColErr(msg)) break;
    insertPayload = stripUnsupported(insertPayload, msg);
    const retry = await supabaseClient
      .from('epis')
      .insert(insertPayload)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) throw new Error(translateSupabaseError(error));

  if (estoqueInicial > 0) {
    await registrarEntradaEpi({
      epi_id: data.id,
      quantidade: estoqueInicial,
      valor_unitario: valorUnitario,
      fornecedor: 'Estoque inicial',
      observacao: 'Saldo inicial no cadastro do EPI',
    });
  }
  return data;
}

export async function deleteEpi(epiId) {
  if (!epiId) throw new Error('EPI inválido.');

  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    const linked = (db.epi_saidas || []).filter((n) =>
      (n.itens || []).some((i) => i.epi_id === epiId)
    );
    if (linked.length > 0) {
      throw new Error(
        'Não é possível apagar este EPI porque ele consta em Notas de Saída de EPI.'
      );
    }
    db.epi_kits.forEach((k) => {
      k.itens = (k.itens || []).filter((i) => i.epi_id !== epiId);
    });
    db.epi_entradas = (db.epi_entradas || []).filter((ent) => ent.epi_id !== epiId);
    db.epis = db.epis.filter((e) => e.id !== epiId);
    saveDemoDb(db);
    return;
  }

  const { data: linked } = await supabaseClient
    .from('epi_saida_itens')
    .select('epi_saida_id, saida:epi_saidas ( numero )')
    .eq('epi_id', epiId)
    .limit(5);

  if (Array.isArray(linked) && linked.length > 0) {
    const nums = [
      ...new Set(
        linked
          .map((r) =>
            r.saida && r.saida.numero
              ? `#${String(r.saida.numero).padStart(4, '0')}`
              : null
          )
          .filter(Boolean)
      ),
    ];
    throw new Error(
      `Este EPI está vinculado a Notas de Saída de EPI${
        nums.length ? ` (${nums.join(', ')})` : ''
      }. Edite ou apague essas notas primeiro.`
    );
  }

  const { error } = await supabaseClient.from('epis').delete().eq('id', epiId);
  if (error) throw new Error(translateSupabaseError(error));
}

export async function registrarEntradaEpi({
  epi_id,
  quantidade,
  valor_unitario = 0,
  fornecedor = null,
  observacao = null,
  data_entrada = null,
  fotos_urls = [],
}) {
  const qty = Number(quantidade);
  if (!epi_id) throw new Error('Selecione o EPI.');
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Informe uma quantidade válida maior que zero.');
  }
  const unitPrice = Math.max(0, Number(Number(valor_unitario || 0).toFixed(2)) || 0);
  const valorTotal = Number((qty * unitPrice).toFixed(2));
  const cleanFotos = Array.isArray(fotos_urls) ? fotos_urls.filter(Boolean) : [];
  const isoDate = data_entrada
    ? new Date(data_entrada).toISOString()
    : new Date().toISOString();

  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    const user = getDemoSessionUser();
    const epi = db.epis.find((e) => e.id === epi_id);
    if (!epi) throw new Error('EPI não encontrado.');
    epi.quantidade_atual = Number((Number(epi.quantidade_atual) + qty).toFixed(2));
    if (unitPrice > 0) {
      epi.valor_unitario = unitPrice;
    }
    db.epi_entradas = db.epi_entradas || [];
    db.epi_entradas.push({
      id: generateId(),
      epi_id,
      quantidade: qty,
      valor_unitario: unitPrice,
      valor_total: valorTotal,
      fornecedor: fornecedor ? fornecedor.trim() : null,
      observacao: observacao ? observacao.trim() : null,
      fotos_urls: cleanFotos,
      registrado_por: user ? user.id : null,
      data_entrada: isoDate,
      created_at: new Date().toISOString(),
    });
    saveDemoDb(db);
    return;
  }

  const baseParams = {
    p_epi_id: epi_id,
    p_quantidade: qty,
    p_fornecedor: fornecedor || null,
    p_observacao: observacao || null,
    p_data_entrada: isoDate,
  };

  let { error } = await supabaseClient.rpc('registrar_entrada_epi', {
    ...baseParams,
    p_valor_unitario: unitPrice,
    p_fotos_urls: cleanFotos,
  });

  if (
    error &&
    (error.code === 'PGRST202' ||
      error.code === '42883' ||
      String(error.message || '').toLowerCase().includes('p_valor_unitario') ||
      String(error.message || '').toLowerCase().includes('p_fotos_urls') ||
      String(error.message || '').toLowerCase().includes('could not find the function'))
  ) {
    const retry = await supabaseClient.rpc('registrar_entrada_epi', baseParams);
    error = retry.error;
  }

  if (error) throw new Error(translateSupabaseError(error));
}

export async function saveEpiKit({ nome, descricao = null, itens }, id = null) {
  const cleanNome = (nome || '').trim();
  if (!cleanNome) throw new Error('Informe o nome do Kit.');
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new Error('Adicione pelo menos um item (fixo ou variado) ao Kit.');
  }

  const normalized = itens.map((item, idx) => {
    const tipo = item.tipo === 'variado' ? 'variado' : 'fixo';
    const qty = Number(item.quantidade);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Informe uma quantidade válida no item #${idx + 1}.`);
    }
    if (tipo === 'variado') {
      if (!item.categoria_id) {
        throw new Error(`Selecione a Categoria no item variado #${idx + 1}.`);
      }
      return {
        tipo: 'variado',
        epi_id: null,
        categoria_id: String(item.categoria_id),
        subcategoria_id: item.subcategoria_id ? String(item.subcategoria_id) : null,
        categoria_nome: item.categoria_nome ? String(item.categoria_nome).trim() : null,
        subcategoria_nome: item.subcategoria_nome
          ? String(item.subcategoria_nome).trim()
          : null,
        quantidade: Number(qty.toFixed(2)),
        ordem: idx,
      };
    }
    if (!item.epi_id) throw new Error(`Selecione o EPI fixo no item #${idx + 1}.`);
    return {
      tipo: 'fixo',
      epi_id: item.epi_id,
      categoria_id: null,
      subcategoria_id: null,
      categoria_nome: null,
      subcategoria_nome: null,
      quantidade: Number(qty.toFixed(2)),
      ordem: idx,
    };
  });

  const cleanDesc = descricao ? descricao.trim() : null;

  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    if (id) {
      const kit = db.epi_kits.find((k) => k.id === id);
      if (!kit) throw new Error('Kit não encontrado.');
      kit.nome = cleanNome;
      kit.descricao = cleanDesc;
      kit.itens = normalized.map((i) => ({ id: generateId(), ...i }));
      saveDemoDb(db);
      return kit;
    }
    const newKit = {
      id: generateId(),
      nome: cleanNome,
      descricao: cleanDesc,
      ativo: true,
      created_at: new Date().toISOString(),
      itens: normalized.map((i) => ({ id: generateId(), ...i })),
    };
    db.epi_kits.push(newKit);
    saveDemoDb(db);
    return newKit;
  }

  let kitId = id;
  if (kitId) {
    const { error } = await supabaseClient
      .from('epi_kits')
      .update({ nome: cleanNome, descricao: cleanDesc })
      .eq('id', kitId);
    if (error) throw new Error(translateSupabaseError(error));

    const { error: delErr } = await supabaseClient
      .from('epi_kit_itens')
      .delete()
      .eq('kit_id', kitId);
    if (delErr) throw new Error(translateSupabaseError(delErr));
  } else {
    const user = await getCurrentUser();
    const { data, error } = await supabaseClient
      .from('epi_kits')
      .insert({
        nome: cleanNome,
        descricao: cleanDesc,
        created_by: user ? user.id : null,
      })
      .select('id')
      .single();
    if (error) throw new Error(translateSupabaseError(error));
    kitId = data.id;
  }

  const hasVariados = normalized.some((i) => i.tipo === 'variado');
  const rows = normalized.map((i) => ({
    kit_id: kitId,
    tipo: i.tipo,
    epi_id: i.epi_id,
    categoria_id: i.categoria_id,
    subcategoria_id: i.subcategoria_id,
    categoria_nome: i.categoria_nome,
    subcategoria_nome: i.subcategoria_nome,
    quantidade: i.quantidade,
    ordem: i.ordem,
  }));

  let { error: insErr } = await supabaseClient.from('epi_kit_itens').insert(rows);
  if (insErr) {
    const msg = String(insErr.message || '').toLowerCase();
    if (
      msg.includes('tipo') ||
      msg.includes('categoria_id') ||
      msg.includes('subcategoria_id') ||
      msg.includes('not-null')
    ) {
      if (hasVariados) {
        throw new Error(
          'Execute o SQL supabase/migration_producao_kits_variados.sql no Supabase para salvar Kits com itens variados.'
        );
      }
      // Fallback para kits somente com itens fixos antes da migração
      const legacyRows = normalized.map((i) => ({
        kit_id: kitId,
        epi_id: i.epi_id,
        quantidade: i.quantidade,
        ordem: i.ordem,
      }));
      const retry = await supabaseClient.from('epi_kit_itens').insert(legacyRows);
      insErr = retry.error;
    }
  }
  if (insErr) throw new Error(translateSupabaseError(insErr));
  return { id: kitId };
}

export async function deleteEpiKit(kitId) {
  if (!kitId) throw new Error('Kit inválido.');
  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    db.epi_kits = db.epi_kits.filter((k) => k.id !== kitId);
    saveDemoDb(db);
    return;
  }
  const { error } = await supabaseClient.from('epi_kits').delete().eq('id', kitId);
  if (error) throw new Error(translateSupabaseError(error));
}

export async function criarNotaSaidaEpi({
  funcionario_id,
  itens,
  kit_id = null,
  kit_nome = null,
  observacao = null,
  data_saida = null,
}) {
  if (!funcionario_id) throw new Error('Selecione o funcionário.');
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new Error('Adicione pelo menos um EPI na saída.');
  }

  const normalized = itens.map((item, idx) => {
    const qty = Number(item.quantidade);
    if (!item.epi_id) throw new Error(`Selecione o EPI no item #${idx + 1}.`);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Informe uma quantidade válida no item #${idx + 1}.`);
    }
    const cleanItemObs = item.observacao ? String(item.observacao).trim() : null;
    const cleanItemFoto = item.foto_url ? String(item.foto_url).trim() : null;
    return {
      epi_id: item.epi_id,
      quantidade: Number(qty.toFixed(2)),
      observacao: cleanItemObs || null,
      foto_url: cleanItemFoto || null,
    };
  });

  const isoDate = data_saida
    ? new Date(data_saida).toISOString()
    : new Date().toISOString();
  const cleanObs = observacao ? observacao.trim() : null;

  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    const user = getDemoSessionUser();
    const totals = new Map();
    normalized.forEach((i) => {
      totals.set(i.epi_id, Number(((totals.get(i.epi_id) || 0) + i.quantidade).toFixed(2)));
    });
    for (const [epiId, totalQty] of totals.entries()) {
      const epi = db.epis.find((e) => e.id === epiId);
      if (!epi) throw new Error('Um dos EPIs selecionados não foi encontrado.');
      if (Number(epi.quantidade_atual) < totalQty) {
        throw new Error(
          `Estoque insuficiente para "${epi.nome}". Solicitado: ${totalQty} ${epi.unidade}, disponível: ${epi.quantidade_atual} ${epi.unidade}.`
        );
      }
    }
    for (const [epiId, totalQty] of totals.entries()) {
      const epi = db.epis.find((e) => e.id === epiId);
      epi.quantidade_atual = Number((Number(epi.quantidade_atual) - totalQty).toFixed(2));
    }
    const numero = db.nextEpiNotaNumero || 1;
    db.nextEpiNotaNumero = numero + 1;
    db.epi_saidas.push({
      id: generateId(),
      numero,
      funcionario_id,
      kit_id: kit_id || null,
      kit_nome: kit_nome || null,
      observacao: cleanObs,
      assinada: false,
      assinada_em: null,
      foto_assinatura_url: null,
      registrado_por: user ? user.id : null,
      data_saida: isoDate,
      created_at: new Date().toISOString(),
      itens: normalized.map((i, ordem) => ({ id: generateId(), ...i, ordem })),
    });
    saveDemoDb(db);
    return;
  }

  const { error } = await supabaseClient.rpc('criar_nota_saida_epi', {
    p_funcionario_id: funcionario_id,
    p_itens: normalized,
    p_kit_id: kit_id || null,
    p_kit_nome: kit_nome || null,
    p_observacao: cleanObs,
    p_data_saida: isoDate,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function atualizarNotaSaidaEpi(
  epiSaidaId,
  { funcionario_id, itens, observacao = null, data_saida = null }
) {
  if (!funcionario_id) throw new Error('Selecione o funcionário.');
  const normalized = (itens || []).map((item, idx) => {
    const qty = Number(item.quantidade);
    if (!item.epi_id) throw new Error(`Selecione o EPI no item #${idx + 1}.`);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Informe uma quantidade válida no item #${idx + 1}.`);
    }
    const cleanItemObs = item.observacao ? String(item.observacao).trim() : null;
    const cleanItemFoto = item.foto_url ? String(item.foto_url).trim() : null;
    return {
      epi_id: item.epi_id,
      quantidade: Number(qty.toFixed(2)),
      observacao: cleanItemObs || null,
      foto_url: cleanItemFoto || null,
    };
  });
  if (normalized.length === 0) throw new Error('A nota deve ter pelo menos 1 EPI.');

  const isoDate = data_saida
    ? new Date(data_saida).toISOString()
    : new Date().toISOString();
  const cleanObs = observacao ? observacao.trim() : null;

  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    const nota = (db.epi_saidas || []).find((n) => n.id === epiSaidaId);
    if (!nota) throw new Error('Nota de EPI não encontrada.');

    const oldTotals = new Map();
    (nota.itens || []).forEach((i) => {
      oldTotals.set(i.epi_id, (oldTotals.get(i.epi_id) || 0) + Number(i.quantidade));
    });
    const newTotals = new Map();
    normalized.forEach((i) => {
      newTotals.set(i.epi_id, (newTotals.get(i.epi_id) || 0) + i.quantidade);
    });
    const allIds = new Set([...oldTotals.keys(), ...newTotals.keys()]);
    for (const epiId of allIds) {
      const delta = Number(((newTotals.get(epiId) || 0) - (oldTotals.get(epiId) || 0)).toFixed(2));
      if (delta === 0) continue;
      const epi = db.epis.find((e) => e.id === epiId);
      if (!epi) throw new Error('EPI não encontrado.');
      if (delta > 0 && Number(epi.quantidade_atual) < delta) {
        throw new Error(`Estoque insuficiente para "${epi.nome}".`);
      }
    }
    for (const epiId of allIds) {
      const delta = Number(((newTotals.get(epiId) || 0) - (oldTotals.get(epiId) || 0)).toFixed(2));
      if (delta === 0) continue;
      const epi = db.epis.find((e) => e.id === epiId);
      epi.quantidade_atual = Number((Number(epi.quantidade_atual) - delta).toFixed(2));
    }
    nota.funcionario_id = funcionario_id;
    nota.observacao = cleanObs;
    nota.data_saida = isoDate;
    nota.itens = normalized.map((i, ordem) => ({ id: generateId(), ...i, ordem }));
    saveDemoDb(db);
    return;
  }

  const { error } = await supabaseClient.rpc('atualizar_nota_saida_epi', {
    p_epi_saida_id: epiSaidaId,
    p_funcionario_id: funcionario_id,
    p_itens: normalized,
    p_observacao: cleanObs,
    p_data_saida: isoDate,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function apagarNotaSaidaEpi(epiSaidaId) {
  if (!epiSaidaId) throw new Error('Nota de EPI inválida.');
  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    const idx = (db.epi_saidas || []).findIndex((n) => n.id === epiSaidaId);
    if (idx === -1) throw new Error('Nota de EPI não encontrada.');
    const target = db.epi_saidas[idx];
    for (const item of target.itens || []) {
      const epi = db.epis.find((e) => e.id === item.epi_id);
      if (epi) {
        epi.quantidade_atual = Number(
          (Number(epi.quantidade_atual) + Number(item.quantidade)).toFixed(2)
        );
      }
    }
    db.epi_saidas.splice(idx, 1);
    saveDemoDb(db);
    return;
  }

  const { error } = await supabaseClient.rpc('apagar_nota_saida_epi', {
    p_epi_saida_id: epiSaidaId,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

// ============================================================================
// HISTÓRICO INDIVIDUAL POR MATERIAL E POR EPI (ENTRADAS + SAÍDAS)
// ============================================================================

export async function listMaterialHistory(materialId) {
  if (!materialId) return [];

  if (currentMode === 'demo') {
    const db = loadDemoDb();
    const events = [];

    (db.movimentacoes || [])
      .filter((m) => m.material_id === materialId)
      .forEach((m) => {
        const autor = db.profiles.find((p) => p.id === m.registrado_por) || null;
        const func = db.funcionarios.find((f) => f.id === m.funcionario_id) || null;
        events.push({
          id: `mov-${m.id}`,
          tipo: m.tipo === 'saida' ? 'saida' : 'entrada',
          data: m.data_movimentacao || m.created_at,
          quantidade: Number(m.quantidade) || 0,
          quantidade_devolvida: 0,
          fornecedor: m.fornecedor || null,
          nota_id: null,
          nota_numero: null,
          assinada: true,
          continua: false,
          funcionario: func
            ? { id: func.id, nome: func.nome, cargo: func.cargo, setor: func.setor }
            : null,
          registrado_por_nome: autor ? autor.nome : null,
          observacao: m.observacao || null,
          nota_observacao: null,
          fotos_urls: Array.isArray(m.fotos_urls) ? m.fotos_urls : [],
        });
      });

    (db.saidas || []).forEach((nota) => {
      const autor = db.profiles.find((p) => p.id === nota.registrado_por) || null;
      const func = db.funcionarios.find((f) => f.id === nota.funcionario_id) || null;
      (nota.itens || [])
        .filter((i) => i.material_id === materialId)
        .forEach((item) => {
          events.push({
            id: `saida-item-${item.id}`,
            tipo: 'saida',
            data: nota.data_saida || nota.created_at,
            quantidade: Number(item.quantidade) || 0,
            quantidade_devolvida: Number(item.quantidade_devolvida) || 0,
            fornecedor: null,
            nota_id: nota.id,
            nota_numero: nota.numero,
            assinada: Boolean(nota.assinada),
            continua: Boolean(nota.continua),
            funcionario: func
              ? { id: func.id, nome: func.nome, cargo: func.cargo, setor: func.setor }
              : null,
            registrado_por_nome: autor ? autor.nome : null,
            observacao: item.observacao || null,
            nota_observacao: nota.observacao || null,
            fotos_urls: item.foto_url ? [item.foto_url] : [],
          });
        });
    });

    return events.sort((a, b) => compareByDateTimeDesc(a, b, 'data'));
  }

  // 1. Entradas (e eventuais saídas legadas) em public.movimentacoes
  const fetchMovs = (withFotos) =>
    supabaseClient
      .from('movimentacoes')
      .select(
        `
        id,
        tipo,
        quantidade,
        fornecedor,
        observacao,
        ${withFotos ? 'fotos_urls,' : ''}
        data_movimentacao,
        created_at,
        funcionario:funcionarios ( id, nome, cargo, setor ),
        registrado_por_profile:profiles!movimentacoes_registrado_por_fkey ( id, nome )
      `
      )
      .eq('material_id', materialId)
      .order('data_movimentacao', { ascending: false })
      .limit(500);

  // 2. Saídas em public.saida_itens + public.saidas
  const fetchSaidaItens = ({ withDevolucao, withItemExtras, withAssinatura }) =>
    supabaseClient
      .from('saida_itens')
      .select(
        `
        id,
        saida_id,
        quantidade,
        ${withDevolucao ? 'quantidade_devolvida,' : ''}
        ${withItemExtras ? 'observacao, foto_url,' : ''}
        saida:saidas (
          id,
          numero,
          observacao,
          ${withAssinatura ? 'assinada,' : ''}
          ${withDevolucao ? 'continua,' : ''}
          data_saida,
          created_at,
          funcionario:funcionarios ( id, nome, cargo, setor ),
          registrado_por_profile:profiles!saidas_registrado_por_fkey ( id, nome )
        )
      `
      )
      .eq('material_id', materialId)
      .limit(500);

  const [movInitial, saidaInitial] = await Promise.all([
    fetchMovs(true),
    fetchSaidaItens({ withDevolucao: true, withItemExtras: true, withAssinatura: true }),
  ]);

  let movRes = movInitial;
  if (movRes.error && String(movRes.error.message || '').toLowerCase().includes('fotos_urls')) {
    movRes = await fetchMovs(false);
  }

  let saidaRes = saidaInitial;
  if (saidaRes.error) {
    const msg = String(saidaRes.error.message || '').toLowerCase();
    if (msg.includes('foto_url') || msg.includes('observacao')) {
      saidaRes = await fetchSaidaItens({
        withDevolucao: true,
        withItemExtras: false,
        withAssinatura: true,
      });
    }
    if (saidaRes.error) {
      const msg2 = String(saidaRes.error.message || '').toLowerCase();
      if (msg2.includes('continua') || msg2.includes('quantidade_devolvida')) {
        saidaRes = await fetchSaidaItens({
          withDevolucao: false,
          withItemExtras: false,
          withAssinatura: true,
        });
      }
    }
    if (saidaRes.error && String(saidaRes.error.message || '').toLowerCase().includes('assinada')) {
      saidaRes = await fetchSaidaItens({
        withDevolucao: false,
        withItemExtras: false,
        withAssinatura: false,
      });
    }
  }

  const events = [];

  if (!movRes.error && Array.isArray(movRes.data)) {
    movRes.data.forEach((m) => {
      events.push({
        id: `mov-${m.id}`,
        tipo: m.tipo === 'saida' ? 'saida' : 'entrada',
        data: m.data_movimentacao || m.created_at,
        quantidade: Number(m.quantidade) || 0,
        quantidade_devolvida: 0,
        fornecedor: m.fornecedor || null,
        nota_id: null,
        nota_numero: null,
        assinada: true,
        continua: false,
        funcionario: m.funcionario || null,
        registrado_por_nome:
          (m.registrado_por_profile && m.registrado_por_profile.nome) || null,
        observacao: m.observacao || null,
        nota_observacao: null,
        fotos_urls: Array.isArray(m.fotos_urls) ? m.fotos_urls : [],
      });
    });
  }

  if (!saidaRes.error && Array.isArray(saidaRes.data)) {
    saidaRes.data.forEach((row) => {
      const nota = row.saida;
      if (!nota) return;
      events.push({
        id: `saida-item-${row.id}`,
        tipo: 'saida',
        data: nota.data_saida || nota.created_at,
        quantidade: Number(row.quantidade) || 0,
        quantidade_devolvida: Number(row.quantidade_devolvida) || 0,
        fornecedor: null,
        nota_id: nota.id,
        nota_numero: nota.numero,
        assinada: Boolean(nota.assinada),
        continua: Boolean(nota.continua),
        funcionario: nota.funcionario || null,
        registrado_por_nome:
          (nota.registrado_por_profile && nota.registrado_por_profile.nome) || null,
        observacao: row.observacao || null,
        nota_observacao: nota.observacao || null,
        fotos_urls: row.foto_url ? [row.foto_url] : [],
      });
    });
  }

  return events.sort((a, b) => compareByDateTimeDesc(a, b, 'data'));
}

export async function listEpiHistory(epiId) {
  if (!epiId) return [];

  if (currentMode === 'demo') {
    const db = ensureDemoEpiStructures(loadDemoDb());
    const events = [];

    (db.epi_entradas || [])
      .filter((ent) => ent.epi_id === epiId)
      .forEach((ent) => {
        const autor = db.profiles.find((p) => p.id === ent.registrado_por) || null;
        events.push({
          id: `epi-ent-${ent.id}`,
          tipo: 'entrada',
          data: ent.data_entrada || ent.created_at,
          quantidade: Number(ent.quantidade) || 0,
          valor_unitario: Number(ent.valor_unitario) || 0,
          valor_total: Number(ent.valor_total) || 0,
          fornecedor: ent.fornecedor || null,
          nota_id: null,
          nota_numero: null,
          kit_nome: null,
          funcionario: null,
          registrado_por_nome: autor ? autor.nome : null,
          observacao: ent.observacao || null,
          nota_observacao: null,
          fotos_urls: Array.isArray(ent.fotos_urls) ? ent.fotos_urls : [],
        });
      });

    (db.epi_saidas || []).forEach((nota) => {
      const autor = db.profiles.find((p) => p.id === nota.registrado_por) || null;
      const func = db.funcionarios.find((f) => f.id === nota.funcionario_id) || null;
      (nota.itens || [])
        .filter((i) => i.epi_id === epiId)
        .forEach((item) => {
          events.push({
            id: `epi-saida-item-${item.id}`,
            tipo: 'saida',
            data: nota.data_saida || nota.created_at,
            quantidade: Number(item.quantidade) || 0,
            valor_unitario: null,
            valor_total: null,
            fornecedor: null,
            nota_id: nota.id,
            nota_numero: nota.numero,
            kit_nome: nota.kit_nome || null,
            funcionario: func
              ? { id: func.id, nome: func.nome, cargo: func.cargo, setor: func.setor }
              : null,
            registrado_por_nome: autor ? autor.nome : null,
            observacao: item.observacao || null,
            nota_observacao: nota.observacao || null,
            fotos_urls: item.foto_url ? [item.foto_url] : [],
          });
        });
    });

    return events.sort((a, b) => compareByDateTimeDesc(a, b, 'data'));
  }

  const fetchEntradas = (withExtras) =>
    supabaseClient
      .from('epi_entradas')
      .select(
        `
        id,
        quantidade,
        ${withExtras ? 'valor_unitario, valor_total, fotos_urls,' : ''}
        fornecedor,
        observacao,
        data_entrada,
        created_at,
        registrado_por_profile:profiles!epi_entradas_registrado_por_fkey ( id, nome )
      `
      )
      .eq('epi_id', epiId)
      .order('data_entrada', { ascending: false })
      .limit(500);

  const fetchSaidas = (withItemExtras) =>
    supabaseClient
      .from('epi_saida_itens')
      .select(
        `
        id,
        quantidade,
        ${withItemExtras ? 'observacao, foto_url,' : ''}
        saida:epi_saidas (
          id,
          numero,
          kit_nome,
          observacao,
          data_saida,
          created_at,
          funcionario:funcionarios ( id, nome, cargo, setor ),
          registrado_por_profile:profiles!epi_saidas_registrado_por_fkey ( id, nome )
        )
      `
      )
      .eq('epi_id', epiId)
      .limit(500);

  const [entInitial, saidaInitial] = await Promise.all([
    fetchEntradas(true),
    fetchSaidas(true),
  ]);

  let entRes = entInitial;
  if (
    entRes.error &&
    (String(entRes.error.message || '').toLowerCase().includes('valor_unitario') ||
      String(entRes.error.message || '').toLowerCase().includes('fotos_urls'))
  ) {
    entRes = await fetchEntradas(false);
  }

  let saidaRes = saidaInitial;
  if (
    saidaRes.error &&
    (String(saidaRes.error.message || '').toLowerCase().includes('foto_url') ||
      String(saidaRes.error.message || '').toLowerCase().includes('observacao'))
  ) {
    saidaRes = await fetchSaidas(false);
  }

  const events = [];

  if (!entRes.error && Array.isArray(entRes.data)) {
    entRes.data.forEach((ent) => {
      events.push({
        id: `epi-ent-${ent.id}`,
        tipo: 'entrada',
        data: ent.data_entrada || ent.created_at,
        quantidade: Number(ent.quantidade) || 0,
        valor_unitario: Number(ent.valor_unitario) || 0,
        valor_total: Number(ent.valor_total) || 0,
        fornecedor: ent.fornecedor || null,
        nota_id: null,
        nota_numero: null,
        kit_nome: null,
        funcionario: null,
        registrado_por_nome:
          (ent.registrado_por_profile && ent.registrado_por_profile.nome) || null,
        observacao: ent.observacao || null,
        nota_observacao: null,
        fotos_urls: Array.isArray(ent.fotos_urls) ? ent.fotos_urls : [],
      });
    });
  }

  if (!saidaRes.error && Array.isArray(saidaRes.data)) {
    saidaRes.data.forEach((row) => {
      const nota = row.saida;
      if (!nota) return;
      events.push({
        id: `epi-saida-item-${row.id}`,
        tipo: 'saida',
        data: nota.data_saida || nota.created_at,
        quantidade: Number(row.quantidade) || 0,
        valor_unitario: null,
        valor_total: null,
        fornecedor: null,
        nota_id: nota.id,
        nota_numero: nota.numero,
        kit_nome: nota.kit_nome || null,
        funcionario: nota.funcionario || null,
        registrado_por_nome:
          (nota.registrado_por_profile && nota.registrado_por_profile.nome) || null,
        observacao: row.observacao || null,
        nota_observacao: nota.observacao || null,
        fotos_urls: row.foto_url ? [row.foto_url] : [],
      });
    });
  }

  return events.sort((a, b) => compareByDateTimeDesc(a, b, 'data'));
}

// ============================================================================
// CATEGORIAS E SUBCATEGORIAS (MATERIAIS E EPIS)
// ============================================================================

function ensureDemoCategoriasStructures(db) {
  let changed = false;
  if (!Array.isArray(db.categorias)) {
    const matCatNames = Array.from(
      new Set(
        (db.materiais || [])
          .map((m) => (m.categoria || '').trim())
          .filter(Boolean)
      )
    );
    const seedMat = matCatNames.length > 0 ? matCatNames : ['Ferramenta', 'Material'];
    db.categorias = [
      ...seedMat.map((nome) => ({
        id: generateId(),
        escopo: 'material',
        nome,
        created_at: new Date().toISOString(),
      })),
      {
        id: generateId(),
        escopo: 'epi',
        nome: 'Proteção Individual',
        created_at: new Date().toISOString(),
      },
    ];
    changed = true;
  }
  if (!Array.isArray(db.subcategorias)) {
    db.subcategorias = [];
    changed = true;
  }
  if (changed) saveDemoDb(db);
  return db;
}

function isMissingTableError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

function buildNestedCategorias(cats = [], subs = []) {
  const subsByCat = new Map();
  (subs || []).forEach((s) => {
    if (!subsByCat.has(s.categoria_id)) subsByCat.set(s.categoria_id, []);
    subsByCat.get(s.categoria_id).push(s);
  });
  return (cats || [])
    .map((c) => ({
      ...c,
      subcategorias: (subsByCat.get(c.id) || []).sort((a, b) =>
        String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR')
      ),
    }))
    .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
}

export async function listCategoriasBundle() {
  if (currentMode === 'demo') {
    const db = ensureDemoCategoriasStructures(loadDemoDb());
    return {
      categorias: buildNestedCategorias(db.categorias, db.subcategorias),
      schemaReady: true,
    };
  }

  const [catRes, subRes] = await Promise.all([
    supabaseClient.from('categorias').select('*').order('nome', { ascending: true }),
    supabaseClient.from('subcategorias').select('*').order('nome', { ascending: true }),
  ]);

  if (catRes.error || subRes.error) {
    const err = catRes.error || subRes.error;
    if (isMissingTableError(err)) {
      return { categorias: [], schemaReady: false };
    }
    throw new Error(translateSupabaseError(err));
  }

  return {
    categorias: buildNestedCategorias(catRes.data || [], subRes.data || []),
    schemaReady: true,
  };
}

function normalizeCategoriaEscopo(escopo) {
  if (escopo === 'epi') return 'epi';
  if (escopo === 'tubo') return 'tubo';
  return 'material';
}

function getEscopoTable(cleanEscopo) {
  if (cleanEscopo === 'epi') return 'epis';
  if (cleanEscopo === 'tubo') return 'tubos';
  return 'materiais';
}

function getDemoEscopoList(db, cleanEscopo) {
  if (cleanEscopo === 'epi') return db.epis || [];
  if (cleanEscopo === 'tubo') return db.tubos || [];
  return db.materiais || [];
}

export async function saveCategoria({ escopo, nome, pendingSubcategorias = [] }, id = null) {
  const cleanEscopo = normalizeCategoriaEscopo(escopo);
  const cleanNome = String(nome || '').trim();
  if (!cleanNome) throw new Error('Informe o nome da categoria.');

  if (currentMode === 'demo') {
    const db = ensureDemoCategoriasStructures(loadDemoDb());
    const dup = db.categorias.find(
      (c) =>
        c.escopo === cleanEscopo &&
        c.id !== id &&
        String(c.nome || '').trim().toLowerCase() === cleanNome.toLowerCase()
    );
    if (dup) throw new Error('Já existe uma categoria com este nome.');

    let saved;
    if (id) {
      const idx = db.categorias.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error('Categoria não encontrada.');
      db.categorias[idx] = { ...db.categorias[idx], nome: cleanNome };
      saved = db.categorias[idx];
      const targetList = getDemoEscopoList(db, cleanEscopo);
      targetList.forEach((item) => {
        if (item.categoria_id === id) {
          item.categoria = cleanNome;
        }
      });
    } else {
      saved = {
        id: generateId(),
        escopo: cleanEscopo,
        nome: cleanNome,
        created_at: new Date().toISOString(),
      };
      db.categorias.push(saved);
    }

    if (Array.isArray(pendingSubcategorias) && pendingSubcategorias.length > 0) {
      pendingSubcategorias.forEach((subName) => {
        const cleanSub = String(subName || '').trim();
        if (!cleanSub) return;
        const exists = db.subcategorias.some(
          (s) =>
            s.categoria_id === saved.id &&
            String(s.nome || '').trim().toLowerCase() === cleanSub.toLowerCase()
        );
        if (!exists) {
          db.subcategorias.push({
            id: generateId(),
            categoria_id: saved.id,
            nome: cleanSub,
            created_at: new Date().toISOString(),
          });
        }
      });
    }

    saveDemoDb(db);
    return saved;
  }

  let saved;
  if (id) {
    const { data, error } = await supabaseClient
      .from('categorias')
      .update({ nome: cleanNome })
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new Error('Já existe uma categoria com este nome.');
      }
      throw new Error(translateSupabaseError(error));
    }
    saved = data;

    const table = getEscopoTable(cleanEscopo);
    try {
      await supabaseClient
        .from(table)
        .update({ categoria: cleanNome })
        .eq('categoria_id', id);
    } catch {
      // ignora
    }
  } else {
    const user = await getCurrentUser();
    const { data, error } = await supabaseClient
      .from('categorias')
      .insert({
        escopo: cleanEscopo,
        nome: cleanNome,
        created_by: user ? user.id : null,
      })
      .select('*')
      .single();
    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Execute o SQL supabase/migration_categorias_subcategorias.sql no Supabase antes de cadastrar categorias.'
        );
      }
      if (error.code === '23514' && cleanEscopo === 'tubo') {
        throw new Error(
          'Execute o SQL supabase/migration_estoque_tubos.sql no Supabase para liberar categorias exclusivas de Tubos.'
        );
      }
      if (error.code === '23505') {
        throw new Error('Já existe uma categoria com este nome.');
      }
      throw new Error(translateSupabaseError(error));
    }
    saved = data;
  }

  if (Array.isArray(pendingSubcategorias) && pendingSubcategorias.length > 0 && saved && saved.id) {
    const user = await getCurrentUser();
    const seen = new Set();
    const rows = [];
    pendingSubcategorias.forEach((subName) => {
      const cleanSub = String(subName || '').trim();
      const key = cleanSub.toLowerCase();
      if (cleanSub && !seen.has(key)) {
        seen.add(key);
        rows.push({
          categoria_id: saved.id,
          nome: cleanSub,
          created_by: user ? user.id : null,
        });
      }
    });
    if (rows.length > 0) {
      const { error: subErr } = await supabaseClient.from('subcategorias').insert(rows);
      if (subErr && subErr.code !== '23505') {
        throw new Error(translateSupabaseError(subErr));
      }
    }
  }

  return saved;
}

export async function deleteCategoria(categoriaId, escopo = 'material') {
  if (!categoriaId) throw new Error('Categoria inválida.');
  const cleanEscopo = normalizeCategoriaEscopo(escopo);

  if (currentMode === 'demo') {
    const db = ensureDemoCategoriasStructures(loadDemoDb());
    const cat = db.categorias.find((c) => c.id === categoriaId);
    db.categorias = db.categorias.filter((c) => c.id !== categoriaId);
    db.subcategorias = db.subcategorias.filter((s) => s.categoria_id !== categoriaId);
    const targetList = getDemoEscopoList(db, cleanEscopo);
    targetList.forEach((item) => {
      if (
        item.categoria_id === categoriaId ||
        (cat &&
          item.categoria &&
          String(item.categoria).trim().toLowerCase() ===
            String(cat.nome).trim().toLowerCase())
      ) {
        item.categoria_id = null;
        item.subcategoria_id = null;
        item.subcategoria = null;
        item.categoria = cleanEscopo === 'epi' ? null : 'Geral';
      }
    });
    saveDemoDb(db);
    return;
  }

  const table = getEscopoTable(cleanEscopo);
  try {
    await supabaseClient
      .from(table)
      .update({
        categoria_id: null,
        subcategoria_id: null,
        subcategoria: null,
        categoria: cleanEscopo === 'epi' ? null : 'Geral',
      })
      .eq('categoria_id', categoriaId);
  } catch {
    // ignora caso colunas ainda não existam
  }

  const { error } = await supabaseClient
    .from('categorias')
    .delete()
    .eq('id', categoriaId);
  if (error) throw new Error(translateSupabaseError(error));
}

export async function saveSubcategoria({ categoria_id, nome, escopo = 'material' }, id = null) {
  const cleanNome = String(nome || '').trim();
  if (!categoria_id) throw new Error('Selecione a categoria.');
  if (!cleanNome) throw new Error('Informe o nome da subcategoria.');
  const cleanEscopo = normalizeCategoriaEscopo(escopo);

  if (currentMode === 'demo') {
    const db = ensureDemoCategoriasStructures(loadDemoDb());
    const dup = db.subcategorias.find(
      (s) =>
        s.categoria_id === categoria_id &&
        s.id !== id &&
        String(s.nome || '').trim().toLowerCase() === cleanNome.toLowerCase()
    );
    if (dup) throw new Error('Já existe uma subcategoria com este nome nesta categoria.');

    if (id) {
      const idx = db.subcategorias.findIndex((s) => s.id === id);
      if (idx === -1) throw new Error('Subcategoria não encontrada.');
      db.subcategorias[idx] = { ...db.subcategorias[idx], nome: cleanNome };
      const targetList = getDemoEscopoList(db, cleanEscopo);
      targetList.forEach((item) => {
        if (item.subcategoria_id === id) {
          item.subcategoria = cleanNome;
        }
      });
      saveDemoDb(db);
      return db.subcategorias[idx];
    }

    const created = {
      id: generateId(),
      categoria_id,
      nome: cleanNome,
      created_at: new Date().toISOString(),
    };
    db.subcategorias.push(created);
    saveDemoDb(db);
    return created;
  }

  if (id) {
    const { data, error } = await supabaseClient
      .from('subcategorias')
      .update({ nome: cleanNome })
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new Error('Já existe uma subcategoria com este nome nesta categoria.');
      }
      throw new Error(translateSupabaseError(error));
    }
    const table = getEscopoTable(cleanEscopo);
    try {
      await supabaseClient
        .from(table)
        .update({ subcategoria: cleanNome })
        .eq('subcategoria_id', id);
    } catch {
      // ignora
    }
    return data;
  }

  const user = await getCurrentUser();
  const { data, error } = await supabaseClient
    .from('subcategorias')
    .insert({
      categoria_id,
      nome: cleanNome,
      created_by: user ? user.id : null,
    })
    .select('*')
    .single();
  if (error) {
    if (isMissingTableError(error)) {
      throw new Error(
        'Execute o SQL supabase/migration_categorias_subcategorias.sql no Supabase antes de cadastrar subcategorias.'
      );
    }
    if (error.code === '23505') {
      throw new Error('Já existe uma subcategoria com este nome nesta categoria.');
    }
    throw new Error(translateSupabaseError(error));
  }
  return data;
}

export async function deleteSubcategoria(subcategoriaId, escopo = 'material') {
  if (!subcategoriaId) throw new Error('Subcategoria inválida.');
  const cleanEscopo = normalizeCategoriaEscopo(escopo);

  if (currentMode === 'demo') {
    const db = ensureDemoCategoriasStructures(loadDemoDb());
    db.subcategorias = db.subcategorias.filter((s) => s.id !== subcategoriaId);
    const targetList = getDemoEscopoList(db, cleanEscopo);
    targetList.forEach((item) => {
      if (item.subcategoria_id === subcategoriaId) {
        item.subcategoria_id = null;
        item.subcategoria = null;
      }
    });
    saveDemoDb(db);
    return;
  }

  const table = getEscopoTable(cleanEscopo);
  try {
    await supabaseClient
      .from(table)
      .update({ subcategoria_id: null, subcategoria: null })
      .eq('subcategoria_id', subcategoriaId);
  } catch {
    // ignora
  }

  const { error } = await supabaseClient
    .from('subcategorias')
    .delete()
    .eq('id', subcategoriaId);
  if (error) throw new Error(translateSupabaseError(error));
}

// ============================================================================
// PRODUÇÃO -> REQUISIÇÕES (PEDIDOS DE FERRAMENTAS, MATERIAIS OU OUTROS)
// ============================================================================

function ensureDemoProducaoStructures(db) {
  let changed = false;
  if (!Array.isArray(db.producao_requisicoes)) {
    db.producao_requisicoes = [];
    db.nextReqNumero = 1;
    changed = true;
  }
  if (!db.nextReqNumero) {
    db.nextReqNumero = (db.producao_requisicoes || []).length + 1;
    changed = true;
  }
  if (changed) saveDemoDb(db);
  return db;
}

export async function listProducaoRequisicoes() {
  if (currentMode === 'demo') {
    const db = ensureDemoProducaoStructures(loadDemoDb());
    const requisicoes = (db.producao_requisicoes || [])
      .map((req) => {
        const sol = db.profiles.find((p) => p.id === req.solicitante_id) || null;
        const atend = db.profiles.find((p) => p.id === req.atendido_por) || null;
        return {
          ...req,
          solicitante: sol
            ? { id: sol.id, nome: sol.nome, cargo: sol.cargo }
            : req.solicitante_nome
            ? { id: req.solicitante_id, nome: req.solicitante_nome, cargo: null }
            : null,
          atendido_por_profile: atend
            ? { id: atend.id, nome: atend.nome, cargo: atend.cargo }
            : null,
          itens: [...(req.itens || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0)),
        };
      })
      .sort((a, b) => compareByDateTimeDesc(a, b, 'created_at'));

    return { requisicoes, schemaReady: true };
  }

  const { data, error } = await supabaseClient
    .from('producao_requisicoes')
    .select(
      `
      id,
      numero,
      solicitante_id,
      solicitante_nome,
      frente_obra,
      prioridade,
      status,
      observacao,
      resposta_almoxarifado,
      atendido_por,
      atendido_em,
      created_at,
      updated_at,
      solicitante:profiles!producao_requisicoes_solicitante_id_fkey ( id, nome, cargo ),
      atendido_por_profile:profiles!producao_requisicoes_atendido_por_fkey ( id, nome, cargo ),
      itens:producao_requisicao_itens (
        id,
        origem,
        material_id,
        epi_id,
        descricao,
        unidade,
        quantidade,
        observacao,
        ordem
      )
    `
    )
    .order('created_at', { ascending: false })
    .order('numero', { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingTableError(error)) {
      return { requisicoes: [], schemaReady: false };
    }
    throw new Error(translateSupabaseError(error));
  }

  const requisicoes = (data || [])
    .map((r) => ({
      ...r,
      itens: [...(r.itens || [])]
        .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
        .map((i) => ({ ...i, quantidade: Number(i.quantidade) || 0 })),
    }))
    .sort((a, b) => compareByDateTimeDesc(a, b, 'created_at'));

  return { requisicoes, schemaReady: true };
}

export async function saveProducaoRequisicao(
  { frente_obra = null, prioridade = 'normal', observacao = null, itens = [] },
  id = null
) {
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new Error('Adicione pelo menos um item à requisição.');
  }

  const cleanPrioridade = prioridade === 'urgente' ? 'urgente' : 'normal';
  const cleanFrente = frente_obra ? String(frente_obra).trim() : null;
  const cleanObs = observacao ? String(observacao).trim() : null;

  const normalized = itens.map((it, idx) => {
    const origem = ['material', 'epi', 'outro'].includes(it.origem)
      ? it.origem
      : 'outro';
    const desc = String(it.descricao || '').trim();
    const qty = Number(it.quantidade);
    if (!desc) throw new Error(`Informe a descrição no item #${idx + 1}.`);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Informe uma quantidade válida no item #${idx + 1}.`);
    }
    return {
      origem,
      material_id: origem === 'material' && it.material_id ? String(it.material_id) : null,
      epi_id: origem === 'epi' && it.epi_id ? String(it.epi_id) : null,
      descricao: desc,
      unidade: String(it.unidade || 'un').trim() || 'un',
      quantidade: Number(qty.toFixed(2)),
      observacao: it.observacao ? String(it.observacao).trim() : null,
      ordem: idx,
    };
  });

  if (currentMode === 'demo') {
    const db = ensureDemoProducaoStructures(loadDemoDb());
    const user = getDemoSessionUser();
    if (id) {
      const target = db.producao_requisicoes.find((r) => r.id === id);
      if (!target) throw new Error('Requisição não encontrada.');
      target.frente_obra = cleanFrente;
      target.prioridade = cleanPrioridade;
      target.observacao = cleanObs;
      target.itens = normalized.map((i) => ({ id: generateId(), ...i }));
      target.updated_at = new Date().toISOString();
      saveDemoDb(db);
      return target;
    }
    const created = {
      id: generateId(),
      numero: db.nextReqNumero++,
      solicitante_id: user ? user.id : null,
      solicitante_nome: user ? user.nome : null,
      frente_obra: cleanFrente,
      prioridade: cleanPrioridade,
      status: 'pendente',
      observacao: cleanObs,
      resposta_almoxarifado: null,
      atendido_por: null,
      atendido_em: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      itens: normalized.map((i) => ({ id: generateId(), ...i })),
    };
    db.producao_requisicoes.push(created);
    saveDemoDb(db);
    return created;
  }

  let reqId = id;
  if (reqId) {
    const { error } = await supabaseClient
      .from('producao_requisicoes')
      .update({
        frente_obra: cleanFrente,
        prioridade: cleanPrioridade,
        observacao: cleanObs,
      })
      .eq('id', reqId);
    if (error) throw new Error(translateSupabaseError(error));

    const { error: delErr } = await supabaseClient
      .from('producao_requisicao_itens')
      .delete()
      .eq('requisicao_id', reqId);
    if (delErr) throw new Error(translateSupabaseError(delErr));
  } else {
    const user = await getCurrentUser();
    const { data, error } = await supabaseClient
      .from('producao_requisicoes')
      .insert({
        solicitante_id: user ? user.id : null,
        solicitante_nome: user ? user.nome : null,
        frente_obra: cleanFrente,
        prioridade: cleanPrioridade,
        status: 'pendente',
        observacao: cleanObs,
      })
      .select('id, numero')
      .single();
    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Execute o SQL supabase/migration_producao_kits_variados.sql no Supabase para ativar as Requisições de Produção.'
        );
      }
      throw new Error(translateSupabaseError(error));
    }
    reqId = data.id;
  }

  const rows = normalized.map((i) => ({
    requisicao_id: reqId,
    ...i,
  }));
  const { error: insErr } = await supabaseClient
    .from('producao_requisicao_itens')
    .insert(rows);
  if (insErr) throw new Error(translateSupabaseError(insErr));
  return { id: reqId };
}

export async function atualizarStatusProducaoRequisicao(
  reqId,
  { status, resposta_almoxarifado = null }
) {
  if (!reqId) throw new Error('Requisição inválida.');
  const valid = ['pendente', 'aprovada', 'atendida', 'cancelada'];
  if (!valid.includes(status)) throw new Error('Status inválido.');

  const cleanResp = resposta_almoxarifado ? String(resposta_almoxarifado).trim() : null;
  const nowIso = new Date().toISOString();

  if (currentMode === 'demo') {
    const db = ensureDemoProducaoStructures(loadDemoDb());
    const user = getDemoSessionUser();
    const target = db.producao_requisicoes.find((r) => r.id === reqId);
    if (!target) throw new Error('Requisição não encontrada.');
    target.status = status;
    if (resposta_almoxarifado !== undefined) {
      target.resposta_almoxarifado = cleanResp;
    }
    if (status === 'atendida' || status === 'aprovada') {
      target.atendido_por = user ? user.id : null;
      target.atendido_em = nowIso;
    }
    target.updated_at = nowIso;
    saveDemoDb(db);
    return target;
  }

  const user = await getCurrentUser();
  const payload = {
    status,
    resposta_almoxarifado: cleanResp,
    atendido_por: status === 'pendente' ? null : user ? user.id : null,
    atendido_em: status === 'pendente' ? null : nowIso,
  };
  const { data, error } = await supabaseClient
    .from('producao_requisicoes')
    .update(payload)
    .eq('id', reqId)
    .select('*')
    .single();
  if (error) throw new Error(translateSupabaseError(error));
  return data;
}

export async function deleteProducaoRequisicao(reqId) {
  if (!reqId) throw new Error('Requisição inválida.');

  if (currentMode === 'demo') {
    const db = ensureDemoProducaoStructures(loadDemoDb());
    db.producao_requisicoes = db.producao_requisicoes.filter((r) => r.id !== reqId);
    saveDemoDb(db);
    return;
  }

  const { error } = await supabaseClient
    .from('producao_requisicoes')
    .delete()
    .eq('id', reqId);
  if (error) throw new Error(translateSupabaseError(error));
}

// ============================================================================
// ESTOQUE DE TUBOS (100% SEPARADO DE MATERIAIS)
// ============================================================================

function ensureDemoTubosStructures(db) {
  let changed = false;
  if (!Array.isArray(db.tubos)) {
    db.tubos = [];
    changed = true;
  }
  if (!Array.isArray(db.tubo_movimentacoes)) {
    db.tubo_movimentacoes = [];
    changed = true;
  }
  if (changed) saveDemoDb(db);
  return db;
}

export async function listTubosBundle() {
  if (currentMode === 'demo') {
    const db = ensureDemoTubosStructures(loadDemoDb());
    const tubos = [...(db.tubos || [])]
      .map((t) => ({
        ...t,
        quantidade_atual: Number(t.quantidade_atual) || 0,
        estoque_minimo: Number(t.estoque_minimo) || 0,
      }))
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));

    const movimentacoes = [...(db.tubo_movimentacoes || [])]
      .map((m) => {
        const tubo = (db.tubos || []).find((t) => t.id === m.tubo_id) || null;
        const func = m.funcionario_id
          ? (db.funcionarios || []).find((f) => f.id === m.funcionario_id) || null
          : null;
        const autor = m.registrado_por
          ? (db.profiles || []).find((p) => p.id === m.registrado_por) || null
          : null;
        return {
          ...m,
          quantidade: Number(m.quantidade) || 0,
          fotos_urls: Array.isArray(m.fotos_urls) ? m.fotos_urls : [],
          tubo: tubo
            ? {
                id: tubo.id,
                codigo: tubo.codigo,
                codigo_barras: tubo.codigo_barras || null,
                nome: tubo.nome,
                marca: tubo.marca || null,
                unidade: tubo.unidade,
                categoria: tubo.categoria,
              }
            : null,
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
        };
      })
      .sort((a, b) => compareByDateTimeDesc(a, b, 'data_movimentacao'));

    return { tubos, movimentacoes, schemaReady: true };
  }

  const [tubosRes, movsRes] = await Promise.all([
    supabaseClient
      .from('tubos')
      .select('*')
      .eq('ativo', true)
      .order('nome', { ascending: true }),
    supabaseClient
      .from('tubo_movimentacoes')
      .select(
        `
        id,
        tipo,
        tubo_id,
        quantidade,
        funcionario_id,
        fornecedor,
        observacao,
        fotos_urls,
        data_movimentacao,
        created_at,
        tubo:tubos ( id, codigo, codigo_barras, nome, marca, unidade, categoria ),
        funcionario:funcionarios ( id, nome, matricula, cargo, setor ),
        registrado_por_profile:profiles!tubo_movimentacoes_registrado_por_fkey ( id, nome, cargo )
      `
      )
      .order('data_movimentacao', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(300),
  ]);

  if (tubosRes.error) {
    if (isMissingTableError(tubosRes.error)) {
      return { tubos: [], movimentacoes: [], schemaReady: false };
    }
    throw new Error(translateSupabaseError(tubosRes.error));
  }

  const tubos = (tubosRes.data || []).map((t) => ({
    ...t,
    quantidade_atual: Number(t.quantidade_atual) || 0,
    estoque_minimo: Number(t.estoque_minimo) || 0,
  }));

  let movimentacoes = [];
  if (!movsRes.error && Array.isArray(movsRes.data)) {
    movimentacoes = movsRes.data
      .map((m) => ({
        ...m,
        quantidade: Number(m.quantidade) || 0,
        fotos_urls: Array.isArray(m.fotos_urls) ? m.fotos_urls : [],
      }))
      .sort((a, b) => compareByDateTimeDesc(a, b, 'data_movimentacao'));
  }

  return { tubos, movimentacoes, schemaReady: true };
}

export async function saveTubo(payload, id = null) {
  const clean = {
    codigo: payload.codigo ? String(payload.codigo).trim().toUpperCase() : null,
    codigo_barras: payload.codigo_barras ? String(payload.codigo_barras).trim() : null,
    nome: String(payload.nome || '').trim(),
    marca: payload.marca ? String(payload.marca).trim() : null,
    categoria: String(payload.categoria || 'Geral').trim() || 'Geral',
    categoria_id: payload.categoria_id ? String(payload.categoria_id) : null,
    subcategoria: payload.subcategoria ? String(payload.subcategoria).trim() : null,
    subcategoria_id: payload.subcategoria_id ? String(payload.subcategoria_id) : null,
    unidade: String(payload.unidade || 'un').trim() || 'un',
    estoque_minimo: Math.max(0, Number(payload.estoque_minimo) || 0),
    localizacao: payload.localizacao ? String(payload.localizacao).trim() : null,
    observacao: payload.observacao ? String(payload.observacao).trim() : null,
    foto_url: payload.foto_url !== undefined ? payload.foto_url || null : undefined,
  };

  if (!clean.nome) throw new Error('Informe o nome do tubo / item.');
  if (clean.foto_url === undefined) delete clean.foto_url;

  const hasExplicitQty =
    payload.quantidade_atual !== undefined &&
    payload.quantidade_atual !== null &&
    String(payload.quantidade_atual).trim() !== '';

  if (!id || hasExplicitQty) {
    const qtyNum = Number(payload.quantidade_atual);
    if (hasExplicitQty && (!Number.isFinite(qtyNum) || qtyNum < 0)) {
      throw new Error('Informe uma quantidade válida (maior ou igual a zero).');
    }
    clean.quantidade_atual = Math.max(0, Number.isFinite(qtyNum) ? qtyNum : 0);
  }

  if (currentMode === 'demo') {
    const db = ensureDemoTubosStructures(loadDemoDb());
    if (clean.codigo) {
      const dup = (db.tubos || []).find(
        (t) => t.codigo && t.codigo.toUpperCase() === clean.codigo && t.id !== id
      );
      if (dup) throw new Error('Já existe um item de tubo cadastrado com este código.');
    }
    if (id) {
      const idx = (db.tubos || []).findIndex((t) => t.id === id);
      if (idx === -1) throw new Error('Item de tubo não encontrado.');
      db.tubos[idx] = { ...db.tubos[idx], ...clean, updated_at: new Date().toISOString() };
      saveDemoDb(db);
      return db.tubos[idx];
    }
    const created = {
      id: generateId(),
      ...clean,
      ativo: true,
      created_at: new Date().toISOString(),
    };
    db.tubos.push(created);
    saveDemoDb(db);
    return created;
  }

  if (id) {
    const { data, error } = await supabaseClient
      .from('tubos')
      .update(clean)
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Execute o SQL supabase/migration_estoque_tubos.sql no Supabase para ativar o Estoque de Tubos.'
        );
      }
      throw new Error(translateSupabaseError(error));
    }
    return data;
  }

  const user = await getCurrentUser();
  const { data, error } = await supabaseClient
    .from('tubos')
    .insert({ ...clean, created_by: user ? user.id : null })
    .select('*')
    .single();
  if (error) {
    if (isMissingTableError(error)) {
      throw new Error(
        'Execute o SQL supabase/migration_estoque_tubos.sql no Supabase para ativar o Estoque de Tubos.'
      );
    }
    throw new Error(translateSupabaseError(error));
  }
  return data;
}

export async function deleteTubo(tuboId) {
  if (!tuboId) throw new Error('Item de tubo inválido.');

  if (currentMode === 'demo') {
    const current = getDemoSessionUser();
    if (!current || !isAppAdmin(current.cargo)) {
      throw new Error('Apenas o Admin do app pode apagar itens do estoque de tubos.');
    }
    const db = ensureDemoTubosStructures(loadDemoDb());
    db.tubo_movimentacoes = (db.tubo_movimentacoes || []).filter(
      (m) => m.tubo_id !== tuboId
    );
    db.tubos = (db.tubos || []).filter((t) => t.id !== tuboId);
    saveDemoDb(db);
    return;
  }

  const { data: linkedMovs, error: movCheckErr } = await supabaseClient
    .from('tubo_movimentacoes')
    .select('id, tipo')
    .eq('tubo_id', tuboId)
    .limit(5);

  if (!movCheckErr && linkedMovs && linkedMovs.length > 0) {
    throw new Error(
      'Este item possui movimentações (entradas/saídas) registradas. Estorne-as antes de excluir o item.'
    );
  }

  const { error } = await supabaseClient.from('tubos').delete().eq('id', tuboId);
  if (error) throw new Error(translateSupabaseError(error));
}

export async function registrarTuboMovimentacao({
  tipo,
  tubo_id,
  quantidade,
  funcionario_id = null,
  fornecedor = null,
  observacao = null,
  data_movimentacao = null,
  fotos_urls = [],
}) {
  const qty = Number(quantidade);
  if (tipo !== 'entrada' && tipo !== 'saida') {
    throw new Error('Tipo de movimentação inválido.');
  }
  if (!tubo_id) throw new Error('Selecione o item de tubo.');
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Informe uma quantidade maior que zero.');
  }

  const isoDate = data_movimentacao
    ? new Date(data_movimentacao).toISOString()
    : new Date().toISOString();
  const cleanFotos = Array.isArray(fotos_urls) ? fotos_urls.filter(Boolean) : [];

  if (currentMode === 'demo') {
    const db = ensureDemoTubosStructures(loadDemoDb());
    const user = getDemoSessionUser();
    const tubo = (db.tubos || []).find((t) => t.id === tubo_id);
    if (!tubo) throw new Error('Item de tubo não encontrado.');

    if (tipo === 'saida') {
      if (Number(tubo.quantidade_atual) < qty) {
        throw new Error(
          `Estoque insuficiente. Disponível: ${tubo.quantidade_atual} ${tubo.unidade}.`
        );
      }
      tubo.quantidade_atual = Number((Number(tubo.quantidade_atual) - qty).toFixed(2));
    } else {
      tubo.quantidade_atual = Number((Number(tubo.quantidade_atual) + qty).toFixed(2));
    }

    const mov = {
      id: generateId(),
      tipo,
      tubo_id,
      quantidade: qty,
      funcionario_id: tipo === 'saida' ? funcionario_id || null : null,
      fornecedor: tipo === 'entrada' && fornecedor ? String(fornecedor).trim() : null,
      observacao: observacao ? String(observacao).trim() : null,
      fotos_urls: cleanFotos,
      registrado_por: user ? user.id : null,
      data_movimentacao: isoDate,
      created_at: new Date().toISOString(),
    };
    db.tubo_movimentacoes.push(mov);
    saveDemoDb(db);
    return mov;
  }

  const { data, error } = await supabaseClient.rpc('registrar_tubo_movimentacao', {
    p_tipo: tipo,
    p_tubo_id: tubo_id,
    p_quantidade: qty,
    p_funcionario_id: tipo === 'saida' ? funcionario_id || null : null,
    p_fornecedor: tipo === 'entrada' && fornecedor ? String(fornecedor).trim() : null,
    p_observacao: observacao ? String(observacao).trim() : null,
    p_data_movimentacao: isoDate,
    p_fotos_urls: cleanFotos,
  });

  if (error) {
    if (isMissingTableError(error)) {
      throw new Error(
        'Execute o SQL supabase/migration_estoque_tubos.sql no Supabase para registrar movimentações de Tubos.'
      );
    }
    throw new Error(translateSupabaseError(error));
  }
  return data;
}

export async function estornarTuboMovimentacao(movId) {
  if (!movId) throw new Error('Movimentação inválida.');

  if (currentMode === 'demo') {
    const db = ensureDemoTubosStructures(loadDemoDb());
    const idx = (db.tubo_movimentacoes || []).findIndex((m) => m.id === movId);
    if (idx === -1) throw new Error('Movimentação não encontrada.');
    const mov = db.tubo_movimentacoes[idx];
    const tubo = (db.tubos || []).find((t) => t.id === mov.tubo_id);
    if (tubo) {
      if (mov.tipo === 'entrada') {
        if (Number(tubo.quantidade_atual) < Number(mov.quantidade)) {
          throw new Error(
            'Não é possível estornar esta entrada pois o saldo atual é menor que a quantidade lançada.'
          );
        }
        tubo.quantidade_atual = Number(
          (Number(tubo.quantidade_atual) - Number(mov.quantidade)).toFixed(2)
        );
      } else {
        tubo.quantidade_atual = Number(
          (Number(tubo.quantidade_atual) + Number(mov.quantidade)).toFixed(2)
        );
      }
    }
    db.tubo_movimentacoes.splice(idx, 1);
    saveDemoDb(db);
    return;
  }

  const { error } = await supabaseClient.rpc('estornar_tubo_movimentacao', {
    p_mov_id: movId,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function listTuboHistory(tuboId) {
  if (!tuboId) return [];

  if (currentMode === 'demo') {
    const db = ensureDemoTubosStructures(loadDemoDb());
    return (db.tubo_movimentacoes || [])
      .filter((m) => m.tubo_id === tuboId)
      .map((m) => {
        const func = m.funcionario_id
          ? (db.funcionarios || []).find((f) => f.id === m.funcionario_id) || null
          : null;
        const autor = m.registrado_por
          ? (db.profiles || []).find((p) => p.id === m.registrado_por) || null
          : null;
        return {
          id: m.id,
          tipo: m.tipo,
          quantidade: Number(m.quantidade) || 0,
          data: m.data_movimentacao || m.created_at,
          detalhe:
            m.tipo === 'saida'
              ? func
                ? `${func.nome}${func.cargo ? ` (${func.cargo})` : ''}`
                : 'Saída de tubo'
              : m.fornecedor || 'Entrada no estoque',
          observacao: m.observacao || null,
          autor: autor ? autor.nome : null,
          fotos_urls: Array.isArray(m.fotos_urls) ? m.fotos_urls : [],
        };
      })
      .sort((a, b) => compareByDateTimeDesc(a, b, 'data'));
  }

  const { data, error } = await supabaseClient
    .from('tubo_movimentacoes')
    .select(
      `
      id,
      tipo,
      quantidade,
      fornecedor,
      observacao,
      fotos_urls,
      data_movimentacao,
      created_at,
      funcionario:funcionarios ( nome, cargo ),
      registrado_por_profile:profiles!tubo_movimentacoes_registrado_por_fkey ( nome )
    `
    )
    .eq('tubo_id', tuboId)
    .order('data_movimentacao', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(translateSupabaseError(error));
  }

  return (data || []).map((m) => ({
    id: m.id,
    tipo: m.tipo,
    quantidade: Number(m.quantidade) || 0,
    data: m.data_movimentacao || m.created_at,
    detalhe:
      m.tipo === 'saida'
        ? m.funcionario
          ? `${m.funcionario.nome}${m.funcionario.cargo ? ` (${m.funcionario.cargo})` : ''}`
          : 'Saída de tubo'
        : m.fornecedor || 'Entrada no estoque',
    observacao: m.observacao || null,
    autor: m.registrado_por_profile ? m.registrado_por_profile.nome : null,
    fotos_urls: Array.isArray(m.fotos_urls) ? m.fotos_urls : [],
  }));
}



