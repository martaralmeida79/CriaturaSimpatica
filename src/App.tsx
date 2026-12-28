import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sun, Moon } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  ClassStudent,
  ClassroomAIReport,
  ExcelStudentDraft,
  SchoolClass,
  TaskStatus,
  TeamGroup,
  TeamTask,
  WorkshopState,
} from './types.ts';
import { createBlankTeam, createInitialSeedState } from './data/seedState.ts';
import { getCompletedStepsCount, getTaskStats } from './utils/teamHelpers.ts';
import {
  auth,
  isAuthorizedTeacherUser,
  signInTeacherWithGoogle,
  signOutTeacher,
} from './firebase.ts';
import {
  createSchoolClass,
  createTaskInClass,
  deleteStudentAndSyncTeams,
  deleteTaskInClass,
  ensureTeacherProfile,
  fetchTeacherClasses,
  importStudentsFromExcelBatch,
  loadClassBundle,
  resetTeamInClass,
  saveClassTeam,
  saveReportInClass,
  saveSingleStudentAndSyncTeams,
  updateTaskInClass,
  updateTeacherActiveClass,
} from './services/firestoreClassroom.ts';
import { WorkshopView } from './components/WorkshopView.tsx';
import { TaskBoardView } from './components/TaskBoardView.tsx';
import { ClassBookView } from './components/ClassBookView.tsx';
import { TeacherDashboardView } from './components/TeacherDashboardView.tsx';
import { TeacherLoginCard } from './components/TeacherLoginCard.tsx';

type AppTab = 'oficina' | 'tarefas' | 'livro' | 'professor';

const LOCAL_STORAGE_KEY = 'criatura_simpatica_workshop_v2';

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

  // Firebase Teacher Auth & Firestore state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [activeClassId, setActiveClassId] = useState<string>('');
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [syncingFirebase, setSyncingFirebase] = useState<boolean>(false);

  // In-memory teacher session state (never stored in localStorage or sessionStorage)
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [teacherUsername, setTeacherUsername] = useState<string | null>(null);
  const [teacherAuthStatus, setTeacherAuthStatus] = useState<{
    needsSetup: boolean;
    source: 'env' | 'stored' | 'none';
  }>({ needsSetup: false, source: 'none' });
  const [teacherAuthChecked, setTeacherAuthChecked] = useState<boolean>(false);

  const isAuthorizedTeacher = isAuthorizedTeacherUser(firebaseUser);
  const isTeacher = backendAvailable ? Boolean(teacherToken) : isAuthorizedTeacher;

  const saveTimersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const dirtyTeamsRef = useRef<Record<number, number>>({});
  const backendAvailableRef = useRef<boolean>(false);
  const activeClassIdRef = useRef<string>('');
  const authorizedTeacherUidRef = useRef<string>('');
  const teacherTokenRef = useRef<string | null>(null);
  const isTeacherRef = useRef<boolean>(false);

  useEffect(() => {
    activeClassIdRef.current = activeClassId;
  }, [activeClassId]);

  useEffect(() => {
    authorizedTeacherUidRef.current =
      isAuthorizedTeacher && firebaseUser ? firebaseUser.uid : '';
  }, [isAuthorizedTeacher, firebaseUser]);

  useEffect(() => {
    teacherTokenRef.current = teacherToken;
  }, [teacherToken]);

  useEffect(() => {
    isTeacherRef.current = isTeacher;
  }, [isTeacher]);

  // Theme sync with <html> class
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Firebase Auth listener + initial Firestore class/team load (gated on authReady + verified teacher)
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user || !isAuthorizedTeacherUser(user)) {
        setClasses([]);
        setActiveClassId('');
        setStudents([]);
        return;
      }

      setSyncingFirebase(true);
      try {
        const [profile, teacherClasses] = await Promise.all([
          ensureTeacherProfile(user),
          fetchTeacherClasses(user.uid),
        ]);
        if (!active) return;
        setClasses(teacherClasses);

        const targetClassId =
          teacherClasses.find((c) => c.id === profile.activeClassId)?.id ||
          teacherClasses[0]?.id ||
          '';
        setActiveClassId(targetClassId);

        if (targetClassId) {
          const bundle = await loadClassBundle(targetClassId, user.uid);
          if (!active) return;
          setStudents(bundle.students);
          setWorkshopState({
            teams: bundle.teams,
            lastReport: bundle.lastReport,
          });
        }
      } finally {
        if (active) setSyncingFirebase(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Persist to localStorage in static/offline mode (when neither Express backend nor Firestore class is active)
  useEffect(() => {
    if (loading || backendAvailable || (isAuthorizedTeacher && activeClassId)) return;
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(workshopState));
    } catch {
      // ignore quota/private-mode errors
    }
  }, [workshopState, loading, backendAvailable, isAuthorizedTeacher, activeClassId]);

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
        if (authorizedTeacherUidRef.current && activeClassIdRef.current) return;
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
                    const acceptIncomingReview =
                      local.ajudaRevisao?.status === 'pending' &&
                      (incoming.ajudaRevisao?.status === 'answered' ||
                        incoming.ajudaRevisao?.status === 'rejected');
                    return {
                      ...local,
                      tasks: incoming.tasks,
                      teacherNote: incoming.teacherNote,
                      ajudaRevisao: acceptIncomingReview
                        ? incoming.ajudaRevisao
                        : local.ajudaRevisao,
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
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const res = await fetch('/api/state', { cache: 'no-store' });
          const contentType = res.headers.get('content-type') || '';
          if (res.ok && contentType.includes('application/json')) {
            const data = (await res.json()) as WorkshopState;
            if (active && data && Array.isArray(data.teams)) {
              backendAvailableRef.current = true;
              setBackendAvailable(true);
              if (!authorizedTeacherUidRef.current || !activeClassIdRef.current) {
                setWorkshopState(data);
              }
              try {
                const authRes = await fetch('/api/auth/teacher/status');
                if (authRes.ok) {
                  const status = (await authRes.json()) as {
                    needsSetup: boolean;
                    source: 'env' | 'stored' | 'none';
                  };
                  if (active) setTeacherAuthStatus(status);
                }
              } catch {
                // ignore status error
              } finally {
                if (active) setTeacherAuthChecked(true);
              }
              connectWs();
              if (active) setLoading(false);
              return;
            }
          }
          // Non-JSON response (e.g. static HTML 404 on GitHub Pages) — no need to retry
          if (res.status === 404 || (res.ok && !contentType.includes('application/json'))) {
            break;
          }
        } catch {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 600));
            continue;
          }
        }
        break;
      }
      backendAvailableRef.current = false;
      if (active) {
        setBackendAvailable(false);
        setTeacherAuthChecked(true);
        setLoading(false);
      }
    };

    void loadInitial();

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  const persistTeamPatch = useCallback((teamId: number, updatedTeam: TeamGroup) => {
    dirtyTeamsRef.current[teamId] = Date.now();
    if (saveTimersRef.current[teamId]) {
      clearTimeout(saveTimersRef.current[teamId]);
    }

    const fbClassId = activeClassIdRef.current;
    const fbUid = authorizedTeacherUidRef.current;
    const debounceMs = fbUid && fbClassId ? 1000 : 300;

    saveTimersRef.current[teamId] = setTimeout(async () => {
      if (fbUid && fbClassId) {
        await saveClassTeam(fbClassId, updatedTeam);
        return;
      }
      if (!backendAvailableRef.current) return;
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (teacherTokenRef.current) {
          headers.Authorization = `Bearer ${teacherTokenRef.current}`;
        }
        await fetch(`/api/teams/${teamId}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(updatedTeam),
        });
      } catch {
        // retry naturally on next edit
      }
    }, debounceMs);
  }, []);

  const handleUpdateTeam = useCallback(
    (teamId: number, patch: Partial<TeamGroup>) => {
      const safePatch: Partial<TeamGroup> = { ...patch };
      if (!isTeacherRef.current && typeof safePatch.teacherNote === 'string' && safePatch.teacherNote !== '') {
        delete safePatch.teacherNote;
      }
      setWorkshopState((prev) => {
        const nextTeams = prev.teams.map((t) => {
          if (t.id !== teamId) return t;
          const updated: TeamGroup = {
            ...t,
            ...safePatch,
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
    if (!isTeacherRef.current) return;
    if (authorizedTeacherUidRef.current && activeClassIdRef.current) {
      const created = await createTaskInClass(
        activeClassIdRef.current,
        authorizedTeacherUidRef.current,
        teamId,
        task
      );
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

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (teacherTokenRef.current) {
      headers.Authorization = `Bearer ${teacherTokenRef.current}`;
    }
    const res = await fetch(`/api/teams/${teamId}/tasks`, {
      method: 'POST',
      headers,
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
    const safePatch: Partial<TeamTask> = isTeacherRef.current
      ? patch
      : patch.status
        ? { status: patch.status }
        : {};
    if (Object.keys(safePatch).length === 0) return;

    let updatedTaskForFirestore: TeamTask | null = null;
    setWorkshopState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) =>
        t.id === teamId
          ? {
              ...t,
              tasks: t.tasks.map((task) => {
                if (task.id !== taskId) return task;
                const merged = { ...task, ...safePatch, updatedAt: new Date().toISOString() };
                updatedTaskForFirestore = merged;
                return merged;
              }),
            }
          : t
      ),
    }));

    if (authorizedTeacherUidRef.current && activeClassIdRef.current && updatedTaskForFirestore) {
      await updateTaskInClass(
        activeClassIdRef.current,
        teamId,
        taskId,
        updatedTaskForFirestore
      );
      return;
    }

    if (backendAvailableRef.current) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (teacherTokenRef.current) {
        headers.Authorization = `Bearer ${teacherTokenRef.current}`;
      }
      await fetch(`/api/teams/${teamId}/tasks/${taskId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(safePatch),
      });
    }
  };

  const handleDeleteTask = async (teamId: number, taskId: string) => {
    if (!isTeacherRef.current) return;

    setWorkshopState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) =>
        t.id === teamId ? { ...t, tasks: t.tasks.filter((task) => task.id !== taskId) } : t
      ),
    }));

    if (authorizedTeacherUidRef.current && activeClassIdRef.current) {
      await deleteTaskInClass(activeClassIdRef.current, teamId, taskId);
      return;
    }

    if (backendAvailableRef.current) {
      const headers: Record<string, string> = {};
      if (teacherTokenRef.current) {
        headers.Authorization = `Bearer ${teacherTokenRef.current}`;
      }
      await fetch(`/api/teams/${teamId}/tasks/${taskId}`, {
        method: 'DELETE',
        headers,
      });
    }
  };

  const handleResetTeam = async (teamId: number) => {
    if (!isTeacherRef.current) return;

    if (authorizedTeacherUidRef.current && activeClassIdRef.current) {
      const currentTeam = workshopState.teams.find((t) => t.id === teamId);
      const assignedStudents = students.filter((s) => s.teamNumber === teamId);
      const fresh = await resetTeamInClass(
        activeClassIdRef.current,
        authorizedTeacherUidRef.current,
        teamId,
        currentTeam?.tasks ?? [],
        assignedStudents
      );
      setWorkshopState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) => (t.id === teamId ? fresh : t)),
      }));
      return;
    }

    if (!backendAvailableRef.current) {
      const fresh = createBlankTeam(teamId);
      setWorkshopState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) => (t.id === teamId ? fresh : t)),
      }));
      return;
    }

    const headers: Record<string, string> = {};
    if (teacherTokenRef.current) {
      headers.Authorization = `Bearer ${teacherTokenRef.current}`;
    }
    const res = await fetch(`/api/teams/${teamId}/reset`, {
      method: 'POST',
      headers,
    });
    if (res.ok) {
      const fresh = (await res.json()) as TeamGroup;
      setWorkshopState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) => (t.id === teamId ? fresh : t)),
      }));
    }
  };

  const handleSendTeacherNote = async (teamId: number, note: string) => {
    if (!isTeacherRef.current) return;
    handleUpdateTeam(teamId, { teacherNote: note });
  };

  const handleTeacherLoginSuccess = (token: string, username: string) => {
    setTeacherToken(token);
    setTeacherUsername(username);
    setTeacherAuthStatus((prev) => ({ ...prev, needsSetup: false }));
  };

  const handleTeacherLogout = async () => {
    const token = teacherTokenRef.current;
    if (backendAvailableRef.current && token) {
      try {
        await fetch('/api/auth/teacher/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // ignore network error on logout
      }
    }
    setTeacherToken(null);
    setTeacherUsername(null);
    if (!backendAvailableRef.current && isAuthorizedTeacher) {
      await signOutTeacher();
    }
  };

  const handleReportGenerated = (report: ClassroomAIReport) => {
    setWorkshopState((prev) => ({ ...prev, lastReport: report }));
    if (authorizedTeacherUidRef.current && activeClassIdRef.current) {
      void saveReportInClass(
        activeClassIdRef.current,
        authorizedTeacherUidRef.current,
        report
      );
    }
  };

  // Firebase Teacher Auth & Class Management Handlers
  const handleSignInTeacher = async () => {
    await signInTeacherWithGoogle();
  };

  const handleSignOutTeacher = async () => {
    await signOutTeacher();
  };

  const handleSelectClass = async (classId: string) => {
    if (!firebaseUser || !isAuthorizedTeacher) return;
    setSyncingFirebase(true);
    try {
      setActiveClassId(classId);
      await updateTeacherActiveClass(firebaseUser.uid, classId);
      const bundle = await loadClassBundle(classId, firebaseUser.uid);
      setStudents(bundle.students);
      setWorkshopState({
        teams: bundle.teams,
        lastReport: bundle.lastReport,
      });
    } finally {
      setSyncingFirebase(false);
    }
  };

  const handleCreateClass = async (params: {
    name: string;
    schoolYear: string;
    schoolName: string;
    notes: string;
    copyCurrentTeams: boolean;
  }) => {
    if (!firebaseUser || !isAuthorizedTeacher) return;
    setSyncingFirebase(true);
    try {
      const created = await createSchoolClass({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        name: params.name,
        schoolYear: params.schoolYear,
        schoolName: params.schoolName,
        notes: params.notes,
        initialTeams: params.copyCurrentTeams ? workshopState.teams : undefined,
      });
      setClasses((prev) => [...prev, created]);
      setActiveClassId(created.id);
      const bundle = await loadClassBundle(created.id, firebaseUser.uid);
      setStudents(bundle.students);
      setWorkshopState({
        teams: bundle.teams,
        lastReport: bundle.lastReport,
      });
    } finally {
      setSyncingFirebase(false);
    }
  };

  const handleImportExcelStudents = async (
    drafts: ExcelStudentDraft[],
    replaceExisting: boolean
  ) => {
    if (!firebaseUser || !isAuthorizedTeacher || !activeClassId) return;
    setSyncingFirebase(true);
    try {
      const result = await importStudentsFromExcelBatch({
        classId: activeClassId,
        uid: firebaseUser.uid,
        drafts,
        existingStudents: students,
        replaceExisting,
        teams: workshopState.teams,
      });
      setStudents(result.students);
      setWorkshopState((prev) => ({ ...prev, teams: result.updatedTeams }));
      setClasses((prev) =>
        prev.map((c) =>
          c.id === activeClassId ? { ...c, studentCount: result.students.length } : c
        )
      );
    } finally {
      setSyncingFirebase(false);
    }
  };

  const handleSaveStudent = async (
    student: Omit<ClassStudent, 'id' | 'classId' | 'ownerUid'> & { id?: string }
  ) => {
    if (!firebaseUser || !isAuthorizedTeacher || !activeClassId) return;
    setSyncingFirebase(true);
    try {
      const result = await saveSingleStudentAndSyncTeams({
        classId: activeClassId,
        uid: firebaseUser.uid,
        student,
        existingStudents: students,
        teams: workshopState.teams,
      });
      setStudents(result.students);
      setWorkshopState((prev) => ({ ...prev, teams: result.updatedTeams }));
      setClasses((prev) =>
        prev.map((c) =>
          c.id === activeClassId ? { ...c, studentCount: result.students.length } : c
        )
      );
    } finally {
      setSyncingFirebase(false);
    }
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (!firebaseUser || !isAuthorizedTeacher || !activeClassId) return;
    setSyncingFirebase(true);
    try {
      const result = await deleteStudentAndSyncTeams({
        classId: activeClassId,
        studentId,
        existingStudents: students,
        teams: workshopState.teams,
      });
      setStudents(result.students);
      setWorkshopState((prev) => ({ ...prev, teams: result.updatedTeams }));
      setClasses((prev) =>
        prev.map((c) =>
          c.id === activeClassId ? { ...c, studentCount: result.students.length } : c
        )
      );
    } finally {
      setSyncingFirebase(false);
    }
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
                isTeacher={isTeacher}
                onBackendDetected={() => {
                  backendAvailableRef.current = true;
                  setBackendAvailable(true);
                }}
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
                isTeacher={isTeacher}
                onOpenTeacherLogin={() => setTab('professor')}
                onCreateTask={(task) => handleCreateTask(activeTeam.id, task)}
                onUpdateTask={(taskId, patch) => handleUpdateTask(activeTeam.id, taskId, patch)}
                onDeleteTask={(taskId) => handleDeleteTask(activeTeam.id, taskId)}
                onUpdateTeam={(patch) => handleUpdateTeam(activeTeam.id, patch)}
              />
            )}

            {tab === 'livro' && (
              <ClassBookView
                teams={workshopState.teams}
                isTeacher={isTeacher}
                onUpdateTeam={handleUpdateTeam}
                onOpenTeacherLogin={() => setTab('professor')}
                onSelectTeamWorkshop={(teamId) => {
                  setActiveTeamId(teamId);
                  setTab('oficina');
                }}
              />
            )}

            {tab === 'professor' && (
              isTeacher ? (
                <TeacherDashboardView
                  teams={workshopState.teams}
                  lastReport={workshopState.lastReport}
                  backendAvailable={backendAvailable}
                  teacherToken={teacherToken}
                  teacherUsername={teacherUsername || firebaseUser?.email || null}
                  onTeacherLogout={handleTeacherLogout}
                  authReady={authReady}
                  firebaseUser={firebaseUser}
                  isAuthorizedTeacher={isAuthorizedTeacher}
                  classes={classes}
                  activeClassId={activeClassId}
                  students={students}
                  syncingFirebase={syncingFirebase}
                  onSignInTeacher={handleSignInTeacher}
                  onSignOutTeacher={handleSignOutTeacher}
                  onSelectClass={handleSelectClass}
                  onCreateClass={handleCreateClass}
                  onImportExcelStudents={handleImportExcelStudents}
                  onSaveStudent={handleSaveStudent}
                  onDeleteStudent={handleDeleteStudent}
                  onReportGenerated={handleReportGenerated}
                  onCreateTaskForTeam={handleCreateTask}
                  onUpdateTaskStatusForTeam={(teamId, taskId, status) =>
                    handleUpdateTask(teamId, taskId, { status })
                  }
                  onSendTeacherNote={handleSendTeacherNote}
                  onUpdateTeam={handleUpdateTeam}
                  onOpenTeamWorkshop={(teamId) => {
                    setActiveTeamId(teamId);
                    setTab('oficina');
                  }}
                />
              ) : teacherAuthChecked ? (
                <TeacherLoginCard
                  backendAvailable={backendAvailable}
                  needsSetup={teacherAuthStatus.needsSetup}
                  authSource={teacherAuthStatus.source}
                  onLoginSuccess={handleTeacherLoginSuccess}
                  onGoogleSignIn={handleSignInTeacher}
                  googleAuthReady={authReady}
                  googleEmail={firebaseUser?.email}
                  googleIsAuthorized={isAuthorizedTeacher}
                />
              ) : (
                <div className="max-w-md mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500">
                  A verificar acesso do professor…
                </div>
              )
            )}
          </>
        )}
      </main>
    </div>
  );
}
