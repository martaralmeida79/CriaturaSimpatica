import React, { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Database,
  FileSpreadsheet,
  FolderPlus,
  LogIn,
  LogOut,
  Plus,
  Shuffle,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { TEACHER_EMAIL } from '../firebase.ts';
import type {
  ClassStudent,
  ExcelStudentDraft,
  SchoolClass,
  StudentTeamNumber,
  TeamGroup,
} from '../types.ts';
import {
  distributeDraftsAcrossFiveTeams,
  downloadStudentsExcelTemplate,
  parseStudentsFromExcelFile,
} from '../utils/excelStudents.ts';

interface TeacherClassManagerProps {
  authReady: boolean;
  user: User | null;
  isAuthorizedTeacher: boolean;
  classes: SchoolClass[];
  activeClassId: string;
  students: ClassStudent[];
  teams: TeamGroup[];
  syncingFirebase: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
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
}

const TEAM_OPTIONS: Array<{ value: StudentTeamNumber; label: string }> = [
  { value: 0, label: 'Sem equipa' },
  { value: 1, label: 'Equipa 1' },
  { value: 2, label: 'Equipa 2' },
  { value: 3, label: 'Equipa 3' },
  { value: 4, label: 'Equipa 4' },
  { value: 5, label: 'Equipa 5' },
];

export const TeacherClassManager: React.FC<TeacherClassManagerProps> = ({
  authReady,
  user,
  isAuthorizedTeacher,
  classes,
  activeClassId,
  students,
  teams,
  syncingFirebase,
  onSignIn,
  onSignOut,
  onSelectClass,
  onCreateClass,
  onImportExcelStudents,
  onSaveStudent,
  onDeleteStudent,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [showNewClassForm, setShowNewClassForm] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newSchoolYear, setNewSchoolYear] = useState('2026/2027');
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newClassNotes, setNewClassNotes] = useState('');
  const [copyCurrentTeams, setCopyCurrentTeams] = useState(true);

  const [excelDrafts, setExcelDrafts] = useState<ExcelStudentDraft[]>([]);
  const [replaceExistingOnImport, setReplaceExistingOnImport] = useState(false);
  const [excelError, setExcelError] = useState('');
  const [excelFeedback, setExcelFeedback] = useState('');

  const [manualName, setManualName] = useState('');
  const [manualNumber, setManualNumber] = useState('');
  const [manualTeam, setManualTeam] = useState<StudentTeamNumber>(1);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [manualRole, setManualRole] = useState('Escritor');

  const [teamFilter, setTeamFilter] = useState<'all' | StudentTeamNumber>('all');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const activeClass = classes.find((c) => c.id === activeClassId) ?? null;

  const handleCreateClassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setBusy(true);
    setStatusMsg('');
    try {
      await onCreateClass({
        name: newClassName.trim(),
        schoolYear: newSchoolYear.trim(),
        schoolName: newSchoolName.trim(),
        notes: newClassNotes.trim(),
        copyCurrentTeams,
      });
      setNewClassName('');
      setNewSchoolName('');
      setNewClassNotes('');
      setShowNewClassForm(false);
      setStatusMsg('Turma registada na Firebase com 5 equipas prontas.');
    } finally {
      setBusy(false);
    }
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelError('');
    setExcelFeedback('');
    try {
      const drafts = await parseStudentsFromExcelFile(file);
      setExcelDrafts(drafts);
      setExcelFeedback(
        `${drafts.length} aluno(s) lido(s) de «${file.name}». Reveja as equipas e clique em Guardar na Firebase.`
      );
    } catch (err) {
      setExcelError(
        err instanceof Error ? err.message : 'Não foi possível ler o ficheiro Excel.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmExcelImport = async () => {
    if (excelDrafts.length === 0 || !activeClass) return;
    setBusy(true);
    setExcelError('');
    try {
      await onImportExcelStudents(excelDrafts, replaceExistingOnImport);
      setExcelFeedback(
        `${excelDrafts.length} aluno(s) guardados na turma «${activeClass.name}» e sincronizados com as 5 equipas.`
      );
      setExcelDrafts([]);
    } catch (err) {
      setExcelError(
        err instanceof Error ? err.message : 'Erro ao guardar alunos na Firebase.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleManualAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || !activeClass) return;
    setBusy(true);
    setStatusMsg('');
    try {
      await onSaveStudent({
        name: manualName.trim(),
        studentNumber: manualNumber.trim(),
        teamNumber: manualTeam,
        role: manualRole.trim(),
        notes: '',
        importSource: 'manual',
      });
      setManualName('');
      setManualNumber('');
      setStatusMsg('Aluno registado e sincronizado com a equipa.');
    } finally {
      setBusy(false);
    }
  };

  const filteredStudents =
    teamFilter === 'all'
      ? students
      : students.filter((s) => s.teamNumber === teamFilter);

  if (!authReady) {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 text-sm text-slate-500">
        A verificar sessão Firebase do professor…
      </section>
    );
  }

  if (!user) {
    const handleGoogleLogin = async () => {
      if (authBusy) return;
      setAuthBusy(true);
      setAuthError('');
      try {
        await onSignIn();
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Não foi possível iniciar sessão com Google.'
        );
      } finally {
        setAuthBusy(false);
      }
    };

    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-base">
              <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Base de Dados Firebase · Turmas, Alunos em Excel e 5 Equipas
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              O professor é o único utilizador registado ({TEACHER_EMAIL}). Entre com a sua conta Google para registar turmas, carregar listas de alunos em Excel e aceder a todos os dados das 5 equipas.
            </p>
          </div>
          <button
            type="button"
            disabled={authBusy}
            onClick={() => void handleGoogleLogin()}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            {authBusy ? 'A abrir Google…' : 'Entrar como Professor (Google)'}
          </button>
        </div>
        {authError && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {authError}
          </p>
        )}
      </section>
    );
  }

  if (!isAuthorizedTeacher) {
    return (
      <section className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-red-700 dark:text-red-400">
            Conta sem permissão de professor ({user.email})
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Apenas o utilizador registado ({TEACHER_EMAIL}) tem acesso à base de dados Firebase das turmas e equipas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          Mudar de conta
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Gestão de Turmas e Alunos na Firebase"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6"
    >
      {/* Top Bar: Teacher Session & Class Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              Base de Dados Firebase · Turmas e Alunos
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sessão única do professor: <span className="font-medium text-slate-700 dark:text-slate-200">{user.email}</span>
            {syncingFirebase ? ' · A sincronizar com Firestore…' : ' · Ligado em tempo real ao Firestore'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {classes.length > 0 && (
            <select
              aria-label="Selecionar turma ativa"
              value={activeClassId}
              onChange={(e) => void onSelectClass(e.target.value)}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.schoolYear ? ` (${c.schoolYear})` : ''} · 5 equipas
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowNewClassForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-4 h-4" />
            Nova turma
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair
          </button>
        </div>
      </div>

      {/* Create Class Form */}
      {(showNewClassForm || classes.length === 0) && (
        <form
          onSubmit={handleCreateClassSubmit}
          className="rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3"
        >
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {classes.length === 0
              ? 'Registar a primeira turma na Firebase (cria automaticamente as 5 equipas)'
              : 'Registar nova turma com 5 equipas'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              maxLength={80}
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              placeholder="Nome da turma (ex.: 4.º A)"
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              maxLength={30}
              value={newSchoolYear}
              onChange={(e) => setNewSchoolYear(e.target.value)}
              placeholder="Ano letivo (ex.: 2026/2027)"
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              maxLength={120}
              value={newSchoolName}
              onChange={(e) => setNewSchoolName(e.target.value)}
              placeholder="Escola (opcional)"
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              maxLength={500}
              value={newClassNotes}
              onChange={(e) => setNewClassNotes(e.target.value)}
              placeholder="Notas da turma (opcional)"
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={copyCurrentTeams}
                onChange={(e) => setCopyCurrentTeams(e.target.checked)}
                className="rounded border-slate-300"
              />
              Incluir dados atuais das 5 equipas como ponto de partida
            </label>
            <div className="flex items-center gap-2">
              {classes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowNewClassForm(false)}
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {busy ? 'A criar…' : 'Registar turma com 5 equipas'}
              </button>
            </div>
          </div>
        </form>
      )}

      {statusMsg && (
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
          {statusMsg}
        </p>
      )}

      {/* Active Class: Excel Import + Manual Student Registration */}
      {activeClass && (
        <div className="space-y-5">
          {/* Excel Import Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Carregar ficheiro Excel de alunos ({activeClass.name})
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Colunas reconhecidas automaticamente: <strong>Nome</strong>, <strong>Número</strong>, <strong>Equipa (1–5)</strong>, <strong>Função</strong> e <strong>Observações</strong> (.xlsx, .xls ou .csv).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={downloadStudentsExcelTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Descarregar modelo .xlsx
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Selecionar ficheiro Excel
                </button>
              </div>
            </div>

            {excelError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{excelError}</p>
            )}
            {excelFeedback && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {excelFeedback}
              </p>
            )}

            {/* Excel Preview before saving */}
            {excelDrafts.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setExcelDrafts((prev) => distributeDraftsAcrossFiveTeams(prev))}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      Distribuir pelas 5 equipas
                    </button>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={replaceExistingOnImport}
                        onChange={(e) => setReplaceExistingOnImport(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Substituir lista atual de alunos ({students.length})
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExcelDrafts([])}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleConfirmExcelImport()}
                      className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      {busy ? 'A guardar…' : `Guardar ${excelDrafts.length} aluno(s) na Firebase`}
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-64 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Nº</th>
                        <th className="px-3 py-2 font-semibold">Nome do aluno</th>
                        <th className="px-3 py-2 font-semibold">Equipa (1–5)</th>
                        <th className="px-3 py-2 font-semibold">Função</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {excelDrafts.map((row) => (
                        <tr key={row.tempId}>
                          <td className="px-3 py-1.5">
                            <input
                              type="text"
                              value={row.studentNumber}
                              onChange={(e) =>
                                setExcelDrafts((prev) =>
                                  prev.map((d) =>
                                    d.tempId === row.tempId
                                      ? { ...d, studentNumber: e.target.value }
                                      : d
                                  )
                                )
                              }
                              className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-transparent"
                            />
                          </td>
                          <td className="px-3 py-1.5">
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) =>
                                setExcelDrafts((prev) =>
                                  prev.map((d) =>
                                    d.tempId === row.tempId ? { ...d, name: e.target.value } : d
                                  )
                                )
                              }
                              className="w-full min-w-[160px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-transparent"
                            />
                          </td>
                          <td className="px-3 py-1.5">
                            <select
                              value={row.teamNumber}
                              onChange={(e) =>
                                setExcelDrafts((prev) =>
                                  prev.map((d) =>
                                    d.tempId === row.tempId
                                      ? {
                                          ...d,
                                          teamNumber: Number(e.target.value) as StudentTeamNumber,
                                        }
                                      : d
                                  )
                                )
                              }
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              {TEAM_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-1.5">
                            <input
                              type="text"
                              value={row.role}
                              onChange={(e) =>
                                setExcelDrafts((prev) =>
                                  prev.map((d) =>
                                    d.tempId === row.tempId ? { ...d, role: e.target.value } : d
                                  )
                                )
                              }
                              placeholder="Ex.: Escritor"
                              className="w-32 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-transparent"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Manual Student Add + Roster Table */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Alunos registados em {activeClass.name} ({students.length})
              </p>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTeamFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                    teamFilter === 'all'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Todos ({students.length})
                </button>
                {[1, 2, 3, 4, 5].map((n) => {
                  const tn = n as StudentTeamNumber;
                  const count = students.filter((s) => s.teamNumber === n).length;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTeamFilter(tn)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        teamFilter === tn
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Eq. {n} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={handleManualAddStudent}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2"
            >
              <input
                type="text"
                maxLength={30}
                value={manualNumber}
                onChange={(e) => setManualNumber(e.target.value)}
                placeholder="Nº"
                className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                maxLength={100}
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Nome do aluno para adicionar manualmente"
                className="sm:col-span-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <select
                value={manualTeam}
                onChange={(e) => setManualTeam(Number(e.target.value) as StudentTeamNumber)}
                className="sm:col-span-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {TEAM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                maxLength={40}
                value={manualRole}
                onChange={(e) => setManualRole(e.target.value)}
                placeholder="Função"
                className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
                title="Adicionar aluno"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {filteredStudents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Ainda não há alunos registados nesta vista. Carregue um ficheiro Excel ou adicione alunos manualmente.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-64 border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Nº</th>
                      <th className="px-3 py-2 font-semibold">Aluno</th>
                      <th className="px-3 py-2 font-semibold">Equipa (5 equipas)</th>
                      <th className="px-3 py-2 font-semibold">Função</th>
                      <th className="px-3 py-2 font-semibold">Origem</th>
                      <th className="px-3 py-2 text-right font-semibold">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredStudents.map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2 font-mono-tabular text-slate-500">
                          {s.studentNumber || '—'}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {s.name}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            aria-label={`Equipa de ${s.name}`}
                            value={s.teamNumber}
                            onChange={(e) =>
                              void onSaveStudent({
                                ...s,
                                teamNumber: Number(e.target.value) as StudentTeamNumber,
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                          >
                            {TEAM_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}{opt.value > 0 && teams.find((t) => t.id === opt.value)?.name !== `Equipa ${opt.value}` ? ` (${teams.find((t) => t.id === opt.value)?.name})` : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          {s.role || 'Elemento'}
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {s.importSource === 'excel' ? 'Excel' : 'Manual'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void onDeleteStudent(s.id)}
                            aria-label={`Remover ${s.name}`}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
