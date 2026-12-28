import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  PlusCircle,
  Send,
  ArrowUpRight,
  LogOut,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  ClassStudent,
  ClassroomAIReport,
  ExcelStudentDraft,
  SchoolClass,
  TaskPhase,
  TaskPriority,
  TaskStatus,
  TeamAIInsight,
  TeamGroup,
  TeamTask,
} from '../types.ts';
import {
  formatTimeShort,
  getCompletedStepsCount,
  getTaskStats,
  getWordCount,
  PHASE_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
} from '../utils/teamHelpers.ts';
import {
  generateLocalRobotSuggestion,
  generateLocalStoryReview,
} from '../utils/robotSuggestions.ts';
import { CreatureSvg } from './CreatureSvg.tsx';
import { TeacherClassManager } from './TeacherClassManager.tsx';

interface TeacherDashboardViewProps {
  teams: TeamGroup[];
  lastReport: ClassroomAIReport | null;
  backendAvailable?: boolean;
  teacherToken: string | null;
  teacherUsername: string | null;
  onTeacherLogout: () => Promise<void>;
  authReady: boolean;
  firebaseUser: User | null;
  isAuthorizedTeacher: boolean;
  classes: SchoolClass[];
  activeClassId: string;
  students: ClassStudent[];
  syncingFirebase: boolean;
  onSignInTeacher: () => Promise<void>;
  onSignOutTeacher: () => Promise<void>;
  onSelectClass: (classId: string) => Promise<void>;
  onCreateClass: (params: {
    name: string;
    schoolYear: string;
    schoolName: string;
    notes: string;
    copyCurrentTeams: boolean;
  }) => Promise<void>;
  onImportExcelStudents: (
    drafts: ExcelStudentDraft[],
    replaceExisting: boolean
  ) => Promise<void>;
  onSaveStudent: (
    student: Omit<ClassStudent, 'id' | 'classId' | 'ownerUid'> & { id?: string }
  ) => Promise<void>;
  onDeleteStudent: (studentId: string) => Promise<void>;
  onReportGenerated: (report: ClassroomAIReport) => void;
  onCreateTaskForTeam: (teamId: number, task: Omit<TeamTask, 'id' | 'updatedAt'>) => Promise<void>;
  onUpdateTaskStatusForTeam: (teamId: number, taskId: string, status: TaskStatus) => Promise<void>;
  onSendTeacherNote: (teamId: number, note: string) => Promise<void>;
  onUpdateTeam: (teamId: number, patch: Partial<TeamGroup>) => void;
  onOpenTeamWorkshop: (teamId: number) => void;
}

const ATTENTION_META: Record<
  TeamAIInsight['attentionLevel'],
  { label: string; colorClass: string; Icon: React.FC<{ className?: string }> }
> = {
  excelente: {
    label: 'Excelente',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  no_caminho: {
    label: 'No caminho',
    colorClass: 'text-blue-700 dark:text-blue-400',
    Icon: TrendingUp,
  },
  precisa_apoio: {
    label: 'Precisa de apoio',
    colorClass: 'text-red-700 dark:text-red-400',
    Icon: AlertTriangle,
  },
};

function lightSummary(team: TeamGroup): { label: string; toneClass: string } {
  const { enganar, rever } = team.luz;
  if (enganar === 'vermelho' || rever === 'vermelho') {
    return { label: 'Vermelho (Ajuda)', toneClass: 'text-red-700 dark:text-red-400' };
  }
  if (enganar === 'amarelo' || rever === 'amarelo') {
    return { label: 'Amarelo (Atenção)', toneClass: 'text-amber-700 dark:text-amber-400' };
  }
  if (enganar === 'verde' && rever === 'verde') {
    return { label: 'Verde (Autónomo)', toneClass: 'text-emerald-700 dark:text-emerald-400' };
  }
  return { label: 'Por preencher', toneClass: 'text-slate-500 dark:text-slate-400' };
}

export const TeacherDashboardView: React.FC<TeacherDashboardViewProps> = ({
  teams,
  lastReport,
  backendAvailable = true,
  teacherToken,
  teacherUsername,
  onTeacherLogout,
  authReady,
  firebaseUser,
  isAuthorizedTeacher,
  classes,
  activeClassId,
  students,
  syncingFirebase,
  onSignInTeacher,
  onSignOutTeacher,
  onSelectClass,
  onCreateClass,
  onImportExcelStudents,
  onSaveStudent,
  onDeleteStudent,
  onReportGenerated,
  onCreateTaskForTeam,
  onUpdateTaskStatusForTeam,
  onSendTeacherNote,
  onUpdateTeam,
  onOpenTeamWorkshop,
}) => {
  const [selectedTeamId, setSelectedTeamId] = useState<number>(teams[0]?.id ?? 1);
  const [teamDetailView, setTeamDetailView] = useState<'all_data' | 'ai_coaching'>('all_data');
  const [analyzingAll, setAnalyzingAll] = useState(false);
  const [analyzingTeamId, setAnalyzingTeamId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');
  const [reviewingKey, setReviewingKey] = useState<string | null>(null);
  const [teacherPin, setTeacherPin] = useState('');
  const autoTriggeredRef = useRef(false);

  const pendingHelpRequests: Array<{
    team: TeamGroup;
    requestKind: 'ajuda' | 'revisao';
    label: string;
    detail: string;
  }> = [];

  for (const t of teams) {
    if (t.ajuda.status === 'pending') {
      const typeLabel =
        t.ajuda.helpType === 'rima'
          ? 'Pedir 1 rima'
          : t.ajuda.helpType === 'ideia'
            ? 'Ideia para o final'
            : 'Pedir 1 palavra';
      pendingHelpRequests.push({
        team: t,
        requestKind: 'ajuda',
        label: typeLabel,
        detail: `Criatura: ${t.creature.nome || 'Sem nome'} · ${getWordCount(t.texto)} palavras escritas`,
      });
    }
    if (t.ajudaRevisao?.status === 'pending') {
      const snapshotWords = getWordCount(t.ajudaRevisao.storySnapshot || t.texto);
      pendingHelpRequests.push({
        team: t,
        requestKind: 'revisao',
        label: 'Rever história completa (IA)',
        detail: `Criatura: ${t.creature.nome || 'Sem nome'} · ${snapshotWords} palavras na versão enviada`,
      });
    }
  }

  const buildAuthHeaders = (includeJson = false): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    if (teacherToken) headers.Authorization = `Bearer ${teacherToken}`;
    return headers;
  };

const handleReviewHelp = async (
  teamId: number,
  decision: 'approve' | 'reject',
  requestKind: 'ajuda' | 'revisao' = 'ajuda'
) => {
  if (!backendAvailable) {
    const targetTeam = teams.find((t) => t.id === teamId);
    if (!targetTeam) return;

    if (requestKind === 'revisao') {
      if (!targetTeam.ajudaRevisao) return;
      if (decision === 'reject') {
        onUpdateTeam(teamId, {
          ajudaRevisao: {
            ...targetTeam.ajudaRevisao,
            status: 'rejected',
            reviewedAt: new Date().toISOString(),
          },
        });
        return;
      }
      const localReview = generateLocalStoryReview(targetTeam);
      onUpdateTeam(teamId, {
        ajudaRevisao: {
          ...targetTeam.ajudaRevisao,
          status: 'answered',
          summary: localReview.summary,
          suggestions: localReview.suggestions,
          reviewedAt: new Date().toISOString(),
        },
      });
      return;
    }

    if (decision === 'reject') {
      onUpdateTeam(teamId, {
        ajuda: {
          ...targetTeam.ajuda,
          status: 'rejected',
          reviewedAt: new Date().toISOString(),
        },
      });
      return;
    }
    const helpType = targetTeam.ajuda.helpType || 'palavra';
    const local = generateLocalRobotSuggestion(targetTeam, helpType);
    onUpdateTeam(teamId, {
      ajuda: {
        ...targetTeam.ajuda,
        status: 'answered',
        pedido: local.suggestion,
        suggestion: local.suggestion,
        whyItHelps: local.whyItHelps,
        reviewedAt: new Date().toISOString(),
      },
    });
    return;
  }

  const key = `${teamId}-${requestKind}`;
  setReviewingKey(key);
  setErrorMsg('');

  try {
    const res = await fetch('/api/ai/robot-helper/review', {
      method: 'POST',
      headers: buildAuthHeaders(true),
      body: JSON.stringify({
        teamId,
        decision,
        pin: teacherPin,
        requestKind,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? ((await res.json()) as { error?: string })
      : {};

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao responder ao pedido.');
    }

    setTeacherPin('');
  } catch (err) {
    setErrorMsg(
      err instanceof Error ? err.message : 'Erro ao processar autorização.'
    );
  } finally {
    setReviewingKey(null);
  }
};


  const selectedTeam = teams.find((t) => t.id === selectedTeamId) ?? teams[0];
  const selectedInsight = lastReport?.teams.find((i) => i.teamId === selectedTeam?.id) ?? null;

  // Sync draft message when switching team or receiving new AI analysis
  useEffect(() => {
    if (selectedTeam?.teacherNote) {
      setNoteDraft(selectedTeam.teacherNote);
    } else if (selectedInsight?.teacherScript) {
      setNoteDraft(selectedInsight.teacherScript);
    } else {
      setNoteDraft('');
    }
    setActionFeedback('');
  }, [selectedTeamId, selectedInsight?.teacherScript, selectedTeam?.teacherNote]);

  const runClassroomAnalysis = async () => {
    if (!backendAvailable) {
      setErrorMsg(
        'Esta versão pública no GitHub Pages funciona em modo estático local (sem servidor Node/Gemini). Para análise automática por IA, execute o servidor com GEMINI_API_KEY.'
      );
      return;
    }

    setAnalyzingAll(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/ai/analyze-classroom', {
        method: 'POST',
        headers: buildAuthHeaders(),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Servidor de IA indisponível neste alojamento estático.');
      }
      const data = (await res.json()) as ClassroomAIReport & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao analisar a turma.');
      }
      onReportGenerated(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao comunicar com a IA.');
    } finally {
      setAnalyzingAll(false);
    }
  };

  const runSingleTeamAnalysis = async (teamId: number) => {
    if (!backendAvailable) {
      setErrorMsg(
        'Esta versão pública no GitHub Pages funciona em modo estático local (sem servidor Node/Gemini). Para análise automática por IA, execute o servidor com GEMINI_API_KEY.'
      );
      return;
    }

    setAnalyzingTeamId(teamId);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/ai/analyze-team/${teamId}`, {
        method: 'POST',
        headers: buildAuthHeaders(),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Servidor de IA indisponível neste alojamento estático.');
      }
      const data = (await res.json()) as TeamAIInsight & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao analisar a equipa.');
      }
      const nextTeams = lastReport
        ? lastReport.teams.some((t) => t.teamId === teamId)
          ? lastReport.teams.map((t) => (t.teamId === teamId ? data : t))
          : [...lastReport.teams, data]
        : [data];
      onReportGenerated({
        generatedAt: data.analyzedAt,
        classOverview:
          lastReport?.classOverview ||
          'Análise individual atualizada. Execute a análise global para atualizar a síntese da turma.',
        classPriorityAction: lastReport?.classPriorityAction || '',
        collaborationHighlight: lastReport?.collaborationHighlight || '',
        teams: nextTeams,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao analisar equipa.');
    } finally {
      setAnalyzingTeamId(null);
    }
  };

  // Automatically trigger AI analysis on first authenticated visit if backend is active and no report exists yet
  useEffect(() => {
    if (backendAvailable && teacherToken && !lastReport && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      void runClassroomAnalysis();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendAvailable, teacherToken]);

  // Aggregate KPIs
  const totalTasks = teams.reduce((acc, t) => acc + t.tasks.length, 0);
  const doneTasks = teams.reduce(
    (acc, t) => acc + t.tasks.filter((task) => task.status === 'done').length,
    0
  );
  const taskCompletionPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const totalStepsDone = teams.reduce((acc, t) => acc + getCompletedStepsCount(t), 0);
  const totalWords = teams.reduce((acc, t) => acc + getWordCount(t.texto), 0);
  const supportCount = teams.filter(
    (t) =>
      t.luz.enganar === 'vermelho' ||
      t.luz.rever === 'vermelho' ||
      lastReport?.teams.find((i) => i.teamId === t.id)?.attentionLevel === 'precisa_apoio'
  ).length;

  const isSelectedStale =
    selectedTeam &&
    selectedInsight &&
    new Date(selectedTeam.lastActivityAt).getTime() >
      new Date(selectedInsight.analyzedAt).getTime() + 1000;

  const handleAddSuggestedTask = async () => {
    if (!selectedTeam || !selectedInsight) return;
    await onCreateTaskForTeam(selectedTeam.id, {
      title: selectedInsight.suggestedTask.title,
      description: selectedInsight.suggestedTask.description,
      phase: selectedInsight.suggestedTask.phase as TaskPhase,
      status: 'todo',
      assignee: 'Toda a equipa',
      priority: selectedInsight.suggestedTask.priority as TaskPriority,
    });
    setActionFeedback(`Tarefa adicionada ao quadro da ${selectedTeam.name}.`);
  };

  const handleSendNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !noteDraft.trim()) return;
    await onSendTeacherNote(selectedTeam.id, noteDraft.trim());
    setActionFeedback(`Orientação enviada para o ecrã da ${selectedTeam.name}.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
            Painel do Professor · Análise Pedagógica por IA
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Monitorização em tempo real das tarefas e textos das equipas com diagnóstico automático e sugestões personalizadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {lastReport && (
            <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              Última análise: {formatTimeShort(lastReport.generatedAt)}
            </span>
          )}
          <button
            type="button"
            disabled={analyzingAll}
            onClick={runClassroomAnalysis}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${analyzingAll ? 'animate-spin' : ''}`} />
            {analyzingAll ? 'A analisar turma…' : 'Analisar turma com IA'}
          </button>
          {(teacherToken || teacherUsername) && (
            <button
              type="button"
              onClick={() => void onTeacherLogout()}
              className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              Terminar sessão{teacherUsername ? ` (${teacherUsername})` : ''}
            </button>
          )}
        </div>
      </div>

      {/* Firebase Database Manager: Teacher Login, Classes, Excel Student Upload & 5 Teams */}
      <TeacherClassManager
        authReady={authReady}
        user={firebaseUser}
        isAuthorizedTeacher={isAuthorizedTeacher}
        classes={classes}
        activeClassId={activeClassId}
        students={students}
        teams={teams}
        syncingFirebase={syncingFirebase}
        onSignIn={onSignInTeacher}
        onSignOut={onSignOutTeacher}
        onSelectClass={onSelectClass}
        onCreateClass={onCreateClass}
        onImportExcelStudents={onImportExcelStudents}
        onSaveStudent={onSaveStudent}
        onDeleteStudent={onDeleteStudent}
      />

      {/* Error feedback if Gemini call fails */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-5 py-4 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-800 dark:text-red-200">
                Não foi possível concluir a análise automática
              </p>
              <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={runClassroomAnalysis}
            className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-700 text-xs font-semibold text-red-800 dark:text-red-200 whitespace-nowrap shrink-0"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Pending Robot Help Authorizations */}
      {pendingHelpRequests.length > 0 && (
        <section
          aria-label="Pedidos de ajuda ao robô"
          className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-2xl p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Pedidos de ajuda ao robô a aguardar autorização ({pendingHelpRequests.length})
            </h3>
            {teacherToken || (!backendAvailable && isAuthorizedTeacher) ? (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {backendAvailable
                  ? 'Autorizado pela sessão do professor'
                  : 'Modo estático: gera sugestão do banco criativo offline'}
              </span>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label
                  htmlFor="teacher-pin"
                  className="text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  PIN da professora:
                </label>
                <input
                  id="teacher-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={teacherPin}
                  onChange={(e) => setTeacherPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6 algarismos"
                  className="w-full sm:w-44 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingHelpRequests.map((reqItem) => {
              const t = reqItem.team;
              const key = `${t.id}-${reqItem.requestKind}`;
              const busy = reviewingKey === key;
              const canReview =
                Boolean(teacherToken) ||
                (!backendAvailable && isAuthorizedTeacher) ||
                teacherPin.length === 6;
              return (
                <div
                  key={key}
                  className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.name} · {reqItem.label}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {reqItem.detail}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy || !canReview}
                      onClick={() => handleReviewHelp(t.id, 'approve', reqItem.requestKind)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                    >
                      {busy
                        ? reqItem.requestKind === 'revisao'
                          ? 'A rever…'
                          : 'A gerar…'
                        : reqItem.requestKind === 'revisao'
                          ? 'Autorizar e rever história'
                          : 'Autorizar e gerar sugestão'}
                    </button>
                    <button
                      type="button"
                      disabled={busy || !canReview}
                      onClick={() => handleReviewHelp(t.id, 'reject', reqItem.requestKind)}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      Recusar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4-column Classroom KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tarefas concluídas</p>
          <p className="text-2xl font-display font-semibold font-mono-tabular text-slate-900 dark:text-slate-100 mt-1">
            {doneTasks}/{totalTasks}{' '}
            <span className="text-sm font-normal text-slate-500">({taskCompletionPct}%)</span>
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Passos da oficina</p>
          <p className="text-2xl font-display font-semibold font-mono-tabular text-slate-900 dark:text-slate-100 mt-1">
            {totalStepsDone}/{teams.length * 5}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total de palavras</p>
          <p className="text-2xl font-display font-semibold font-mono-tabular text-slate-900 dark:text-slate-100 mt-1">
            {totalWords}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Equipas a precisar de apoio</p>
          <p
            className={`text-2xl font-display font-semibold font-mono-tabular mt-1 ${
              supportCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {supportCount}
          </p>
        </div>
      </div>

      {/* Classroom AI Overview */}
      {analyzingAll && !lastReport ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 animate-pulse">
          <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
          <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-full" />
          <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-4/5" />
        </div>
      ) : (
        lastReport && (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-2">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Síntese pedagógica da turma
              </h3>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {lastReport.classOverview}
              </p>
              {lastReport.collaborationHighlight && (
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                  Destaque de colaboração: {lastReport.collaborationHighlight}
                </p>
              )}
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 space-y-1.5">
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                Ação prioritária agora
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                {lastReport.classPriorityAction}
              </p>
            </div>
          </section>
        )
      )}

      {/* Team Matrix + Personalized Deep-Dive */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Matrix table */}
        <div className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Desempenho por equipa
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Clique numa equipa para ver sugestões
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-semibold">Equipa</th>
                  <th className="py-3 px-3 font-semibold text-right">Passos</th>
                  <th className="py-3 px-3 font-semibold text-right">Tarefas</th>
                  <th className="py-3 px-3 font-semibold text-right">Palavras</th>
                  <th className="py-3 px-4 font-semibold">Estado IA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {teams.map((team) => {
                  const steps = getCompletedStepsCount(team);
                  const stats = getTaskStats(team);
                  const words = getWordCount(team.texto);
                  const insight = lastReport?.teams.find((i) => i.teamId === team.id);
                  const att = insight ? ATTENTION_META[insight.attentionLevel] : null;
                  const isSelected = team.id === selectedTeam?.id;

                  return (
                    <tr
                      key={team.id}
                      onClick={() => setSelectedTeamId(team.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {team.name}
                        </p>
                        <p className={`text-xs mt-0.5 ${lightSummary(team).toneClass}`}>
                          Semáforo: {lightSummary(team).label}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {steps}/5
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {stats.done}/{stats.total}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {words}
                      </td>
                      <td className="py-3.5 px-4">
                        {att ? (
                          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${att.colorClass}`}>
                            <att.Icon className="w-3.5 h-3.5 shrink-0" />
                            {att.label}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Por analisar</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Complete Team Data & Personalized AI Coaching Panel */}
        {selectedTeam && (
          <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-4">
                <CreatureSvg creature={selectedTeam.creature} className="w-14 h-14 shrink-0" />
                <div>
                  <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                    {selectedTeam.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Criatura: {selectedTeam.creature.nome || 'Sem nome'} ·{' '}
                    {selectedTeam.members.length > 0
                      ? selectedTeam.members.map((m) => m.name).join(', ')
                      : 'Sem alunos atribuídos'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={analyzingTeamId === selectedTeam.id}
                  onClick={() => runSingleTeamAnalysis(selectedTeam.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${analyzingTeamId === selectedTeam.id ? 'animate-spin' : ''}`}
                  />
                  {analyzingTeamId === selectedTeam.id ? 'A analisar…' : 'Reanalisar equipa'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTeamWorkshop(selectedTeam.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                >
                  Abrir oficina
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Sub-view Switcher: Complete Team Data vs AI Coaching */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <button
                type="button"
                onClick={() => setTeamDetailView('all_data')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  teamDetailView === 'all_data'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                Todos os dados da equipa
              </button>
              <button
                type="button"
                onClick={() => setTeamDetailView('ai_coaching')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  teamDetailView === 'ai_coaching'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                Diagnóstico IA e Sugestões
              </button>
            </div>

            {teamDetailView === 'all_data' ? (
              <div className="space-y-4">
                {/* 1. Membros / Alunos da equipa */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Alunos e funções da equipa ({selectedTeam.members.length})
                  </h4>
                  {selectedTeam.members.length === 0 ? (
                    <p className="text-xs text-slate-500">Nenhum aluno atribuído a esta equipa.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedTeam.members.map((m) => {
                        const stu = students.find((s) => s.id === m.id);
                        return (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs"
                          >
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {stu?.studentNumber ? `${stu.studentNumber} · ` : ''}
                              {m.name}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {m.role || 'Elemento'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. Criatura & Plano */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 text-xs">
                    <h4 className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Perfil da Criatura
                    </h4>
                    <p><span className="font-semibold">Nome:</span> {selectedTeam.creature.nome || '—'}</p>
                    <p><span className="font-semibold">Olhos:</span> {selectedTeam.creature.olhos} · <span className="font-semibold">Extra:</span> {selectedTeam.creature.extra}</p>
                    <p><span className="font-semibold">Traços:</span> {selectedTeam.creature.tracos.join(', ') || '—'}</p>
                    <p><span className="font-semibold">Gosta de:</span> {selectedTeam.creature.gosta.join(', ') || '—'}</p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 text-xs">
                    <h4 className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Plano da História
                    </h4>
                    <p><span className="font-semibold">Quem:</span> {selectedTeam.plano.quem || '—'}</p>
                    <p><span className="font-semibold">Onde:</span> {selectedTeam.plano.onde || '—'}</p>
                    <p><span className="font-semibold">Problema:</span> {selectedTeam.plano.problema || '—'}</p>
                    <p><span className="font-semibold">Solução:</span> {selectedTeam.plano.solucao || '—'}</p>
                  </div>
                </div>

                {/* 3. História completa & Ajuda do robô */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      História completa ({getWordCount(selectedTeam.texto)} palavras)
                    </h4>
                    <span className="text-slate-500">
                      Título: {selectedTeam.titulo || 'Sem título'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-50 dark:bg-slate-800/40 rounded-lg p-3">
                    {selectedTeam.texto.trim() || 'A equipa ainda não escreveu o texto da história.'}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">Ajuda do robô:</span>{' '}
                    {selectedTeam.ajuda.pedido || 'Sem sugestão registada'}{' '}
                    {selectedTeam.ajuda.usamos
                      ? `(Usaram: ${selectedTeam.ajuda.usamos === 'sim' ? 'Sim' : 'Não'})`
                      : ''}
                  </p>
                </div>

                {/* 4. Tarefas da equipa */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                  <h4 className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Tarefas da equipa ({selectedTeam.tasks.length})
                  </h4>
                  {selectedTeam.tasks.length === 0 ? (
                    <p className="text-slate-500">Sem tarefas registadas.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedTeam.tasks.map((task) => (
                        <div key={task.id} className="py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {task.title}
                            </p>
                            <p className="text-slate-500 truncate">
                              {PHASE_LABELS[task.phase]} · {task.assignee} · Prioridade {PRIORITY_LABELS[task.priority]}
                            </p>
                          </div>
                          <select
                            aria-label={`Estado da tarefa ${task.title}`}
                            value={task.status}
                            onChange={(e) =>
                              void onUpdateTaskStatusForTeam(
                                selectedTeam.id,
                                task.id,
                                e.target.value as TaskStatus
                              )
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium shrink-0"
                          >
                            {(['todo', 'doing', 'done'] as TaskStatus[]).map((st) => (
                              <option key={st} value={st}>
                                {STATUS_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5. Revisão por pares, Semáforo e Reflexão */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 text-xs">
                  <h4 className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Revisão por Pares, Semáforo e Reflexão
                  </h4>
                  <p>
                    <span className="font-semibold">Critérios cumpridos:</span>{' '}
                    {selectedTeam.rever.filter(Boolean).length}/4 ·{' '}
                    <span className="font-semibold">Revisto por:</span>{' '}
                    {selectedTeam.revisao.reviewerGroup ? `Equipa ${selectedTeam.revisao.reviewerGroup}` : '—'}
                  </p>
                  <p><span className="font-semibold">O que gostaram:</span> {selectedTeam.revisao.gostamos || '—'}</p>
                  <p><span className="font-semibold">A melhorar:</span> {selectedTeam.revisao.melhorar || '—'}</p>
                  <p>
                    <span className="font-semibold">Semáforo:</span> {lightSummary(selectedTeam).label} (IA: {selectedTeam.luz.enganar || '—'} · Revisão: {selectedTeam.luz.rever || '—'})
                  </p>
                  <p><span className="font-semibold">O que aprenderam sobre a IA:</span> {selectedTeam.aprendemos || '—'}</p>
                  {selectedTeam.ajudaRevisao?.status === 'answered' && (
                    <p className="pt-1 text-blue-700 dark:text-blue-300">
                      <span className="font-semibold">Revisão IA do robô:</span>{' '}
                      {selectedTeam.ajudaRevisao.suggestions?.length ?? 0} sugestão(ões) ·{' '}
                      {selectedTeam.ajudaRevisao.suggestions?.filter((s) => s.decision === 'aproveitar').length ?? 0} aproveitada(s) ·{' '}
                      {selectedTeam.ajudaRevisao.suggestions?.filter((s) => s.decision === 'ignorar').length ?? 0} mantida(s) como estava
                    </p>
                  )}
                </div>

                {/* Direct teacher note even in all_data view */}
                <form onSubmit={handleSendNote} className="space-y-2 pt-1">
                  <label
                    htmlFor="teacher-script-input-all"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Enviar orientação personalizada para esta equipa
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                      id="teacher-script-input-all"
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Escreva uma dica curta e encorajadora para esta equipa…"
                      className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-end sm:self-stretch"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Enviar dica
                    </button>
                  </div>
                  {actionFeedback && (
                    <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">
                      {actionFeedback}
                    </p>
                  )}
                </form>
              </div>
            ) : (
              <>
                {isSelectedStale && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    Esta equipa alterou tarefas ou texto após a última análise. Clique em «Reanalisar equipa» para atualizar.
                  </p>
                )}

                {!selectedInsight ? (
                  <div className="py-8 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {analyzingAll
                        ? 'A gerar diagnóstico personalizado com IA…'
                        : 'Ainda não existe diagnóstico IA para esta equipa.'}
                    </p>
                    {!analyzingAll && (
                      <button
                        type="button"
                        onClick={() => runSingleTeamAnalysis(selectedTeam.id)}
                        className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                      >
                        Analisar esta equipa agora
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Rubric 1-5 */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {(
                        [
                          ['criatividade', 'Criatividade'],
                          ['estrutura', 'Estrutura'],
                          ['colaboracao', 'Colaboração'],
                          ['revisao', 'Revisão'],
                        ] as const
                      ).map(([key, label]) => {
                        const score = selectedInsight.rubricScores[key];
                        return (
                          <div key={key} className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-600 dark:text-slate-300">{label}</span>
                              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                                {score}/5
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                              <div
                                className="h-full bg-blue-600 dark:bg-blue-400"
                                style={{ width: `${(score / 5) * 100}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-1.5">
                      <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Diagnóstico personalizado
                      </h4>
                      <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                        {selectedInsight.summary}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          Pontos fortes observados
                        </h4>
                        <ul className="list-disc pl-4 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 leading-relaxed">
                          {selectedInsight.strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                          Melhorias personalizadas sugeridas
                        </h4>
                        <ul className="list-disc pl-4 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 leading-relaxed">
                          {selectedInsight.personalizedImprovements.map((imp, idx) => (
                            <li key={idx}>{imp}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Suggested Task Push */}
                    <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Tarefa personalizada sugerida · {PHASE_LABELS[selectedInsight.suggestedTask.phase]} · Prioridade{' '}
                          {PRIORITY_LABELS[selectedInsight.suggestedTask.priority]}
                        </p>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {selectedInsight.suggestedTask.title}
                        </p>
                        {selectedInsight.suggestedTask.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {selectedInsight.suggestedTask.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleAddSuggestedTask}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        Adicionar ao quadro
                      </button>
                    </div>

                    {/* Direct Coaching Message to Team Tablet */}
                    <form onSubmit={handleSendNote} className="space-y-2 pt-1">
                      <label
                        htmlFor="teacher-script-input"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Enviar orientação personalizada para o tablet da equipa
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <textarea
                          id="teacher-script-input"
                          rows={2}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Escreva uma dica curta e encorajadora para esta equipa…"
                          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-end sm:self-stretch"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Enviar dica
                        </button>
                      </div>
                      {actionFeedback && (
                        <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">
                          {actionFeedback}
                        </p>
                      )}
                    </form>
                  </>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
