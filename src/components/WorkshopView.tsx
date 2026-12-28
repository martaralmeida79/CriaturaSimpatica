import React, { useState } from 'react';
import {
  Volume2,
  Square,
  Check,
  Copy,
  RotateCcw,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  MessageSquare,
  CheckCircle2,
  Circle,
  Clock,
} from 'lucide-react';
import type {
  CreatureExtra,
  EyeCount,
  HelpRequestType,
  LightValue,
  StoryReviewCategory,
  StoryReviewSuggestionDecision,
  TaskPhase,
  TaskStatus,
  TeamGroup,
  TeamTask,
} from '../types.ts';
import {
  CREATURE_COLORS,
  CREATURE_LIKES,
  CREATURE_TRAITS,
  STORY_STARTERS,
} from '../data/seedState.ts';
import { getStepDone, getWordCount, STATUS_LABELS } from '../utils/teamHelpers.ts';
import { CreatureSvg } from './CreatureSvg.tsx';

interface WorkshopViewProps {
  team: TeamGroup;
  allTeams: TeamGroup[];
  backendAvailable?: boolean;
  isTeacher?: boolean;
  onBackendDetected?: () => void;
  onUpdateTeam: (patch: Partial<TeamGroup>) => void;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus) => void;
  onResetTeam: () => void;
  onOpenTaskBoard: () => void;
}

const STEP_META: Array<{ label: string; phase: TaskPhase }> = [
  { label: 'A criatura', phase: 'criatura' },
  { label: 'O plano', phase: 'plano' },
  { label: 'A história', phase: 'historia' },
  { label: 'Rever', phase: 'revisao' },
  { label: 'Semáforo e livro', phase: 'entrega' },
];

const LIGHT_OPTIONS: Array<{ value: Exclude<LightValue, ''>; label: string; dotClass: string }> = [
  { value: 'verde', label: 'Sei bem', dotClass: 'bg-emerald-600 dark:bg-emerald-500' },
  { value: 'amarelo', label: 'Mais ou menos', dotClass: 'bg-amber-500 dark:bg-amber-400' },
  { value: 'vermelho', label: 'Preciso de ajuda', dotClass: 'bg-red-600 dark:bg-red-500' },
];

const REVIEW_CHECKS = [
  'Tem início, meio e fim.',
  'As frases começam com letra maiúscula e acabam com ponto.',
  'Faz sentido quando a lemos em voz alta.',
  'O nome da criatura é sempre o mesmo.',
];

const REVIEW_CATEGORY_META: Record<
  StoryReviewCategory,
  { label: string; badgeClass: string }
> = {
  ortografia: {
    label: 'Ortografia',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  },
  pontuacao: {
    label: 'Pontuação',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  frases: {
    label: 'Construção das frases',
    badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
  },
  organizacao: {
    label: 'Organização',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  },
  clareza: {
    label: 'Clareza e vocabulário',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
};

export const WorkshopView: React.FC<WorkshopViewProps> = ({
  team,
  allTeams,
  backendAvailable = true,
  isTeacher = false,
  onBackendDetected,
  onUpdateTeam,
  onUpdateTaskStatus,
  onResetTeam,
  onOpenTaskBoard,
}) => {
  const [step, setStep] = useState<number>(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [robotLoading, setRobotLoading] = useState(false);
  const [robotError, setRobotError] = useState('');
  const [robotWhy, setRobotWhy] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState('');

  const currentPhase = STEP_META[step].phase;
  const phaseTasks = team.tasks.filter((t) => t.phase === currentPhase);
  const wordCount = getWordCount(team.texto);

  const toggleTrait = (trait: string) => {
    const exists = team.creature.tracos.includes(trait);
    const next = exists
      ? team.creature.tracos.filter((t) => t !== trait)
      : [...team.creature.tracos, trait];
    onUpdateTeam({ creature: { ...team.creature, tracos: next } });
  };

  const toggleLike = (like: string) => {
    const exists = team.creature.gosta.includes(like);
    const next = exists
      ? team.creature.gosta.filter((l) => l !== like)
      : [...team.creature.gosta, like];
    onUpdateTeam({ creature: { ...team.creature, gosta: next } });
  };

  const appendStarter = (starter: string) => {
    const cur = team.texto;
    const sep = cur && !/\s$/.test(cur) ? ' ' : '';
    onUpdateTeam({ texto: `${cur}${sep}${starter}` });
  };

  const handleSpeak = () => {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (synth.speaking) {
      synth.cancel();
      setIsSpeaking(false);
      return;
    }
    const content = `${team.titulo ? `${team.titulo}. ` : ''}${team.texto}`.trim();
    if (!content) return;
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.lang = 'pt-PT';
    utterance.rate = 0.92;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    synth.speak(utterance);
  };

  const handleCopyStory = async () => {
    const content = `${team.titulo.trim() ? `${team.titulo.trim()}\n\n` : ''}${team.texto.trim()}`.trim();
    if (!content) {
      setCopyMessage('Ainda não há história para copiar.');
      return;
    }
    try {
      await navigator.clipboard.writeText(content);
      setCopyMessage('História copiada para a área de transferência.');
      setTimeout(() => setCopyMessage(''), 3500);
    } catch {
      setCopyMessage('Não foi possível copiar automaticamente. Selecione o texto da página.');
    }
  };

  
const askRobotHelper = async (helpType: HelpRequestType) => {
  setRobotLoading(true);
  setRobotError('');
  setRobotWhy('');

  const saveLocalPending = () => {
    onUpdateTeam({
      ajuda: {
        ...team.ajuda,
        pedido: '',
        status: 'pending',
        helpType,
        suggestion: '',
        whyItHelps: '',
        requestedAt: new Date().toISOString(),
        reviewedAt: undefined,
      },
    });
    setRobotWhy(
      'Pedido registado! No modo estático (sem servidor de IA), a professora pode autorizar uma sugestão do banco criativo no Painel do Professor, ou podem escrever uma sugestão manualmente abaixo.'
    );
  };

  try {
    const res = await fetch('/api/ai/robot-helper', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: team.id, helpType }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      saveLocalPending();
      return;
    }

    const data = (await res.json()) as { status?: string; error?: string };

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao enviar o pedido à professora.');
    }

    if (!backendAvailable) {
      onBackendDetected?.();
    }

    onUpdateTeam({
      ajuda: {
        ...team.ajuda,
        pedido: '',
        status: 'pending',
        helpType,
        suggestion: '',
        whyItHelps: '',
        requestedAt: new Date().toISOString(),
        reviewedAt: undefined,
      },
    });
    setRobotWhy(
      'Pedido enviado à professora. O robô só responderá depois de autorização.'
    );
  } catch (err) {
    if (err instanceof TypeError) {
      // Network unreachable / static hosting without API server
      saveLocalPending();
    } else {
      setRobotError(
        err instanceof Error ? err.message : 'Erro ao pedir ajuda.'
      );
    }
  } finally {
    setRobotLoading(false);
  }
};


const askRobotStoryReview = async () => {
  if (!team.texto.trim()) {
    setReviewError('Escrevam primeiro a história no passo 3 antes de pedir ajuda para rever.');
    return;
  }

  setReviewLoading(true);
  setReviewError('');

  const saveLocalPendingReview = () => {
    onUpdateTeam({
      ajudaRevisao: {
        status: 'pending',
        storySnapshot: team.texto,
        storyTitleSnapshot: team.titulo,
        requestedAt: new Date().toISOString(),
        summary: '',
        suggestions: [],
      },
    });
  };

  try {
    const res = await fetch('/api/ai/robot-helper', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: team.id, helpType: 'revisao' }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      saveLocalPendingReview();
      return;
    }

    const data = (await res.json()) as { status?: string; error?: string };

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao enviar o pedido de revisão à professora.');
    }

    if (!backendAvailable) {
      onBackendDetected?.();
    }

    saveLocalPendingReview();
  } catch (err) {
    if (err instanceof TypeError) {
      saveLocalPendingReview();
    } else {
      setReviewError(
        err instanceof Error ? err.message : 'Erro ao pedir ajuda para rever a história.'
      );
    }
  } finally {
    setReviewLoading(false);
  }
};

const handleReviewSuggestionDecision = (
  suggestionId: string,
  decision: StoryReviewSuggestionDecision
) => {
  if (!team.ajudaRevisao?.suggestions) return;
  onUpdateTeam({
    ajudaRevisao: {
      ...team.ajudaRevisao,
      suggestions: team.ajudaRevisao.suggestions.map((item) =>
        item.id === suggestionId
          ? { ...item, decision: item.decision === decision ? '' : decision }
          : item
      ),
    },
  });
};

  const cycleTaskStatus = (task: TeamTask) => {
    const nextStatus: TaskStatus =
      task.status === 'todo' ? 'doing' : task.status === 'doing' ? 'done' : 'todo';
    onUpdateTaskStatus(task.id, nextStatus);
  };

  const goToStep = (next: number) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6">
      {/* Teacher personalized message banner when sent by teacher */}
      {team.teacherNote.trim() && (
        <div
          role="region"
          aria-label="Orientação do professor"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/30 px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <MessageSquare className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                Orientação enviada pelo professor
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-100 mt-0.5">{team.teacherNote}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onUpdateTeam({ teacherNote: '' })}
            className="self-start sm:self-center px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 whitespace-nowrap shrink-0"
          >
            Confirmar leitura
          </button>
        </div>
      )}

      {/* 5-step guided navigation */}
      <nav aria-label="Passos da oficina" className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {STEP_META.map((item, idx) => {
          const isCurrent = step === idx;
          const isDone = getStepDone(idx, team);
          return (
            <button
              key={item.phase}
              type="button"
              onClick={() => goToStep(idx)}
              aria-current={isCurrent ? 'step' : undefined}
              className={`min-h-[56px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                isCurrent
                  ? 'bg-blue-600 border-blue-600 text-white dark:bg-blue-500 dark:border-blue-500'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:border-blue-300 dark:hover:border-blue-700'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold font-mono-tabular shrink-0 ${
                  isCurrent
                    ? 'bg-white/20 text-white'
                    : isDone
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isDone && !isCurrent ? <Check className="w-4 h-4" /> : idx + 1}
              </span>
              <span className="text-sm font-semibold leading-tight truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main layout: Primary stage + Phase task checklist sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-6">
          {/* STEP 0: A CRIATURA */}
          {step === 0 && (
            <>
              <div className="space-y-1">
                <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  01. A nossa criatura
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Definam em equipa as características da criatura protagonista.
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  As 3 regras do robô
                </h3>
                <ul className="list-disc pl-5 text-sm text-slate-700 dark:text-slate-300 space-y-1">
                  <li>O robô ajuda, mas quem decide é a equipa.</li>
                  <li>Confirmamos sempre o que o robô sugere antes de aceitar.</li>
                  <li>Não escrevemos dados pessoais (nomes completos, moradas, escola).</li>
                </ul>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-7 space-y-5">
                  <div>
                    <label
                      htmlFor="creature-name"
                      className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                    >
                      Como se chama a nossa criatura?
                    </label>
                    <input
                      id="creature-name"
                      type="text"
                      maxLength={30}
                      value={team.creature.nome}
                      onChange={(e) =>
                        onUpdateTeam({ creature: { ...team.creature, nome: e.target.value } })
                      }
                      placeholder="ex.: Pixel"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      De que cor é?
                    </span>
                    <div className="flex flex-wrap gap-3">
                      {CREATURE_COLORS.map((c) => {
                        const selected = team.creature.cor === c.hex;
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            aria-label={`Cor ${c.label}`}
                            aria-pressed={selected}
                            onClick={() =>
                              onUpdateTeam({ creature: { ...team.creature, cor: c.hex } })
                            }
                            style={{ backgroundColor: c.hex }}
                            className={`w-11 h-11 rounded-full transition-transform ${
                              selected
                                ? 'ring-4 ring-blue-600 dark:ring-blue-400 ring-offset-2 ring-offset-white dark:ring-offset-slate-900 scale-105'
                                : 'opacity-85 hover:opacity-100'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      Quantos olhos tem?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {(['1', '2', '3'] as EyeCount[]).map((num) => {
                        const active = team.creature.olhos === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              onUpdateTeam({ creature: { ...team.creature, olhos: num } })
                            }
                            className={`min-h-[44px] px-4 rounded-xl border text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                            }`}
                          >
                            {num === '1' ? '1 olho' : `${num} olhos`}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      O que tem a mais?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'orelhas', label: 'Orelhas' },
                          { id: 'antenas', label: 'Antenas' },
                          { id: 'asas', label: 'Asas' },
                        ] as Array<{ id: CreatureExtra; label: string }>
                      ).map((opt) => {
                        const active = team.creature.extra === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              onUpdateTeam({ creature: { ...team.creature, extra: opt.id } })
                            }
                            className={`min-h-[44px] px-4 rounded-xl border text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      Como é? <span className="font-normal text-slate-500">(escolham as que quiserem)</span>
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {CREATURE_TRAITS.map((trait) => {
                        const active = team.creature.tracos.includes(trait);
                        return (
                          <button
                            key={trait}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleTrait(trait)}
                            className={`min-h-[42px] px-3.5 rounded-xl border text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {trait}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      Do que gosta?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {CREATURE_LIKES.map((like) => {
                        const active = team.creature.gosta.includes(like);
                        return (
                          <button
                            key={like}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleLike(like)}
                            className={`min-h-[42px] px-3.5 rounded-xl border text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {like}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Live creature preview */}
                <div className="md:col-span-5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-6 flex flex-col items-center text-center gap-3 sticky top-6">
                  <CreatureSvg creature={team.creature} className="w-48 h-48" />
                  <p className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
                    {team.creature.nome.trim() || 'Criatura sem nome'}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {[
                      team.creature.tracos.length ? `É ${team.creature.tracos.join(', ')}.` : '',
                      team.creature.gosta.length ? `Gosta de ${team.creature.gosta.join(', ')}.` : '',
                    ]
                      .filter(Boolean)
                      .join(' ') || 'Escolham os traços e gostos da criatura.'}
                  </p>
                </div>
              </div>
            </>
          )}

          {/* STEP 1: O PLANO */}
          {step === 1 && (
            <>
              <div className="space-y-1">
                <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  02. O plano da história
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Escrevam palavras ou frases curtas para organizar a aventura antes de redigir.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="plan-quem" className="block text-sm font-semibold mb-1">
                    Quem?
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    A criatura e quem mais aparece?
                  </p>
                  <textarea
                    id="plan-quem"
                    rows={3}
                    value={team.plano.quem}
                    onChange={(e) =>
                      onUpdateTeam({ plano: { ...team.plano, quem: e.target.value } })
                    }
                    placeholder="ex.: o Pixel e uma gaivota"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="plan-onde" className="block text-sm font-semibold mb-1">
                    Onde?
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    Em que lugar acontece?
                  </p>
                  <textarea
                    id="plan-onde"
                    rows={3}
                    value={team.plano.onde}
                    onChange={(e) =>
                      onUpdateTeam({ plano: { ...team.plano, onde: e.target.value } })
                    }
                    placeholder="ex.: numa praia cheia de conchas"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="plan-prob" className="block text-sm font-semibold mb-1">
                    Qual é o problema?
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    O que corre mal na história?
                  </p>
                  <textarea
                    id="plan-prob"
                    rows={3}
                    value={team.plano.problema}
                    onChange={(e) =>
                      onUpdateTeam({ plano: { ...team.plano, problema: e.target.value } })
                    }
                    placeholder="ex.: perdeu o chapéu favorito"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="plan-sol" className="block text-sm font-semibold mb-1">
                    Como se resolve?
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    Como acaba a aventura?
                  </p>
                  <textarea
                    id="plan-sol"
                    rows={3}
                    value={team.plano.solucao}
                    onChange={(e) =>
                      onUpdateTeam({ plano: { ...team.plano, solucao: e.target.value } })
                    }
                    placeholder="ex.: a gaivota ajudou a encontrá-lo"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </>
          )}

          {/* STEP 2: A HISTÓRIA */}
          {step === 2 && (
            <>
              <div className="space-y-1">
                <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  03. A nossa história
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Transformem o plano numa história completa com início, meio e fim.
                </p>
              </div>

              <div>
                <label htmlFor="story-title" className="block text-sm font-semibold mb-1.5">
                  Título da história
                </label>
                <input
                  id="story-title"
                  type="text"
                  maxLength={80}
                  value={team.titulo}
                  onChange={(e) => onUpdateTeam({ titulo: e.target.value })}
                  placeholder="ex.: O chapéu voador do Pixel"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <span className="block text-sm font-semibold mb-2">Frases para começar</span>
                <div className="flex flex-wrap gap-2">
                  {STORY_STARTERS.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => appendStarter(starter)}
                      className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 whitespace-nowrap shrink-0"
                    >
                      {starter.trim()}…
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="story-text" className="block text-sm font-semibold mb-1.5">
                  Texto da história
                </label>
                <textarea
                  id="story-text"
                  rows={8}
                  value={team.texto}
                  onChange={(e) => onUpdateTeam({ texto: e.target.value })}
                  placeholder="Era uma vez…"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 text-base leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="mt-2.5 flex items-center justify-between gap-4">
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {wordCount === 1 ? '1 palavra' : `${wordCount} palavras`}
                  </span>
                  {typeof window !== 'undefined' && 'speechSynthesis' in window && (
                    <button
                      type="button"
                      onClick={handleSpeak}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      {isSpeaking ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-4 h-4" />}
                      {isSpeaking ? 'Parar leitura' : 'Ouvir a história'}
                    </button>
                  )}
                </div>
              </div>

              {/* Controlled AI Robot Helper */}
              <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      Uma ajuda do robô
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      O grupo pode pedir uma sugestão ao robô e decidir em equipa se a quer usar.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={robotLoading || team.ajuda.status === 'pending'}
                      onClick={() => askRobotHelper('palavra')}
                      className="px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Pedir 1 palavra
                    </button>
                    <button
                      type="button"
                      disabled={robotLoading || team.ajuda.status === 'pending'}
                      onClick={() => askRobotHelper('rima')}
                      className="px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Pedir 1 rima
                    </button>
                    <button
                      type="button"
                      disabled={robotLoading || team.ajuda.status === 'pending'}
                      onClick={() => askRobotHelper('ideia')}
                      className="px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Ideia de final
                    </button>
                  </div>
                </div>

                {robotLoading && (
                  <p className="text-xs text-blue-600 dark:text-blue-400">
                    A enviar pedido para a professora…
                  </p>
                )}
                {team.ajuda.status === 'pending' && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                    Pedido enviado à professora ({team.ajuda.helpType === 'rima' ? '1 rima' : team.ajuda.helpType === 'ideia' ? 'ideia de final' : '1 palavra'}). A aguardar autorização para o robô responder.
                  </p>
                )}
                {team.ajuda.status === 'rejected' && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    A professora sugeriu continuarem a escrever em equipa sem a ajuda do robô neste momento.
                  </p>
                )}
                {team.ajuda.status === 'answered' && team.ajuda.whyItHelps && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Sugestão autorizada: {team.ajuda.whyItHelps}
                  </p>
                )}
                {robotError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{robotError}</p>
                )}
                {robotWhy && team.ajuda.status !== 'pending' && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">{robotWhy}</p>
                )}

                <div>
                  <label htmlFor="robot-suggestion" className="block text-xs font-semibold mb-1.5">
                    O que o robô sugeriu?
                  </label>
                  <input
                    id="robot-suggestion"
                    type="text"
                    maxLength={140}
                    value={team.ajuda.pedido}
                    onChange={(e) =>
                      onUpdateTeam({ ajuda: { ...team.ajuda, pedido: e.target.value } })
                    }
                    placeholder="ex.: a palavra «reluzente»"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold mb-2">Usámos a sugestão?</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      aria-pressed={team.ajuda.usamos === 'sim'}
                      onClick={() => onUpdateTeam({ ajuda: { ...team.ajuda, usamos: 'sim' } })}
                      className={`min-h-[40px] px-4 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 ${
                        team.ajuda.usamos === 'sim'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Sim, usámos
                    </button>
                    <button
                      type="button"
                      aria-pressed={team.ajuda.usamos === 'nao'}
                      onClick={() => onUpdateTeam({ ajuda: { ...team.ajuda, usamos: 'nao' } })}
                      className={`min-h-[40px] px-4 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 ${
                        team.ajuda.usamos === 'nao'
                          ? 'bg-slate-800 dark:bg-slate-200 border-slate-800 dark:border-slate-200 text-white dark:text-slate-900'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Não usámos
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* STEP 3: REVER */}
          {step === 3 && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                    04. Rever a história
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Troquem com outra equipa, leiam em voz alta e assinalem os critérios.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label htmlFor="reviewer-select" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Revisto por:
                  </label>
                  <select
                    id="reviewer-select"
                    value={team.revisao.reviewerGroup ?? ''}
                    onChange={(e) =>
                      onUpdateTeam({
                        revisao: {
                          ...team.revisao,
                          reviewerGroup: e.target.value ? Number(e.target.value) : null,
                        },
                      })
                    }
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
                  >
                    <option value="">Selecionar equipa</option>
                    {allTeams
                      .filter((t) => t.id !== team.id)
                      .map((other) => (
                        <option key={other.id} value={other.id}>
                          {other.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-5 space-y-2 max-h-64 overflow-y-auto">
                {team.texto.trim() ? (
                  <>
                    {team.titulo.trim() && (
                      <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                        {team.titulo.trim()}
                      </h3>
                    )}
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                      {team.texto.trim()}
                    </p>
                  </>
                ) : (
                  <p className="text-sm italic text-slate-500 dark:text-slate-400">
                    Ainda não há história escrita para rever. Voltem ao passo 3.
                  </p>
                )}
              </div>

              {/* AI Story Review Helper (Reuses teacher authorization workflow) */}
              <div className="bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      Ajuda do robô para rever a história
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      O robô só analisa a história depois da autorização da professora e nunca muda o vosso texto sozinho.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={
                      reviewLoading ||
                      !team.texto.trim() ||
                      team.ajudaRevisao?.status === 'pending'
                    }
                    onClick={() => void askRobotStoryReview()}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {reviewLoading
                      ? 'A enviar pedido…'
                      : 'Pedir ajuda ao robô para rever a história'}
                  </button>
                </div>

                {!team.texto.trim() && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Escrevam primeiro a história no passo 3 para poderem pedir uma revisão.
                  </p>
                )}

                {reviewLoading && (
                  <p className="text-xs text-blue-700 dark:text-blue-300">
                    A enviar pedido de revisão à professora…
                  </p>
                )}

                {team.ajudaRevisao?.status === 'pending' && (
                  <p className="text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3.5 py-2.5">
                    Pedido enviado à professora para rever a história. O robô só vai analisar o texto depois da autorização da professora.
                  </p>
                )}

                {team.ajudaRevisao?.status === 'rejected' && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2.5">
                    A professora sugeriu fazerem primeiro a revisão em equipa antes de pedir ajuda ao robô.
                  </p>
                )}

                {reviewError && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {reviewError}
                  </p>
                )}

                {team.ajudaRevisao?.status === 'answered' && (
                  <div className="space-y-3 pt-1">
                    {team.ajudaRevisao.storySnapshot !== team.texto && (
                      <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                        Atenção: já alteraram o texto depois deste pedido. Estas sugestões são da versão anterior da história — podem pedir uma nova revisão se quiserem.
                      </p>
                    )}

                    {team.ajudaRevisao.summary && (
                      <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3.5 py-2.5">
                        {team.ajudaRevisao.summary}
                      </p>
                    )}

                    {team.ajudaRevisao.suggestions && team.ajudaRevisao.suggestions.length > 0 ? (
                      <div className="space-y-2.5">
                        {team.ajudaRevisao.suggestions.map((item) => {
                          const meta =
                            REVIEW_CATEGORY_META[item.category] || REVIEW_CATEGORY_META.clareza;
                          return (
                            <div
                              key={item.id}
                              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-pressed={item.decision === 'aproveitar'}
                                    onClick={() =>
                                      handleReviewSuggestionDecision(item.id, 'aproveitar')
                                    }
                                    className={`px-3 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                                      item.decision === 'aproveitar'
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                                    }`}
                                  >
                                    Quero aproveitar
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={item.decision === 'ignorar'}
                                    onClick={() =>
                                      handleReviewSuggestionDecision(item.id, 'ignorar')
                                    }
                                    className={`px-3 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                                      item.decision === 'ignorar'
                                        ? 'bg-slate-800 dark:bg-slate-200 border-slate-800 dark:border-slate-200 text-white dark:text-slate-900'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400'
                                    }`}
                                  >
                                    Manter como está
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2.5 space-y-0.5">
                                  <span className="block font-semibold text-slate-500 dark:text-slate-400">
                                    Na vossa história:
                                  </span>
                                  <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                                    {item.original}
                                  </p>
                                </div>
                                <div className="rounded-lg bg-blue-50/70 dark:bg-blue-950/30 p-2.5 space-y-0.5">
                                  <span className="block font-semibold text-blue-700 dark:text-blue-300">
                                    Sugestão:
                                  </span>
                                  <p className="text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                                    {item.suggestion}
                                  </p>
                                </div>
                              </div>

                              <p className="text-xs text-slate-600 dark:text-slate-300">
                                <span className="font-semibold">Porquê?</span> {item.explanation}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-emerald-700 dark:text-emerald-300">
                        Parabéns! O robô não encontrou problemas para corrigir nesta história.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Decidam em equipa quais sugestões querem usar. O texto só muda quando vocês o editarem!
                      </p>
                      <button
                        type="button"
                        onClick={() => goToStep(2)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Voltar ao passo 3 para editar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                {REVIEW_CHECKS.map((label, idx) => {
                  const checked = Boolean(team.rever[idx]);
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={checked}
                      onClick={() => {
                        const next = [...team.rever] as [boolean, boolean, boolean, boolean];
                        next[idx] = !next[idx];
                        onUpdateTeam({ rever: next });
                      }}
                      className={`w-full min-h-[56px] px-4 py-3 rounded-xl border text-left flex items-center gap-4 transition-colors ${
                        checked
                          ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 text-transparent'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                      </span>
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rev-liked" className="block text-sm font-semibold mb-1.5">
                    Uma coisa de que gostámos
                  </label>
                  <textarea
                    id="rev-liked"
                    rows={3}
                    value={team.revisao.gostamos}
                    onChange={(e) =>
                      onUpdateTeam({ revisao: { ...team.revisao, gostamos: e.target.value } })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="rev-improve" className="block text-sm font-semibold mb-1.5">
                    Uma coisa para melhorar
                  </label>
                  <textarea
                    id="rev-improve"
                    rows={3}
                    value={team.revisao.melhorar}
                    onChange={(e) =>
                      onUpdateTeam({ revisao: { ...team.revisao, melhorar: e.target.value } })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </>
          )}

          {/* STEP 4: SEMÁFORO E LIVRO */}
          {step === 4 && (
            <>
              <div className="space-y-1">
                <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  05. Semáforo e página do livro
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Avaliem a autonomia da equipa e revejam a página final do livro.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-2.5">
                  <span className="block text-sm font-semibold">
                    Sei dizer quando o robô se pode enganar.
                  </span>
                  <div className="flex flex-wrap gap-3">
                    {LIGHT_OPTIONS.map((opt) => {
                      const active = team.luz.enganar === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onUpdateTeam({ luz: { ...team.luz, enganar: opt.value } })
                          }
                          className={`flex flex-col items-center gap-2 p-3 rounded-xl border min-w-[96px] transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-slate-400'
                          }`}
                        >
                          <span
                            className={`w-10 h-10 rounded-full ${opt.dotClass} ${
                              active ? 'opacity-100 ring-2 ring-offset-2 ring-blue-600 dark:ring-offset-slate-900' : 'opacity-60'
                            }`}
                          />
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <span className="block text-sm font-semibold">Sei rever o meu texto.</span>
                  <div className="flex flex-wrap gap-3">
                    {LIGHT_OPTIONS.map((opt) => {
                      const active = team.luz.rever === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onUpdateTeam({ luz: { ...team.luz, rever: opt.value } })
                          }
                          className={`flex flex-col items-center gap-2 p-3 rounded-xl border min-w-[96px] transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-slate-400'
                          }`}
                        >
                          <span
                            className={`w-10 h-10 rounded-full ${opt.dotClass} ${
                              active ? 'opacity-100 ring-2 ring-offset-2 ring-blue-600 dark:ring-offset-slate-900' : 'opacity-60'
                            }`}
                          />
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="learned-ai" className="block text-sm font-semibold mb-1.5">
                  O que aprendemos sobre o robô?
                </label>
                <textarea
                  id="learned-ai"
                  rows={2}
                  value={team.aprendemos}
                  onChange={(e) => onUpdateTeam({ aprendemos: e.target.value })}
                  placeholder="ex.: o robô dá ideias, mas quem decide somos nós"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-3">
                <h3 className="text-lg font-display font-semibold">A nossa página do livro</h3>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  <div className="sm:col-span-4 flex justify-center">
                    <CreatureSvg creature={team.creature} className="w-40 h-40" />
                  </div>
                  <div className="sm:col-span-8 space-y-2">
                    <h4 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
                      {team.titulo.trim() || 'Sem título'}
                    </h4>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                      {team.texto.trim() || 'A história aparece aqui quando a equipa a escrever.'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                      Escrito pela {team.name}, com apoio responsável do robô.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyStory}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-4 h-4" />
                    Copiar história
                  </button>
                  {isTeacher && (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 text-sm font-semibold whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Começar de novo
                    </button>
                  )}
                  {copyMessage && (
                    <span role="status" className="text-xs text-slate-600 dark:text-slate-300">
                      {copyMessage}
                    </span>
                  )}
                </div>

                {isTeacher && confirmReset && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 text-sm">
                    <span className="text-slate-700 dark:text-slate-200">
                      Apagar o trabalho e tarefas desta equipa?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onResetTeam();
                        setConfirmReset(false);
                        setStep(0);
                      }}
                      className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold"
                    >
                      Sim, apagar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Bottom step navigation */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Voltar
              </button>
            ) : (
              <span />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={() => goToStep(step + 1)}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
              >
                Seguinte: {STEP_META[step + 1].label}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <span />
            )}
          </div>
        </div>

        {/* Right sidebar: Live Team Tasks for the current step */}
        <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Tarefas desta fase
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Toque para avançar o estado
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenTaskBoard}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Ver quadro completo
            </button>
          </div>

          {phaseTasks.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Sem tarefas associadas a esta fase.
              </p>
              <button
                type="button"
                onClick={onOpenTaskBoard}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Gerir no quadro
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {phaseTasks.map((task) => {
                const isDone = task.status === 'done';
                const isDoing = task.status === 'doing';
                return (
                  <li key={task.id} className="py-3 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => cycleTaskStatus(task)}
                      className="w-full text-left flex items-start gap-3 group rounded-lg p-1.5 -m-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : isDoing ? (
                        <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium ${
                            isDone
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {STATUS_LABELS[task.status]} · {task.assignee}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              Membros da equipa
            </h4>
            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
              {team.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{m.name}</span>
                  <span>{m.role}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
