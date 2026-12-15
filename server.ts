import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { createBlankTeam, createInitialSeedState } from './src/data/seedState.ts';
import type {
  ClassroomAIReport,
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
const PORT = Number(process.env.PORT) || 3000;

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
  return {
    status: 500,
    message: `Não foi possível concluir a análise de IA: ${rawMsg}`,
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

    const current = state.teams[idx];
    const updated: TeamGroup = {
      ...current,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : current.name,
      members: Array.isArray(body.members) ? body.members.slice(0, 8) : current.members,
      creature: body.creature ? { ...current.creature, ...body.creature } : current.creature,
      plano: body.plano ? { ...current.plano, ...body.plano } : current.plano,
      titulo: typeof body.titulo === 'string' ? body.titulo.slice(0, 120) : current.titulo,
      texto: typeof body.texto === 'string' ? body.texto.slice(0, 6000) : current.texto,
      ajuda: body.ajuda ? { ...current.ajuda, ...body.ajuda } : current.ajuda,
      rever: Array.isArray(body.rever) && body.rever.length === 4 ? (body.rever.map(Boolean) as [boolean, boolean, boolean, boolean]) : current.rever,
      revisao: body.revisao ? { ...current.revisao, ...body.revisao } : current.revisao,
      luz: body.luz ? { ...current.luz, ...body.luz } : current.luz,
      aprendemos: typeof body.aprendemos === 'string' ? body.aprendemos.slice(0, 1000) : current.aprendemos,
      teacherNote: typeof body.teacherNote === 'string' ? body.teacherNote.slice(0, 1000) : current.teacherNote,
      lastActivityAt: new Date().toISOString(),
    };

    state.teams[idx] = updated;
    persistState();
    broadcastState();
    res.json(updated);
  });

  app.post('/api/teams/:id/tasks', (req, res) => {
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
    const updatedTask: TeamTask = {
      ...existing,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 140) : existing.title,
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 400) : existing.description,
      phase: VALID_PHASES.includes(body.phase as TaskPhase) ? (body.phase as TaskPhase) : existing.phase,
      status: VALID_STATUSES.includes(body.status as TaskStatus) ? (body.status as TaskStatus) : existing.status,
      assignee: typeof body.assignee === 'string' && body.assignee.trim() ? body.assignee.trim().slice(0, 40) : existing.assignee,
      priority: VALID_PRIORITIES.includes(body.priority as TaskPriority) ? (body.priority as TaskPriority) : existing.priority,
      updatedAt: new Date().toISOString(),
    };

    team.tasks[taskIdx] = updatedTask;
    team.lastActivityAt = new Date().toISOString();
    persistState();
    broadcastState();
    res.json(updatedTask);
  });

  app.delete('/api/teams/:id/tasks/:taskId', (req, res) => {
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

  app.post('/api/teams/:id/reset', (req, res) => {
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
      helpType?: 'palavra' | 'rima' | 'ideia';
    };

    if (!teamId || !['palavra', 'rima', 'ideia'].includes(helpType || '')) {
      res.status(400).json({ error: 'Pedido inválido.' });
      return;
    }

    const team = state.teams.find((t) => t.id === Number(teamId));

    if (!team) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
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

    res.json({ ok: true, status: 'pending' });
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

// Autorizar ou rejeitar um pedido de ajuda
app.post('/api/ai/robot-helper/review', async (req, res) => {
  try {
    const { teamId, decision, pin } = req.body as {
      teamId?: number;
      decision?: 'approve' | 'reject';
      pin?: string;
    };

    if (!teamId || !['approve', 'reject'].includes(decision || '') || !pin) {
      res.status(400).json({ error: 'Dados do pedido inválidos.' });
      return;
    }

    const configuredPin = process.env.TEACHER_PIN;

    if (!configuredPin) {
      res.status(500).json({ error: 'O PIN da professora não está configurado no servidor.' });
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

    if (pin !== configuredPin) {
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

    const team = state.teams.find((t) => t.id === Number(teamId));

    if (!team) {
      res.status(404).json({ error: 'Equipa não encontrada.' });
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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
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
  app.post('/api/ai/analyze-classroom', async (_req, res) => {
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

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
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
  app.post('/api/ai/analyze-team/:id', async (req, res) => {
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

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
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
