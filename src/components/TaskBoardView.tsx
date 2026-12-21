import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowRight,
  CheckCircle2,
  Clock,
  Circle,
  Search,
  UserPlus,
  LayoutGrid,
  List,
  Lock,
} from 'lucide-react';
import type {
  TaskPhase,
  TaskPriority,
  TaskStatus,
  TeamGroup,
  TeamMember,
  TeamTask,
} from '../types.ts';
import {
  formatTimeShort,
  getTaskStats,
  PHASE_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
} from '../utils/teamHelpers.ts';

interface TaskBoardViewProps {
  team: TeamGroup;
  isTeacher: boolean;
  onOpenTeacherLogin: () => void;
  onCreateTask: (task: Omit<TeamTask, 'id' | 'updatedAt'>) => void;
  onUpdateTask: (taskId: string, patch: Partial<TeamTask>) => void;
  onDeleteTask: (taskId: string) => void;
  onUpdateTeam: (patch: Partial<TeamGroup>) => void;
}

const COLUMNS: Array<{ status: TaskStatus; title: string }> = [
  { status: 'todo', title: 'Por Fazer' },
  { status: 'doing', title: 'Em Curso' },
  { status: 'done', title: 'Concluído' },
];

export const TaskBoardView: React.FC<TaskBoardViewProps> = ({
  team,
  isTeacher,
  onOpenTeacherLogin,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onUpdateTeam,
}) => {
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [search, setSearch] = useState('');
  const [phaseFilter, setPhaseFilter] = useState<TaskPhase | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');
  const [showNewForm, setShowNewForm] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPhase, setNewPhase] = useState<TaskPhase>('historia');
  const [newPriority, setNewPriority] = useState<TaskPriority>('media');
  const [newAssignee, setNewAssignee] = useState<string>(team.members[0]?.name || 'Toda a equipa');

  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState('Escritor');

  const stats = getTaskStats(team);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return team.tasks.filter((t) => {
      if (phaseFilter !== 'all' && t.phase !== phaseFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.assignee.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [team.tasks, search, phaseFilter, priorityFilter]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTeacher || !newTitle.trim()) return;
    onCreateTask({
      title: newTitle.trim(),
      description: newDesc.trim(),
      phase: newPhase,
      status: 'todo',
      assignee: newAssignee || 'Toda a equipa',
      priority: newPriority,
    });
    setNewTitle('');
    setNewDesc('');
    setShowNewForm(false);
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) return;
    const nextMember: TeamMember = {
      id: `m-${team.id}-${Date.now()}`,
      name: memberName.trim().slice(0, 30),
      role: memberRole.trim().slice(0, 30) || 'Colaborador',
    };
    onUpdateTeam({ members: [...team.members, nextMember] });
    setMemberName('');
  };

  const handleRemoveMember = (memberId: string) => {
    if (team.members.length <= 1) return;
    onUpdateTeam({ members: team.members.filter((m) => m.id !== memberId) });
  };

  return (
    <div className="space-y-6">
      {/* Header & progress summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
            Quadro de tarefas da equipa
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Dividam responsabilidades entre os membros, acompanhem o progresso e coordenem cada etapa da história.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-4 text-sm font-mono-tabular">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-xs">Progresso</span>
              <span className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {stats.done}/{stats.total} ({stats.pct}%)
              </span>
            </div>
            <div className="w-28 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
          </div>

          {isTeacher ? (
            <button
              type="button"
              onClick={() => setShowNewForm((prev) => !prev)}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nova tarefa
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenTeacherLogin}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              Criar tarefa (Professor)
            </button>
          )}
        </div>
      </div>

      {/* Subtle notice when viewing as student */}
      {!isTeacher && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>
            Apenas o professor pode criar, editar detalhes ou eliminar tarefas. As equipas podem atualizar o estado (Por Fazer, Em Curso, Concluído).
          </span>
        </div>
      )}

      {/* New task form (teacher only) */}
      {isTeacher && showNewForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-2xl p-6 space-y-4"
        >
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Adicionar tarefa para {team.name}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="new-task-title" className="block text-xs font-semibold mb-1">
                Título da tarefa
              </label>
              <input
                id="new-task-title"
                type="text"
                required
                maxLength={140}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="ex.: Rever pontuação do último parágrafo"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-task-phase" className="block text-xs font-semibold mb-1">
                Fase da oficina
              </label>
              <select
                id="new-task-phase"
                value={newPhase}
                onChange={(e) => setNewPhase(e.target.value as TaskPhase)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
              >
                {Object.entries(PHASE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="new-task-assignee" className="block text-xs font-semibold mb-1">
                Responsável
              </label>
              <select
                id="new-task-assignee"
                value={newAssignee}
                onChange={(e) => setNewAssignee(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
              >
                <option value="Toda a equipa">Toda a equipa</option>
                {team.members.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            <div className="sm:col-span-3">
              <label htmlFor="new-task-desc" className="block text-xs font-semibold mb-1">
                Descrição (opcional)
              </label>
              <input
                id="new-task-desc"
                type="text"
                maxLength={300}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Notas curtas para ajudar quem vai executar"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-task-priority" className="block text-xs font-semibold mb-1">
                Prioridade
              </label>
              <select
                id="new-task-priority"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
              >
                <option value="alta">Alta</option>
                <option value="media">Média</option>
                <option value="baixa">Baixa</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              Guardar tarefa
            </button>
          </div>
        </form>
      )}

      {/* Filters & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Procurar tarefa ou membro..."
              aria-label="Procurar tarefa"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
            />
          </div>

          <select
            aria-label="Filtrar por fase"
            value={phaseFilter}
            onChange={(e) => setPhaseFilter(e.target.value as TaskPhase | 'all')}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          >
            <option value="all">Todas as fases</option>
            {Object.entries(PHASE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por prioridade"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'all')}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          >
            <option value="all">Todas as prioridades</option>
            <option value="alta">Prioridade Alta</option>
            <option value="media">Prioridade Média</option>
            <option value="baixa">Prioridade Baixa</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              viewMode === 'kanban'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Quadro
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              viewMode === 'list'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Lista
          </button>
        </div>
      </div>

      {/* Kanban or List view */}
      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
          {COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.status);
            return (
              <section
                key={col.status}
                className="bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
              >
                <header className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    {col.status === 'done' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : col.status === 'doing' ? (
                      <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-500" />
                    )}
                    <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                      {col.title}
                    </h3>
                  </div>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {colTasks.length}
                  </span>
                </header>

                {colTasks.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                    Nenhuma tarefa nesta coluna.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {colTasks.map((task) => (
                      <article
                        key={task.id}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {task.title}
                          </h4>
                          {isTeacher && (
                            <button
                              type="button"
                              onClick={() => onDeleteTask(task.id)}
                              aria-label={`Remover tarefa ${task.title}`}
                              className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 p-1 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {task.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {task.description}
                          </p>
                        )}

                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {PHASE_LABELS[task.phase]} · Prioridade {PRIORITY_LABELS[task.priority]} ·{' '}
                          <span className="font-mono-tabular">{formatTimeShort(task.updatedAt)}</span>
                        </p>

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          {isTeacher ? (
                            <select
                              aria-label={`Responsável por ${task.title}`}
                              value={task.assignee}
                              onChange={(e) => onUpdateTask(task.id, { assignee: e.target.value })}
                              className="text-xs bg-transparent border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-slate-700 dark:text-slate-200 max-w-[140px] truncate"
                            >
                              <option value="Toda a equipa">Toda a equipa</option>
                              {team.members.map((m) => (
                                <option key={m.id} value={m.name}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                              {task.assignee}
                            </span>
                          )}

                          {task.status === 'todo' && (
                            <button
                              type="button"
                              onClick={() => onUpdateTask(task.id, { status: 'doing' })}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                            >
                              Iniciar <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {task.status === 'doing' && (
                            <button
                              type="button"
                              onClick={() => onUpdateTask(task.id, { status: 'done' })}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                            >
                              Concluir <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {task.status === 'done' && (
                            <button
                              type="button"
                              onClick={() => onUpdateTask(task.id, { status: 'todo' })}
                              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap shrink-0"
                            >
                              Reabrir
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-semibold">Tarefa</th>
                <th className="py-3 px-4 font-semibold">Fase</th>
                <th className="py-3 px-4 font-semibold">Responsável</th>
                <th className="py-3 px-4 font-semibold">Prioridade</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                {isTeacher && <th className="py-3 px-4 font-semibold text-right">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTasks.map((task) => (
                <tr key={task.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                    {task.title}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {PHASE_LABELS[task.phase]}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {task.assignee}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {PRIORITY_LABELS[task.priority]}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <select
                      aria-label={`Estado de ${task.title}`}
                      value={task.status}
                      onChange={(e) =>
                        onUpdateTask(task.id, { status: e.target.value as TaskStatus })
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs font-medium"
                    >
                      {Object.entries(STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </td>
                  {isTeacher && (
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        aria-label={`Remover ${task.title}`}
                        className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 p-1"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Team Members & Roles configuration */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Membros e papéis da equipa
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Use apenas primeiros nomes ou alcunhas (nunca dados pessoais completos).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="team-name-input" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Nome da equipa:
            </label>
            <input
              id="team-name-input"
              type="text"
              maxLength={50}
              value={team.name}
              onChange={(e) => onUpdateTeam({ name: e.target.value })}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-medium"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {team.members.map((member) => (
            <div
              key={member.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {member.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{member.role}</p>
              </div>
              {team.members.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveMember(member.id)}
                  aria-label={`Remover membro ${member.name}`}
                  className="text-slate-400 hover:text-red-600 p-1 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleAddMember} className="flex flex-wrap items-center gap-3 pt-1">
          <input
            type="text"
            maxLength={30}
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="Primeiro nome"
            aria-label="Primeiro nome do membro"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
          />
          <select
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value)}
            aria-label="Papel na equipa"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="Ilustrador">Ilustrador</option>
            <option value="Planeador">Planeador</option>
            <option value="Escritor">Escritor</option>
            <option value="Revisor">Revisor</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Adicionar membro
          </button>
        </form>
      </section>
    </div>
  );
};
