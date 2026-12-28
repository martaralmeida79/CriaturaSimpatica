import 'dotenv/config';
import express from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { createBlankTeam, createInitialSeedState } from './src/data/seedState.ts';
import type {
  ClassroomAIReport,
  StoryReviewCategory,
  StoryReviewSuggestionItem,
  TaskPhase,
  TaskPriority,
  TaskStatus,
  TeamAIInsight,
  TeamGroup,
  TeamTask,
  WorkshopState,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'workshop-state.json');
const TEACHER_AUTH_FILE = path.join(DATA_DIR, 'teacher-auth.json');
const PORT = Number(process.env.PORT) || 3000;

interface StoredTeacherAuth {
  username: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface TeacherSession {
  username: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const teacherSessions = new Map<string, TeacherSession>();
const teacherLoginAttempts = new Map<string, { count: number; blockedUntil: number }>();

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqualText(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf-8');
  const bBuf = Buffer.from(b, 'utf-8');
  if (aBuf.length !== bBuf.length) {
    // Compare against dummy buffer to avoid fast length leak timing
    const dummy = Buffer.alloc(aBuf.length);
    crypto.timingSafeEqual(aBuf, dummy);
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function safeEqualHex(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'hex');
  const bBuf = Buffer.from(bHex, 'hex');
  if (aBuf.length !== bBuf.length || aBuf.length === 0) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function loadStoredTeacherAuth(): StoredTeacherAuth | null {
  try {
    if (!fs.existsSync(TEACHER_AUTH_FILE)) return null;
    const raw = fs.readFileSync(TEACHER_AUTH_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoredTeacherAuth>;
    if (
      parsed &&
      typeof parsed.username === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.passwordHash === 'string' &&
      parsed.username.trim().length > 0 &&
      parsed.salt.length > 0 &&
      parsed.passwordHash.length > 0
    ) {
      return {
        username: parsed.username.trim(),
        salt: parsed.salt,
        passwordHash: parsed.passwordHash,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('Could not read teacher auth store:', err);
  }
  return null;
}

function hasEnvTeacherPassword(): boolean {
  return Boolean(process.env.TEACHER_PASSWORD && process.env.TEACHER_PASSWORD.length > 0);
}

function getTeacherAuthConfigStatus(): { needsSetup: boolean; source: 'env' | 'stored' | 'none' } {
  if (hasEnvTeacherPassword()) {
    return { needsSetup: false, source: 'env' };
  }
  if (loadStoredTeacherAuth()) {
    return { needsSetup: false, source: 'stored' };
  }
  return { needsSetup: true, source: 'none' };
}

function verifyTeacherCredentials(usernameInput: string, passwordInput: string): boolean {
  const normalizedUser = usernameInput.trim().toLowerCase();
  if (!normalizedUser || !passwordInput) return false;

  if (hasEnvTeacherPassword()) {
    const envUser = (process.env.TEACHER_USERNAME || '').trim().toLowerCase();
    const envPass = process.env.TEACHER_PASSWORD || '';
    if (!envUser) return false;
    const userOk = safeEqualText(normalizedUser, envUser);
    const passOk = safeEqualText(passwordInput, envPass);
    return userOk && passOk;
  }

  const stored = loadStoredTeacherAuth();
  if (!stored) return false;
  const userOk = safeEqualText(normalizedUser, stored.username.toLowerCase());
  const { hash } = hashPassword(passwordInput, stored.salt);
  const passOk = safeEqualHex(hash, stored.passwordHash);
  return userOk && passOk;
}

function createTeacherSession(username: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  teacherSessions.set(token, {
    username: username.trim(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

function getValidTeacherSession(req: express.Request): TeacherSession | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = teacherSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    teacherSessions.delete(token);
    return null;
  }
  return session;
}

function requireTeacherAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const session = getValidTeacherSession(req);
  if (!session) {
    res.status(401).json({ error: 'Apenas o professor autenticado pode realizar esta ação.' });
    return;
  }
  next();
}

function loadState(): WorkshopState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as WorkshopState;
      if (parsed && Array.isArray(parsed.teams) && parsed.teams.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read persisted state, loading seed state:', err);
  }
  return createInitialSeedState();
}

let state: WorkshopState = loadState();

function persistState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist workshop state:', err);
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientGeminiError(err: unknown): boolean {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const lower = rawMsg.toLowerCase();
  return (
    rawMsg.includes('503') ||
    rawMsg.includes('429') ||
    rawMsg.includes('UNAVAILABLE') ||
    rawMsg.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable')
  );
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: {
    models: string[];
    contents: string;
    thinkingLevel?: ThinkingLevel;
    responseSchema: Record<string, unknown>;
  }
) {
  let lastError: unknown;
  for (let i = 0; i < params.models.length; i += 1) {
    const model = params.models[i];
    try {
      const config: Record<string, unknown> = {
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      };
      if (params.thinkingLevel && !model.includes('flash-lite')) {
        config.thinkingConfig = { thinkingLevel: params.thinkingLevel };
      }
      return await ai.models.generateContent({
        model,
        contents: params.contents,
        config,
      });
    } catch (err) {
      lastError = err;
      const retryable = isTransientGeminiError(err);
      const rawMsg = err instanceof Error ? err.message : String(err);
      const unsupportedParam =
        rawMsg.includes('INVALID_ARGUMENT') || rawMsg.includes('not found') || rawMsg.includes('404');
      if (i < params.models.length - 1 && (retryable || unsupportedParam)) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMsg = err instanceof Error ? err.message : String(err);
  if (rawMsg === 'MISSING_API_KEY') {
    return {
      status: 503,
      message: 'A chave GEMINI_API_KEY não está configurada no servidor. Verifique o painel Settings > Secrets.',
    };
  }
  if (rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('403') || rawMsg.includes('401')) {
    return {
      status: 403,
      message: 'Chave Gemini inválida ou sem permissão. Verifique a sua chave no painel Settings > Secrets.',
    };
  }
  if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
    return {
      status: 429,
      message: 'Limite de utilização da API Gemini atingido temporariamente. Tente novamente dentro de instantes.',
    };
  }
  if (isTransientGeminiError(err)) {
    return {
      status: 503,
      message: 'O serviço de IA está temporariamente com elevada procura. Tente novamente dentro de alguns segundos.',
    };
  }
  return {
    status: 500,
    message: 'Não foi possível concluir a análise de IA neste momento. Tente novamente dentro de instantes.',
  };
}

function summarizeTeamForPrompt(team: TeamGroup) {
  const totalTasks = team.tasks.length;
  const doneTasks = team.tasks.filter((t) => t.status === 'done').length;
  const doingTasks = team.tasks.filter((t) => t.status === 'doing').length;
  const todoTasks = team.tasks.filter((t) => t.status === 'todo').length;
  const wordCount = team.texto.trim() ? team.texto.trim().split(/\s+/).length : 0;

  return {
    id: team.id,
    name: team.name,
    members: team.members.map((m) => `${m.name} (${m.role})`),
    creature: team.creature,
    plan: team.plano,
    storyTitle: team.titulo,
    storyText: team.texto,
    wordCount,
    robotHelper: team.ajuda,
    peerReviewChecklist: {
      hasBeginningMiddleEnd: team.rever[0],
      punctuationAndCapitals: team.rever[1],
      makesSenseAloud: team.rever[2],
      consistentCreatureName: team.rever[3],
      liked: team.revisao.gostamos,
      toImprove: team.revisao.melhorar,
    },
    selfAssessmentLights: team.luz,
    reflectionOnAI: team.aprendemos,
    tasksSummary: {
      total: totalTasks,
      done: doneTasks,
      doing: doingTasks,
      todo: todoTasks,
      items: team.tasks.map((t) => ({
        title: t.title,
        phase: t.phase,
        status: t.status,
        assignee: t.assignee,
        priority: t.priority,
      })),
    },
  };
}

const VALID_PHASES: TaskPhase[] = ['criatura', 'plano', 'historia', 'revisao', 'entrega'];
const VALID_STATUSES: TaskStatus[] = ['todo', 'doing', 'done'];
const VALID_PRIORITIES: TaskPriority[] = ['alta', 'media', 'baixa'];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  function broadcastState(): void {
    const payload = JSON.stringify({ type: 'state:sync', payload: state });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    });
  }

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'state:sync', payload: state }));
  });

  // Teacher authentication routes (scrypt-hashed, Bearer token kept in memory)
  app.get('/api/auth/teacher/status', (_req, res) => {
    const status = getTeacherAuthConfigStatus();
    res.json(status);
  });

  app.get('/api/auth/teacher/session', (req, res) => {
    const session = getValidTeacherSession(req);
    if (!session) {
      res.json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, username: session.username });
  });

  app.post('/api/auth/teacher/setup', (req, res) => {
    const status = getTeacherAuthConfigStatus();
    if (!status.needsSetup) {
      res.status(403).json({ error: 'A conta de professor já está configurada.' });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (username.length < 2 || username.length > 60) {
      res.status(400).json({ error: 'O nome de utilizador deve ter entre 2 e 60 caracteres.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A palavra-passe deve ter pelo menos 6 caracteres.' });
      return;
    }

    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const { salt, hash } = hashPassword(password);
      const record: StoredTeacherAuth = {
        username,
        salt,
        passwordHash: hash,
        createdAt: new Date().toISOString(),
      };
      // Atomic exclusive write ensures setup can only run once
      fs.writeFileSync(TEACHER_AUTH_FILE, JSON.stringify(record, null, 2), {
        encoding: 'utf-8',
        flag: 'wx',
        mode: 0o600,
      });

      const token = createTeacherSession(username);
      res.status(201).json({ ok: true, token, username });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EEXIST') {
        res.status(403).json({ error: 'A conta de professor já foi configurada.' });
        return;
      }
      console.error('Erro ao guardar configuração inicial do professor:', err);
      res.status(500).json({ error: 'Não foi possível concluir a configuração inicial.' });
    }
  });

  app.post('/api/auth/teacher/login', (req, res) => {
    const status = getTeacherAuthConfigStatus();
    if (status.needsSetup) {
      res.status(409).json({ error: 'Configure primeiro o utilizador e palavra-passe do professor.' });
      return;
    }

    const ip = req.ip || 'unknown';
    const now = Date.now();
    const attempts = teacherLoginAttempts.get(ip);

    if (attempts && attempts.blockedUntil > now) {
      res.status(429).json({
        error: 'Demasiadas tentativas falhadas. Aguarde 15 minutos antes de tentar novamente.',
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Preencha o nome de utilizador e a palavra-passe.' });
      return;
    }

    if (!verifyTeacherCredentials(username, password)) {
      const count = attempts && attempts.blockedUntil <= now
        ? attempts.count + 1
        : (attempts?.count || 0) + 1;

      teacherLoginAttempts.set(ip, {
        count,
        blockedUntil: count >= 5 ? now + 15 * 60 * 1000 : 0,
      });

      res.status(count >= 5 ? 429 : 401).json({
        error: count >= 5
          ? 'Limite de tentativas atingido. Aguarde 15 minutos.'
          : 'Nome de utilizador ou palavra-passe incorretos.',
      });
      return;
    }

    teacherLoginAttempts.delete(ip);
    const token = createTeacherSession(username);
    res.json({ ok: true, token, username });
  });

  app.post('/api/auth/teacher/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      teacherSessions.delete(token);
    }
    res.json({ ok: true });
  });

  // REST API
  app.get('/api/state', (_req, res) => {
    res.json(state);
  });

  app.put('/api/teams/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = state.teams.findIndex((t) => t.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
      return;
    }

    const body = req.body as Partial<TeamGroup>;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dados inválidos.' });
      return;
    }

    const isTeacher = Boolean(getValidTeacherSession(req));
    const current = state.teams[idx];

    // Students may dismiss (clear to '') a teacherNote, but only the teacher may set a new teacherNote
    let nextTeacherNote = current.teacherNote;
    if (typeof body.teacherNote === 'string') {
      const trimmedNote = body.teacherNote.slice(0, 1000);
      if (isTeacher || trimmedNote === '') {
        nextTeacherNote = trimmedNote;
      } else if (trimmedNote !== current.teacherNote) {
        res.status(403).json({ error: 'Apenas o professor pode enviar orientações.' });
        return;
      }
    }

    // Students may update only their decision ('aproveitar' | 'ignorar' | '') on existing review suggestions
    let nextAjudaRevisao = current.ajudaRevisao;
    if (body.ajudaRevisao && typeof body.ajudaRevisao === 'object') {
      if (isTeacher) {
        nextAjudaRevisao = body.ajudaRevisao;
      } else if (current.ajudaRevisao && Array.isArray(current.ajudaRevisao.suggestions) && Array.isArray(body.ajudaRevisao.suggestions)) {
        const incomingDecisions = new Map<string, '' | 'aproveitar' | 'ignorar'>();
        for (const item of body.ajudaRevisao.suggestions) {
          if (item && typeof item.id === 'string') {
            const d = item.decision === 'aproveitar' || item.decision === 'ignorar' ? item.decision : '';
            incomingDecisions.set(item.id, d);
          }
        }
        nextAjudaRevisao = {
          ...current.ajudaRevisao,
          suggestions: current.ajudaRevisao.suggestions.map((existing) => ({
            ...existing,
            decision: incomingDecisions.has(existing.id)
              ? incomingDecisions.get(existing.id)
              : existing.decision ?? '',
          })),
        };
      }
    }

    const updated: TeamGroup = {
      ...current,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : current.name,
      members: Array.isArray(body.members) ? body.members.slice(0, 12) : current.members,
      creature: body.creature ? { ...current.creature, ...body.creature } : current.creature,
      plano: body.plano ? { ...current.plano, ...body.plano } : current.plano,
      titulo: typeof body.titulo === 'string' ? body.titulo.slice(0, 120) : current.titulo,
      texto: typeof body.texto === 'string' ? body.texto.slice(0, 6000) : current.texto,
      ajuda: body.ajuda ? { ...current.ajuda, ...body.ajuda } : current.ajuda,
      ...(nextAjudaRevisao ? { ajudaRevisao: nextAjudaRevisao } : {}),
      rever: Array.isArray(body.rever) && body.rever.length === 4 ? (body.rever.map(Boolean) as [boolean, boolean, boolean, boolean]) : current.rever,
      revisao: body.revisao ? { ...current.revisao, ...body.revisao } : current.revisao,
      luz: body.luz ? { ...current.luz, ...body.luz } : current.luz,
      aprendemos: typeof body.aprendemos === 'string' ? body.aprendemos.slice(0, 1000) : current.aprendemos,
      teacherNote: nextTeacherNote,
      lastActivityAt: new Date().toISOString(),
    };

    state.teams[idx] = updated;
    persistState();
    broadcastState();
    res.json(updated);
  });

  app.post('/api/teams/:id/tasks', requireTeacherAuth, (req, res) => {
    const id = Number(req.params.id);
    const team = state.teams.find((t) => t.id === id);
    if (!team) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
      return;
    }

    const body = req.body as Partial<TeamTask>;
    if (!body || typeof body.title !== 'string' || !body.title.trim()) {
      res.status(400).json({ error: 'O título da tarefa é obrigatório.' });
      return;
    }

    const phase: TaskPhase = VALID_PHASES.includes(body.phase as TaskPhase) ? (body.phase as TaskPhase) : 'historia';
    const status: TaskStatus = VALID_STATUSES.includes(body.status as TaskStatus) ? (body.status as TaskStatus) : 'todo';
    const priority: TaskPriority = VALID_PRIORITIES.includes(body.priority as TaskPriority) ? (body.priority as TaskPriority) : 'media';

    const newTask: TeamTask = {
      id: `t-${id}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: body.title.trim().slice(0, 140),
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 400) : '',
      phase,
      status,
      assignee: typeof body.assignee === 'string' && body.assignee.trim() ? body.assignee.trim().slice(0, 40) : 'Toda a equipa',
      priority,
      updatedAt: new Date().toISOString(),
    };

    team.tasks.push(newTask);
    team.lastActivityAt = new Date().toISOString();
    persistState();
    broadcastState();
    res.status(201).json(newTask);
  });

  app.patch('/api/teams/:id/tasks/:taskId', (req, res) => {
    const id = Number(req.params.id);
    const { taskId } = req.params;
    const team = state.teams.find((t) => t.id === id);
    if (!team) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
      return;
    }

    const taskIdx = team.tasks.findIndex((t) => t.id === taskId);
    if (taskIdx === -1) {
      res.status(404).json({ error: 'Tarefa não encontrada.' });
      return;
    }

    const body = req.body as Partial<TeamTask>;
    const existing = team.tasks[taskIdx];
    const isTeacher = Boolean(getValidTeacherSession(req));

    // Students may only change task status; editing task details requires teacher auth
    if (!isTeacher) {
      const requestedKeys = Object.keys(body || {});
      const hasNonStatusField = requestedKeys.some((k) => k !== 'status');
      if (hasNonStatusField || !VALID_STATUSES.includes(body.status as TaskStatus)) {
        res.status(403).json({ error: 'Apenas o professor pode editar os detalhes das tarefas.' });
        return;
      }
    }

    const updatedTask: TeamTask = isTeacher
      ? {
          ...existing,
          title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 140) : existing.title,
          description: typeof body.description === 'string' ? body.description.trim().slice(0, 400) : existing.description,
          phase: VALID_PHASES.includes(body.phase as TaskPhase) ? (body.phase as TaskPhase) : existing.phase,
          status: VALID_STATUSES.includes(body.status as TaskStatus) ? (body.status as TaskStatus) : existing.status,
          assignee: typeof body.assignee === 'string' && body.assignee.trim() ? body.assignee.trim().slice(0, 40) : existing.assignee,
          priority: VALID_PRIORITIES.includes(body.priority as TaskPriority) ? (body.priority as TaskPriority) : existing.priority,
          updatedAt: new Date().toISOString(),
        }
      : {
          ...existing,
          status: body.status as TaskStatus,
          updatedAt: new Date().toISOString(),
        };

    team.tasks[taskIdx] = updatedTask;
    team.lastActivityAt = new Date().toISOString();
    persistState();
    broadcastState();
    res.json(updatedTask);
  });

  app.delete('/api/teams/:id/tasks/:taskId', requireTeacherAuth, (req, res) => {
    const id = Number(req.params.id);
    const { taskId } = req.params;
    const team = state.teams.find((t) => t.id === id);
    if (!team) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
      return;
    }

    team.tasks = team.tasks.filter((t) => t.id !== taskId);
    team.lastActivityAt = new Date().toISOString();
    persistState();
    broadcastState();
    res.json({ ok: true });
  });

  app.post('/api/teams/:id/reset', requireTeacherAuth, (req, res) => {
    const id = Number(req.params.id);
    const idx = state.teams.findIndex((t) => t.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
      return;
    }
    const fresh = createBlankTeam(id);
    state.teams[idx] = fresh;
    persistState();
    broadcastState();
    res.json(fresh);
  });

  // AI Robot Helper for Step 3: Step A - Student team requests help (pending teacher approval)
// Registar pedido de ajuda — aguarda autorização da professora
app.post('/api/ai/robot-helper', (req, res) => {
  try {
    const { teamId, helpType } = req.body as {
      teamId?: number;
      helpType?: 'palavra' | 'rima' | 'ideia' | 'revisao';
    };

    if (!teamId || !['palavra', 'rima', 'ideia', 'revisao'].includes(helpType || '')) {
      res.status(400).json({ error: 'Pedido inválido.' });
      return;
    }

    const team = state.teams.find((t) => t.id === Number(teamId));

    if (!team) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
      return;
    }

    if (helpType === 'revisao') {
      if (!team.texto.trim()) {
        res.status(400).json({ error: 'Escrevam primeiro a história antes de pedir revisão ao robô.' });
        return;
      }

      if (team.ajudaRevisao?.status === 'pending') {
        res.status(409).json({ error: 'Já existe um pedido de revisão à espera de autorização.' });
        return;
      }

      team.ajudaRevisao = {
        status: 'pending',
        storySnapshot: team.texto,
        storyTitleSnapshot: team.titulo,
        requestedAt: new Date().toISOString(),
        summary: '',
        suggestions: [],
      };

      persistState();
      broadcastState();

      res.json({ ok: true, status: 'pending', requestKind: 'revisao' });
      return;
    }

    if (team.ajuda.status === 'pending') {
      res.status(409).json({ error: 'Já existe um pedido à espera de autorização.' });
      return;
    }

    team.ajuda = {
      ...team.ajuda,
      pedido: '',
      status: 'pending',
      helpType,
      suggestion: '',
      whyItHelps: '',
      requestedAt: new Date().toISOString(),
      reviewedAt: undefined,
    };

    persistState();
    broadcastState();

    res.json({ ok: true, status: 'pending', requestKind: 'ajuda' });
  } catch (err) {
    console.error('Erro ao registar pedido de ajuda:', err);
    res.status(500).json({ error: 'Não foi possível registar o pedido.' });
  }
});

// Limite de tentativas do PIN: 5 tentativas em 15 minutos
const teacherPinAttempts = new Map<
  string,
  { count: number; blockedUntil: number }
>();

// Autorizar ou rejeitar um pedido de ajuda (palavra/rima/ideia OU revisão da história)
app.post('/api/ai/robot-helper/review', async (req, res) => {
  try {
    const { teamId, decision, pin, requestKind } = req.body as {
      teamId?: number;
      decision?: 'approve' | 'reject';
      pin?: string;
      requestKind?: 'ajuda' | 'revisao';
    };

    const kind: 'ajuda' | 'revisao' = requestKind === 'revisao' ? 'revisao' : 'ajuda';

    if (!teamId || !['approve', 'reject'].includes(decision || '')) {
      res.status(400).json({ error: 'Dados do pedido inválidos.' });
      return;
    }

    // Accept either an active teacher Bearer session token OR the configured TEACHER_PIN
    const hasTeacherSession = Boolean(getValidTeacherSession(req));
    if (!hasTeacherSession) {
      const configuredPin = process.env.TEACHER_PIN;

      if (!configuredPin) {
        res.status(401).json({ error: 'Inicie sessão como professor para autorizar pedidos.' });
        return;
      }

      if (!pin) {
        res.status(400).json({ error: 'Introduza o PIN da professora ou inicie sessão.' });
        return;
      }

      const ip = req.ip || 'unknown';
      const attempts = teacherPinAttempts.get(ip);
      const now = Date.now();

      if (attempts && attempts.blockedUntil > now) {
        res.status(429).json({
          error: 'Demasiadas tentativas. Aguarda 15 minutos antes de tentar novamente.',
        });
        return;
      }

      if (!safeEqualText(pin, configuredPin)) {
        const count = attempts && attempts.blockedUntil <= now
          ? attempts.count + 1
          : (attempts?.count || 0) + 1;

        teacherPinAttempts.set(ip, {
          count,
          blockedUntil: count >= 5 ? now + 15 * 60 * 1000 : 0,
        });

        res.status(count >= 5 ? 429 : 401).json({
          error: count >= 5
            ? 'Atingiste o limite de tentativas. Aguarda 15 minutos.'
            : 'PIN incorreto.',
        });
        return;
      }

      teacherPinAttempts.delete(ip);
    }

    const team = state.teams.find((t) => t.id === Number(teamId));

    if (!team) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
      return;
    }

    // Revisão completa da história (etapa «Rever»)
    if (kind === 'revisao') {
      if (team.ajudaRevisao?.status !== 'pending') {
        res.status(409).json({ error: 'Este pedido de revisão já não está pendente.' });
        return;
      }

      if (decision === 'reject') {
        team.ajudaRevisao = {
          ...team.ajudaRevisao,
          status: 'rejected',
          reviewedAt: new Date().toISOString(),
        };

        persistState();
        broadcastState();

        res.json({ ok: true, status: 'rejected', requestKind: 'revisao' });
        return;
      }

      const storyToReview = (team.ajudaRevisao.storySnapshot || team.texto || '').trim();
      const titleToReview = (team.ajudaRevisao.storyTitleSnapshot || team.titulo || '').trim();

      if (!storyToReview) {
        res.status(400).json({ error: 'A história está vazia e não pode ser revista.' });
        return;
      }

      const ai = getGeminiClient();

      const reviewPrompt = `És o Robô Simpático de uma oficina de escrita do 2.º ano do 1.º Ciclo (crianças de 7-8 anos) em Portugal.
Regras pedagógicas MUITO importantes:
- Usa sempre português europeu simples, carinhoso e encorajador.
- NÃO reescrevas a história toda.
- NÃO substituas o texto original: apresenta sugestões curtas e organizadas para as crianças lerem e escolherem o que querem aproveitar.
- Analisa estes 5 aspetos:
  1. "ortografia": palavras mal escritas e a forma correta.
  2. "pontuacao": pontos finais, vírgulas, pontos de interrogação/exclamação e maiúsculas.
  3. "frases": frases incompletas ou pouco claras.
  4. "organizacao": encadeamento dos acontecimentos e se há princípio, meio e fim.
  5. "clareza": pequenas melhorias simples de vocabulário ou clareza para tornar a história mais interessante.
- Devolve entre 1 e 8 sugestões concretas e úteis, citando em "original" a palavra ou frase exata da história.
- Se o texto já estiver muito bom, dá 1 ou 2 sugestões suaves de enriquecimento.

Criatura da equipa: ${team.creature.nome || 'sem nome'}.
Título: "${titleToReview || '(sem título)'}".
Plano da equipa: Quem=${team.plano.quem}; Onde=${team.plano.onde}; Problema=${team.plano.problema}; Solução=${team.plano.solucao}.
História atual para rever:
"""
${storyToReview}
"""`;

      const response = await generateContentWithFallback(ai, {
        models: ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
        contents: reviewPrompt,
        thinkingLevel: ThinkingLevel.LOW,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'Resumo curto e encorajador para os alunos (1 a 2 frases).',
            },
            suggestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: {
                    type: Type.STRING,
                    description: 'Uma de: ortografia, pontuacao, frases, organizacao, clareza.',
                  },
                  original: {
                    type: Type.STRING,
                    description: 'Expressão ou frase original exata retirada da história.',
                  },
                  suggestion: {
                    type: Type.STRING,
                    description: 'Sugestão curta de melhoria sem reescrever a história toda.',
                  },
                  explanation: {
                    type: Type.STRING,
                    description: 'Explicação simples e pedagógica para crianças de 7-8 anos (1 frase).',
                  },
                },
                required: ['category', 'original', 'suggestion', 'explanation'],
              },
            },
          },
          required: ['summary', 'suggestions'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        summary?: string;
        suggestions?: Array<{
          category?: string;
          original?: string;
          suggestion?: string;
          explanation?: string;
        }>;
      };

      const validCategories: StoryReviewCategory[] = [
        'ortografia',
        'pontuacao',
        'frases',
        'organizacao',
        'clareza',
      ];

      const normalizedSuggestions: StoryReviewSuggestionItem[] = Array.isArray(parsed.suggestions)
        ? parsed.suggestions
            .slice(0, 10)
            .filter((item) => item && (item.original || item.suggestion))
            .map((item, idx) => ({
              id: `rev-${idx + 1}`,
              category: validCategories.includes(item.category as StoryReviewCategory)
                ? (item.category as StoryReviewCategory)
                : 'clareza',
              original: String(item.original ?? '').trim().slice(0, 400),
              suggestion: String(item.suggestion ?? '').trim().slice(0, 400),
              explanation: String(item.explanation ?? '').trim().slice(0, 400),
              decision: '',
            }))
        : [];

      const summary = String(
        parsed.summary ||
          'Muito bom trabalho! Leiam as sugestões com calma e escolham as que querem aproveitar.'
      )
        .trim()
        .slice(0, 600);

      team.ajudaRevisao = {
        ...team.ajudaRevisao,
        status: 'answered',
        summary,
        suggestions: normalizedSuggestions,
        reviewedAt: new Date().toISOString(),
      };

      persistState();
      broadcastState();

      res.json({
        ok: true,
        status: 'answered',
        requestKind: 'revisao',
        summary,
        suggestions: normalizedSuggestions,
      });
      return;
    }

    if (team.ajuda.status !== 'pending') {
      res.status(409).json({ error: 'Este pedido já não está pendente.' });
      return;
    }

    if (decision === 'reject') {
      team.ajuda = {
        ...team.ajuda,
        status: 'rejected',
        reviewedAt: new Date().toISOString(),
      };

      persistState();
      broadcastState();

      res.json({ ok: true, status: 'rejected' });
      return;
    }

    const helpType = team.ajuda.helpType;

    if (!helpType || !['palavra', 'rima', 'ideia'].includes(helpType)) {
      res.status(400).json({ error: 'Tipo de ajuda inválido.' });
      return;
    }

    const ai = getGeminiClient();

    const modeLabel =
      helpType === 'rima'
        ? 'uma rima divertida relacionada com a criatura ou o lugar da história'
        : helpType === 'ideia'
          ? 'uma sugestão curta (1 frase simples) para resolver ou terminar a história'
          : 'uma palavra expressiva e adequada ao 2.º ano para enriquecer o texto';

    const prompt = `És o Robô Simpático de uma oficina de escrita do 2.º ano do ensino básico (crianças de 7-8 anos) em Portugal.
Regra de ouro: dás APENAS UMA sugestão curta e gentil para as crianças decidirem se querem usar ou não. Não escrevas a história toda.
Criatura da equipa: ${team.creature.nome || 'sem nome'} (${team.creature.tracos.join(', ') || 'simpática'}).
Plano: Quem=${team.plano.quem}; Onde=${team.plano.onde}; Problema=${team.plano.problema}; Solução=${team.plano.solucao}.
Texto atual: "${team.texto || '(ainda vazio)'}".

Pede-se: ${modeLabel}.
Responde em português europeu claro, simples e motivador.`;

    const response = await generateContentWithFallback(ai, {
      models: ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
      contents: prompt,
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestion: {
            type: Type.STRING,
            description: 'A sugestão curta para o grupo (máx. 18 palavras).',
          },
          whyItHelps: {
            type: Type.STRING,
            description: 'Explicação simples para as crianças (1 frase).',
          },
        },
        required: ['suggestion', 'whyItHelps'],
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      suggestion: string;
      whyItHelps: string;
    };

    team.ajuda = {
      ...team.ajuda,
      status: 'answered',
      pedido: parsed.suggestion,
      suggestion: parsed.suggestion,
      whyItHelps: parsed.whyItHelps,
      reviewedAt: new Date().toISOString(),
    };

    persistState();
    broadcastState();

    res.json({ ok: true, status: 'answered', ...parsed });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

  // AI Classroom Analysis for the Teacher Dashboard
  app.post('/api/ai/analyze-classroom', requireTeacherAuth, async (_req, res) => {
    try {
      const ai = getGeminiClient();
      const snapshot = state.teams.map(summarizeTeamForPrompt);

      const prompt = `És um especialista pedagógico e orientador de escrita criativa e trabalho em equipa para o ensino básico (Portugal, língua portuguesa).
Analisa os dados reais atuais das 5 equipas da turma na oficina "A criatura simpática" (que combina gestão de tarefas em equipa + criação de personagem + planeamento + escrita de história + revisão entre pares + semáforo de autoavaliação).

Dados da turma:
${JSON.stringify(snapshot, null, 2)}

Produz uma análise pedagógica rigorosa, prática e personalizada em português:
1. Para a turma inteira: resumo executivo, uma ação prioritária imediata para o professor, e destaque de colaboração.
2. Para CADA uma das 5 equipas (pelo seu id exato):
   - attentionLevel: "excelente" (tudo bem encaminhado e completo), "no_caminho" (a progredir bem com pequenos ajustes), ou "precisa_apoio" (bloqueios no plano, texto muito curto/sem pontuação, tarefas paradas ou semáforo amarelo/vermelho).
   - summary: diagnóstico concreto baseado no que escreveram e nas tarefas feitas/pendentes.
   - strengths: 2 pontos fortes reais observados.
   - personalizedImprovements: 2 a 3 sugestões personalizadas e acionáveis (tanto para a escrita quanto para a divisão de tarefas em equipa).
   - suggestedTask: uma tarefa concreta e personalizada para adicionar ao quadro Kanban daquela equipa (com title, description, phase entre "criatura"|"plano"|"historia"|"revisao"|"entrega", e priority entre "alta"|"media"|"baixa").
   - teacherScript: uma frase acolhedora e específica que o professor pode enviar diretamente para o tablet daquela equipa.
   - rubricScores: pontuações de 1 a 5 (números inteiros) baseadas estritamente nas evidências atuais para: criatividade, estrutura, colaboracao, revisao.`;

      const response = await generateContentWithFallback(ai, {
        models: ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-neon', 'gemini-4-hydrogen'],
        contents: prompt,
        thinkingLevel: ThinkingLevel.MEDIUM,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            classOverview: { type: Type.STRING },
            classPriorityAction: { type: Type.STRING },
            collaborationHighlight: { type: Type.STRING },
            teams: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  teamId: { type: Type.INTEGER },
                  attentionLevel: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                  personalizedImprovements: { type: Type.ARRAY, items: { type: Type.STRING } },
                  suggestedTask: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      phase: { type: Type.STRING },
                      priority: { type: Type.STRING },
                    },
                    required: ['title', 'description', 'phase', 'priority'],
                  },
                  teacherScript: { type: Type.STRING },
                  rubricScores: {
                    type: Type.OBJECT,
                    properties: {
                      criatividade: { type: Type.INTEGER },
                      estrutura: { type: Type.INTEGER },
                      colaboracao: { type: Type.INTEGER },
                      revisao: { type: Type.INTEGER },
                    },
                    required: ['criatividade', 'estrutura', 'colaboracao', 'revisao'],
                  },
                },
                required: [
                  'teamId',
                  'attentionLevel',
                  'summary',
                  'strengths',
                  'personalizedImprovements',
                  'suggestedTask',
                  'teacherScript',
                  'rubricScores',
                ],
              },
            },
          },
          required: ['classOverview', 'classPriorityAction', 'collaborationHighlight', 'teams'],
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson) as Omit<ClassroomAIReport, 'generatedAt'>;
      const nowIso = new Date().toISOString();

      const sanitizedTeams: TeamAIInsight[] = (parsed.teams || []).map((item) => {
        const level =
          item.attentionLevel === 'excelente' || item.attentionLevel === 'no_caminho' || item.attentionLevel === 'precisa_apoio'
            ? item.attentionLevel
            : 'no_caminho';
        const phase: TaskPhase = VALID_PHASES.includes(item.suggestedTask?.phase as TaskPhase)
          ? (item.suggestedTask.phase as TaskPhase)
          : 'historia';
        const priority: TaskPriority = VALID_PRIORITIES.includes(item.suggestedTask?.priority as TaskPriority)
          ? (item.suggestedTask.priority as TaskPriority)
          : 'media';
        const clampScore = (n: number) => Math.max(1, Math.min(5, Math.round(Number(n) || 3)));

        return {
          teamId: Number(item.teamId),
          analyzedAt: nowIso,
          attentionLevel: level,
          summary: item.summary || '',
          strengths: Array.isArray(item.strengths) ? item.strengths.slice(0, 3) : [],
          personalizedImprovements: Array.isArray(item.personalizedImprovements)
            ? item.personalizedImprovements.slice(0, 4)
            : [],
          suggestedTask: {
            title: item.suggestedTask?.title || 'Rever progresso da equipa',
            description: item.suggestedTask?.description || '',
            phase,
            priority,
          },
          teacherScript: item.teacherScript || '',
          rubricScores: {
            criatividade: clampScore(item.rubricScores?.criatividade),
            estrutura: clampScore(item.rubricScores?.estrutura),
            colaboracao: clampScore(item.rubricScores?.colaboracao),
            revisao: clampScore(item.rubricScores?.revisao),
          },
        };
      });

      const report: ClassroomAIReport = {
        generatedAt: nowIso,
        classOverview: parsed.classOverview || '',
        classPriorityAction: parsed.classPriorityAction || '',
        collaborationHighlight: parsed.collaborationHighlight || '',
        teams: sanitizedTeams,
      };

      state.lastReport = report;
      persistState();
      broadcastState();
      res.json(report);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Single-team deep AI analysis
  app.post('/api/ai/analyze-team/:id', requireTeacherAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const team = state.teams.find((t) => t.id === id);
      if (!team) {
        res.status(404).json({ error: 'Equipa não encontrada.' });
        return;
      }

      const ai = getGeminiClient();
      const summary = summarizeTeamForPrompt(team);

      const prompt = `És um especialista pedagógico e orientador de escrita criativa e gestão de tarefas em equipa (2.º ano, Portugal).
Analisa especificamente o desempenho desta equipa e devolve orientações personalizadas e práticas em português:
${JSON.stringify(summary, null, 2)}

Devolve JSON estruturado com attentionLevel ("excelente"|"no_caminho"|"precisa_apoio"), summary, strengths (2), personalizedImprovements (3), suggestedTask (title, description, phase, priority), teacherScript (frase curta para o professor enviar à equipa), e rubricScores (1 a 5 para criatividade, estrutura, colaboracao, revisao).`;

      const response = await generateContentWithFallback(ai, {
        models: ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
        contents: prompt,
        thinkingLevel: ThinkingLevel.LOW,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            attentionLevel: { type: Type.STRING },
            summary: { type: Type.STRING },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            personalizedImprovements: { type: Type.ARRAY, items: { type: Type.STRING } },
            suggestedTask: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                phase: { type: Type.STRING },
                priority: { type: Type.STRING },
              },
              required: ['title', 'description', 'phase', 'priority'],
            },
            teacherScript: { type: Type.STRING },
            rubricScores: {
              type: Type.OBJECT,
              properties: {
                criatividade: { type: Type.INTEGER },
                estrutura: { type: Type.INTEGER },
                colaboracao: { type: Type.INTEGER },
                revisao: { type: Type.INTEGER },
              },
              required: ['criatividade', 'estrutura', 'colaboracao', 'revisao'],
            },
          },
          required: [
            'attentionLevel',
            'summary',
            'strengths',
            'personalizedImprovements',
            'suggestedTask',
            'teacherScript',
            'rubricScores',
          ],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<TeamAIInsight, 'teamId' | 'analyzedAt'>;
      const nowIso = new Date().toISOString();
      const level =
        parsed.attentionLevel === 'excelente' || parsed.attentionLevel === 'no_caminho' || parsed.attentionLevel === 'precisa_apoio'
          ? parsed.attentionLevel
          : 'no_caminho';
      const phase: TaskPhase = VALID_PHASES.includes(parsed.suggestedTask?.phase as TaskPhase)
        ? (parsed.suggestedTask.phase as TaskPhase)
        : 'historia';
      const priority: TaskPriority = VALID_PRIORITIES.includes(parsed.suggestedTask?.priority as TaskPriority)
        ? (parsed.suggestedTask.priority as TaskPriority)
        : 'media';
      const clampScore = (n: number) => Math.max(1, Math.min(5, Math.round(Number(n) || 3)));

      const insight: TeamAIInsight = {
        teamId: id,
        analyzedAt: nowIso,
        attentionLevel: level,
        summary: parsed.summary || '',
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 3) : [],
        personalizedImprovements: Array.isArray(parsed.personalizedImprovements)
          ? parsed.personalizedImprovements.slice(0, 4)
          : [],
        suggestedTask: {
          title: parsed.suggestedTask?.title || 'Rever progresso',
          description: parsed.suggestedTask?.description || '',
          phase,
          priority,
        },
        teacherScript: parsed.teacherScript || '',
        rubricScores: {
          criatividade: clampScore(parsed.rubricScores?.criatividade),
          estrutura: clampScore(parsed.rubricScores?.estrutura),
          colaboracao: clampScore(parsed.rubricScores?.colaboracao),
          revisao: clampScore(parsed.rubricScores?.revisao),
        },
      };

      if (!state.lastReport) {
        state.lastReport = {
          generatedAt: nowIso,
          classOverview: 'Análise parcial iniciada por equipa. Execute a análise completa da turma para uma visão global.',
          classPriorityAction: 'Acompanhe as equipas com pedido de apoio no semáforo.',
          collaborationHighlight: 'Equipas a colaborar em tempo real.',
          teams: [insight],
        };
      } else {
        const existingIdx = state.lastReport.teams.findIndex((t) => t.teamId === id);
        if (existingIdx >= 0) {
          state.lastReport.teams[existingIdx] = insight;
        } else {
          state.lastReport.teams.push(insight);
        }
        state.lastReport.generatedAt = nowIso;
      }

      persistState();
      broadcastState();
      res.json(insight);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`A Criatura Simpática server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
