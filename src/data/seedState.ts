import type { TeamGroup, TeamTask, WorkshopState } from '../types.ts';

export const CREATURE_COLORS: Array<{ hex: string; label: string }> = [
  { hex: '#F0644B', label: 'coral' },
  { hex: '#FFC53D', label: 'amarelo' },
  { hex: '#4CC38A', label: 'verde' },
  { hex: '#4DA3FF', label: 'azul' },
  { hex: '#B58CF5', label: 'lilás' },
  { hex: '#FF8FB8', label: 'rosa' },
];

export const CREATURE_TRAITS = ['peluda', 'brilhante', 'gigante', 'pequenina', 'divertida', 'tímida'];
export const CREATURE_LIKES = ['comer bolo', 'cantar', 'dormir', 'dançar', 'ler', 'brincar à chuva'];
export const STORY_STARTERS = ['Era uma vez ', 'Um dia, ', 'De repente, ', 'Então, ', 'No fim, '];

export function createDefaultTasks(teamId: number): TeamTask[] {
  const now = new Date().toISOString();
  return [
    {
      id: `t-${teamId}-1`,
      title: 'Definir nome, cor e traços da criatura',
      description: 'Escolher em grupo o nome, cor, olhos, extra e gostos da criatura.',
      phase: 'criatura',
      status: 'todo',
      assignee: 'Toda a equipa',
      priority: 'alta',
      updatedAt: now,
    },
    {
      id: `t-${teamId}-2`,
      title: 'Preencher o plano: Quem, Onde, Problema e Solução',
      description: 'Organizar as ideias curtas antes de começar a redigir a história.',
      phase: 'plano',
      status: 'todo',
      assignee: 'Planeador',
      priority: 'alta',
      updatedAt: now,
    },
    {
      id: `t-${teamId}-3`,
      title: 'Escrever início, meio e fim da história',
      description: 'Redigir a história completa e confirmar se precisa de uma ajuda do robô.',
      phase: 'historia',
      status: 'todo',
      assignee: 'Escritor',
      priority: 'media',
      updatedAt: now,
    },
    {
      id: `t-${teamId}-4`,
      title: 'Trocar com outra equipa para revisão em voz alta',
      description: 'Verificar maiúsculas, pontuação, sentido e consistência do nome.',
      phase: 'revisao',
      status: 'todo',
      assignee: 'Revisor',
      priority: 'media',
      updatedAt: now,
    },
    {
      id: `t-${teamId}-5`,
      title: 'Preencher o semáforo e preparar página do livro',
      description: 'Avaliar o trabalho em equipa e registar o que aprenderam sobre a IA.',
      phase: 'entrega',
      status: 'todo',
      assignee: 'Toda a equipa',
      priority: 'baixa',
      updatedAt: now,
    },
  ];
}

export function createBlankTeam(id: number): TeamGroup {
  return {
    id,
    name: `Equipa ${id}`,
    members: [],
    creature: {
      nome: '',
      cor: '#F0644B',
      olhos: '2',
      extra: 'orelhas',
      tracos: [],
      gosta: [],
    },
    plano: { quem: '', onde: '', problema: '', solucao: '' },
    titulo: '',
    texto: '',
    ajuda: { pedido: '', usamos: '' },
    rever: [false, false, false, false],
    revisao: { gostamos: '', melhorar: '', reviewerGroup: null },
    luz: { enganar: '', rever: '' },
    aprendemos: '',
    tasks: createDefaultTasks(id),
    teacherNote: '',
    lastActivityAt: new Date().toISOString(),
  };
}

export function createInitialSeedState(): WorkshopState {
  return {
    teams: [1, 2, 3, 4, 5].map((id) => createBlankTeam(id)),
    lastReport: null,
  };
}
