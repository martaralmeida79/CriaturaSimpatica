import type { TeamGroup, TaskPhase, TaskPriority, TaskStatus } from '../types.ts';

export function getWordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function getStepDone(stepIndex: number, team: TeamGroup): boolean {
  if (stepIndex === 0) return team.creature.nome.trim().length > 0;
  if (stepIndex === 1) {
    return Boolean(
      team.plano.quem.trim() &&
        team.plano.onde.trim() &&
        team.plano.problema.trim() &&
        team.plano.solucao.trim()
    );
  }
  if (stepIndex === 2) return team.texto.trim().length > 20;
  if (stepIndex === 3) return team.rever.every(Boolean);
  return Boolean(team.luz.enganar && team.luz.rever);
}

export function getCompletedStepsCount(team: TeamGroup): number {
  let count = 0;
  for (let i = 0; i < 5; i += 1) {
    if (getStepDone(i, team)) count += 1;
  }
  return count;
}

export function getTaskStats(team: TeamGroup) {
  const total = team.tasks.length;
  const done = team.tasks.filter((t) => t.status === 'done').length;
  const doing = team.tasks.filter((t) => t.status === 'doing').length;
  const todo = team.tasks.filter((t) => t.status === 'todo').length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { total, done, doing, todo, pct };
}

export const PHASE_LABELS: Record<TaskPhase, string> = {
  criatura: 'A Criatura',
  plano: 'O Plano',
  historia: 'A História',
  revisao: 'Revisão',
  entrega: 'Livro & Entrega',
};

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'Por Fazer',
  doing: 'Em Curso',
  done: 'Concluído',
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
};

export function formatTimeShort(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
