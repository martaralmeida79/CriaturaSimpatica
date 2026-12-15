import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sun, Moon } from 'lucide-react';
import type {
  ClassroomAIReport,
  TaskStatus,
  TeamGroup,
  TeamTask,
  WorkshopState,
} from './types.ts';
import { createBlankTeam, createInitialSeedState } from './data/seedState.ts';
import { getCompletedStepsCount, getTaskStats } from './utils/teamHelpers.ts';
import { WorkshopView } from './components/WorkshopView.tsx';
import { TaskBoardView } from './components/TaskBoardView.tsx';
import { ClassBookView } from './components/ClassBookView.tsx';
import { TeacherDashboardView } from './components/TeacherDashboardView.tsx';

type AppTab = 'oficina' | 'tarefas' | 'livro' | 'professor';

const LOCAL_STORAGE_KEY = 'criatura_simpatica_workshop_v1';

function loadLocalWorkshopState(): WorkshopState | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkshopState;
    if (parsed && Array.isArray(parsed.teams) && parsed.teams.length > 0) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export default function App() {
  const [tab, setTab] = useState<AppTab>('oficina');
  const [activeTeamId, setActiveTeamId] = useState<number>(1);
  const [workshopState, setWorkshopState] = useState<WorkshopState>(
    () => loadLocalWorkshopState() ?? createInitialSeedState()
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [backendAvailable, setBackendAvailable] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  const saveTimersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const dirtyTeamsRef = useRef<Record<number, number>>({});
  const backendAvailableRef = useRef<boolean>(false);

  // Theme sync with <html> class
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Persist to localStorage in static/offline mode (e.g., GitHub Pages)
  useEffect(() => {
    if (loading || backendAvailable) return;
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(workshopState));
    } catch {
      // ignore quota/private-mode errors
    }
  }, [workshopState, loading, backendAvailable]);

  // Initial state load + WebSocket real-time synchronization (when backend is available)
  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = () => {
      if (!active || !backendAvailableRef.current) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      ws = new WebSocket(url);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as { type: string; payload: WorkshopState };
          if (msg.type === 'state:sync' && msg.payload) {
            setWorkshopState((prev) => {
              const now = Date.now();
              const mergedTeams = msg.payload.teams.map((incoming) => {
                const localDirtyAt = dirtyTeamsRef.current[incoming.id] || 0;
                if (now - localDirtyAt < 1200) {
                  const local = prev.teams.find((t) => t.id === incoming.id);
                  if (local) {
                    return {
                      ...local,
                      tasks: incoming.tasks,
                      teacherNote: incoming.teacherNote,
                    };
                  }
                }
                return incoming;
              });
              return {
                teams: mergedTeams,
                lastReport: msg.payload.lastReport,
              };
            });
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (active && backendAvailableRef.current) {
          reconnectTimer = setTimeout(connectWs, 2500);
        }
      };
    };

    const loadInitial = async () => {
      try {
        const res = await fetch('/api/state');
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as WorkshopState;
          if (active && data && Array.isArray(data.teams)) {
            backendAvailableRef.current = true;
            setBackendAvailable(true);
            setWorkshopState(data);
            connectWs();
            return;
          }
        }
      } catch {
        // Static hosting fallback (GitHub Pages / offline)
      } finally {
        if (active) setLoading(false);
      }
      backendAvailableRef.current = false;
      if (active) setBackendAvailable(false);
    };

    void loadInitial();

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  const persistTeamPatch = useCallback((teamId: number, updatedTeam: TeamGroup) => {
    if (!backendAvailableRef.current) return;
    dirtyTeamsRef.current[teamId] = Date.now();
    if (saveTimersRef.current[teamId]) {
      clearTimeout(saveTimersRef.current[teamId]);
    }
    saveTimersRef.current[teamId] = setTimeout(async () => {
      try {
        await fetch(`/api/teams/${teamId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedTeam),
        });
      } catch {
        // retry naturally on next edit
      }
    }, 300);
  }, []);

  const handleUpdateTeam = useCallback(
    (teamId: number, patch: Partial<TeamGroup>) => {
      setWorkshopState((prev) => {
        const nextTeams = prev.teams.map((t) => {
          if (t.id !== teamId) return t;
          const updated: TeamGroup = {
            ...t,
            ...patch,
            lastActivityAt: new Date().toISOString(),
          };
          persistTeamPatch(teamId, updated);
          return updated;
        });
        return { ...prev, teams: nextTeams };
      });
    },
    [persistTeamPatch]
  );

  const handleCreateTask = async (teamId: number, task: Omit<TeamTask, 'id' | 'updatedAt'>) => {
    if (!backendAvailableRef.current) {
      const created: TeamTask = {
        ...task,
        id: `t-${teamId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        updatedAt: new Date().toISOString(),
      };
      setWorkshopState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === teamId
            ? { ...t, tasks: [...t.tasks, created], lastActivityAt: created.updatedAt }
            : t
        ),
      }));
      return;
    }

    const res = await fetch(`/api/teams/${teamId}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(task),
    });
    if (res.ok) {
      const created = (await res.json()) as TeamTask;
      setWorkshopState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === teamId && !t.tasks.some((x) => x.id === created.id)
            ? { ...t, tasks: [...t.tasks, created], lastActivityAt: created.updatedAt }
            : t
        ),
      }));
    }
  };

  const handleUpdateTask = async (teamId: number, taskId: string, patch: Partial<TeamTask>) => {
    // Optimistic update
    setWorkshopState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) =>
        t.id === teamId
          ? {
              ...t,
              tasks: t.tasks.map((task) =>
                task.id === taskId ? { ...task, ...patch, updatedAt: new Date().toISOString() } : task
              ),
            }
          : t
      ),
    }));

    if (backendAvailableRef.current) {
      await fetch(`/api/teams/${teamId}/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    }
  };

  const handleDeleteTask = async (teamId: number, taskId: string) => {
    setWorkshopState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) =>
        t.id === teamId ? { ...t, tasks: t.tasks.filter((task) => task.id !== taskId) } : t
      ),
    }));
    if (backendAvailableRef.current) {
      await fetch(`/api/teams/${teamId}/tasks/${taskId}`, { method: 'DELETE' });
    }
  };

  const handleResetTeam = async (teamId: number) => {
    if (!backendAvailableRef.current) {
      const fresh = createBlankTeam(teamId);
      setWorkshopState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) => (t.id === teamId ? fresh : t)),
      }));
      return;
    }

    const res = await fetch(`/api/teams/${teamId}/reset`, { method: 'POST' });
    if (res.ok) {
      const fresh = (await res.json()) as TeamGroup;
      setWorkshopState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) => (t.id === teamId ? fresh : t)),
      }));
    }
  };

  const handleSendTeacherNote = async (teamId: number, note: string) => {
    handleUpdateTeam(teamId, { teacherNote: note });
  };

  const handleReportGenerated = (report: ClassroomAIReport) => {
    setWorkshopState((prev) => ({ ...prev, lastReport: report }));
  };

  const activeTeam =
    workshopState.teams.find((t) => t.id === activeTeamId) ?? workshopState.teams[0];
  const activeStats = getTaskStats(activeTeam);
  const activeStepsDone = getCompletedStepsCount(activeTeam);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setTab('oficina')}
            className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 text-left"
          >
            A Criatura Simpática
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav aria-label="Navegação principal" className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
            {(
              [
                { id: 'oficina', label: 'Oficina' },
                { id: 'tarefas', label: 'Tarefas' },
                { id: 'livro', label: 'Livro da Turma' },
                { id: 'professor', label: 'Professor' },
              ] as Array<{ id: AppTab; label: string }>
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-blue-600 dark:border-blue-400 text-blue-600 dark:text-blue-400 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{darkMode ? 'Modo Claro' : 'Modo Escuro'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Workspace Toolbar: Team Switcher (for student workshop & task board) */}
        {(tab === 'oficina' || tab === 'tarefas') && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-1">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Escolher equipa">
              {workshopState.teams.map((t) => {
                const selected = t.id === activeTeam.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActiveTeamId(t.id)}
                    className={`min-h-[42px] px-4 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-400'
                    }`}
                  >
                    Equipa {t.id}
                  </button>
                );
              })}
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
              {activeTeam.name} · {activeStepsDone}/5 passos · {activeStats.done}/{activeStats.total} tarefas concluídas
            </div>
          </div>
        )}

        {loading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
            A carregar oficina e tarefas da turma…
          </div>
        ) : (
          <>
            {tab === 'oficina' && (
              <WorkshopView
                team={activeTeam}
                allTeams={workshopState.teams}
                backendAvailable={backendAvailable}
                onUpdateTeam={(patch) => handleUpdateTeam(activeTeam.id, patch)}
                onUpdateTaskStatus={(taskId: string, status: TaskStatus) =>
                  handleUpdateTask(activeTeam.id, taskId, { status })
                }
                onResetTeam={() => handleResetTeam(activeTeam.id)}
                onOpenTaskBoard={() => setTab('tarefas')}
              />
            )}

            {tab === 'tarefas' && (
              <TaskBoardView
                team={activeTeam}
                onCreateTask={(task) => handleCreateTask(activeTeam.id, task)}
                onUpdateTask={(taskId, patch) => handleUpdateTask(activeTeam.id, taskId, patch)}
                onDeleteTask={(taskId) => handleDeleteTask(activeTeam.id, taskId)}
                onUpdateTeam={(patch) => handleUpdateTeam(activeTeam.id, patch)}
              />
            )}

            {tab === 'livro' && (
              <ClassBookView
                teams={workshopState.teams}
                onSelectTeamWorkshop={(teamId) => {
                  setActiveTeamId(teamId);
                  setTab('oficina');
                }}
              />
            )}

            {tab === 'professor' && (
              <TeacherDashboardView
                teams={workshopState.teams}
                lastReport={workshopState.lastReport}
                backendAvailable={backendAvailable}
                onReportGenerated={handleReportGenerated}
                onCreateTaskForTeam={handleCreateTask}
                onSendTeacherNote={handleSendTeacherNote}
                onOpenTeamWorkshop={(teamId) => {
                  setActiveTeamId(teamId);
                  setTab('oficina');
                }}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
