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
    members: [
      { id: `m-${id}-1`, name: 'Membro A', role: 'Ilustrador' },
      { id: `m-${id}-2`, name: 'Membro B', role: 'Planeador' },
      { id: `m-${id}-3`, name: 'Membro C', role: 'Escritor' },
      { id: `m-${id}-4`, name: 'Membro D', role: 'Revisor' },
    ],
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
  const now = Date.now();
  const iso = (minsAgo: number) => new Date(now - minsAgo * 60000).toISOString();

  const team1: TeamGroup = {
    id: 1,
    name: 'Equipa 1 · Os Exploradores',
    members: [
      { id: 'm-1-1', name: 'Inês', role: 'Ilustradora' },
      { id: 'm-1-2', name: 'Tomás', role: 'Planeador' },
      { id: 'm-1-3', name: 'Beatriz', role: 'Escritora' },
      { id: 'm-1-4', name: 'Lucas', role: 'Revisor' },
    ],
    creature: {
      nome: 'Pixel',
      cor: '#4DA3FF',
      olhos: '2',
      extra: 'antenas',
      tracos: ['brilhante', 'divertida'],
      gosta: ['comer bolo', 'brincar à chuva'],
    },
    plano: {
      quem: 'O Pixel e uma gaivota simpática chamada Brisa',
      onde: 'Numa praia cheia de conchas azuis',
      problema: 'O vento forte levou o chapéu favorito do Pixel para cima de uma rocha alta',
      solucao: 'A Brisa voou até à rocha e devolveu o chapéu; depois partilharam bolo de laranja',
    },
    titulo: 'O chapéu voador do Pixel',
    texto:
      'Era uma vez um pequeno ser azul chamado Pixel que tinha duas antenas luminosas. Um dia, foi passear à praia das conchas azuis com o seu chapéu amarelo. De repente, veio uma rajada de vento e o chapéu voou para cima de uma rocha muito alta. O Pixel ficou preocupado, mas a gaivota Brisa viu tudo e ajudou-o a recuperar o chapéu. No fim, ficaram grandes amigos e comeram bolo de laranja na areia.',
    ajuda: { pedido: 'A palavra «rajada» para descrever o vento', usamos: 'sim' },
    rever: [true, true, true, true],
    revisao: {
      gostamos: 'Gostámos muito do início e da amizade com a gaivota.',
      melhorar: 'Podemos acrescentar como era o chapéu amarelo.',
      reviewerGroup: 2,
    },
    luz: { enganar: 'verde', rever: 'verde' },
    aprendemos: 'O robô deu-nos uma palavra nova, mas nós é que escolhemos o final da história.',
    tasks: [
      { id: 't-1-1', title: 'Criar aparência e nome do Pixel', description: 'Cor azul, antenas e gostos.', phase: 'criatura', status: 'done', assignee: 'Inês', priority: 'alta', updatedAt: iso(35) },
      { id: 't-1-2', title: 'Completar mapa da história', description: 'Quem, onde, problema e solução.', phase: 'plano', status: 'done', assignee: 'Tomás', priority: 'alta', updatedAt: iso(28) },
      { id: 't-1-3', title: 'Escrever história completa', description: 'Início, meio e fim com conectores.', phase: 'historia', status: 'done', assignee: 'Beatriz', priority: 'alta', updatedAt: iso(15) },
      { id: 't-1-4', title: 'Rever com a Equipa 2', description: 'Confirmar pontuação e maiúsculas.', phase: 'revisao', status: 'done', assignee: 'Lucas', priority: 'media', updatedAt: iso(8) },
      { id: 't-1-5', title: 'Acrescentar detalhe do chapéu amarelo', description: 'Sugestão da revisão entre pares.', phase: 'entrega', status: 'doing', assignee: 'Beatriz', priority: 'media', updatedAt: iso(3) },
    ],
    teacherNote: '',
    lastActivityAt: iso(3),
  };

  const team2: TeamGroup = {
    id: 2,
    name: 'Equipa 2 · Estrelas da Escrita',
    members: [
      { id: 'm-2-1', name: 'Sofia', role: 'Ilustradora' },
      { id: 'm-2-2', name: 'Diogo', role: 'Planeador' },
      { id: 'm-2-3', name: 'Clara', role: 'Escritora' },
    ],
    creature: {
      nome: 'Bolota',
      cor: '#4CC38A',
      olhos: '3',
      extra: 'orelhas',
      tracos: ['peluda', 'tímida'],
      gosta: ['ler', 'dormir'],
    },
    plano: {
      quem: 'A Bolota e um esquilo curioso',
      onde: 'Na biblioteca da floresta',
      problema: 'Faltava a última página do livro preferido da Bolota',
      solucao: 'Descobriram que a página estava a servir de marcador noutro livro',
    },
    titulo: 'O mistério do livro sem fim',
    texto:
      'Era uma vez uma criatura verde e peluda chamada Bolota que adorava ler na biblioteca da floresta. Um dia, abriu o seu livro preferido e percebeu que faltava a última página.',
    ajuda: { pedido: 'Uma rima com floresta', usamos: 'nao' },
    rever: [false, true, false, true],
    revisao: { gostamos: 'O título cria curiosidade.', melhorar: 'Ainda falta escrever o meio e o fim.', reviewerGroup: 1 },
    luz: { enganar: 'verde', rever: 'amarelo' },
    aprendemos: 'Não usámos a rima do robô porque não combinava com a nossa história.',
    tasks: [
      { id: 't-2-1', title: 'Desenhar a Bolota', description: '3 olhos e orelhas grandes.', phase: 'criatura', status: 'done', assignee: 'Sofia', priority: 'alta', updatedAt: iso(40) },
      { id: 't-2-2', title: 'Escrever plano narrativo', description: 'Definir problema da página perdida.', phase: 'plano', status: 'done', assignee: 'Diogo', priority: 'alta', updatedAt: iso(30) },
      { id: 't-2-3', title: 'Escrever o meio e o fim da história', description: 'Incluir a descoberta do marcador com o esquilo.', phase: 'historia', status: 'doing', assignee: 'Clara', priority: 'alta', updatedAt: iso(5) },
      { id: 't-2-4', title: 'Fazer leitura em voz alta', description: 'Verificar se faz sentido do início ao fim.', phase: 'revisao', status: 'todo', assignee: 'Sofia', priority: 'media', updatedAt: iso(5) },
    ],
    teacherNote: '',
    lastActivityAt: iso(5),
  };

  const team3: TeamGroup = {
    id: 3,
    name: 'Equipa 3 · Nuvem Criativa',
    members: [
      { id: 'm-3-1', name: 'Mateus', role: 'Ilustrador' },
      { id: 'm-3-2', name: 'Eva', role: 'Escritora' },
      { id: 'm-3-3', name: 'Tiago', role: 'Revisor' },
    ],
    creature: {
      nome: 'Faisca',
      cor: '#FFC53D',
      olhos: '1',
      extra: 'asas',
      tracos: ['pequenina', 'brilhante'],
      gosta: ['cantar', 'dançar'],
    },
    plano: {
      quem: 'Faisca',
      onde: 'no jardim',
      problema: '',
      solucao: '',
    },
    titulo: '',
    texto: 'faisca foi ao jardim e cantou muito',
    ajuda: { pedido: '', usamos: '' },
    rever: [false, false, false, false],
    revisao: { gostamos: '', melhorar: '', reviewerGroup: null },
    luz: { enganar: 'amarelo', rever: 'vermelho' },
    aprendemos: '',
    tasks: [
      { id: 't-3-1', title: 'Escolher características da Faisca', description: 'Asas, 1 olho e cor amarela.', phase: 'criatura', status: 'done', assignee: 'Mateus', priority: 'media', updatedAt: iso(38) },
      { id: 't-3-2', title: 'Definir o problema e a solução no plano', description: 'Pensar no que correu mal no jardim.', phase: 'plano', status: 'doing', assignee: 'Eva', priority: 'alta', updatedAt: iso(12) },
      { id: 't-3-3', title: 'Escrever frases com maiúscula e ponto final', description: 'Expandir a história para início, meio e fim.', phase: 'historia', status: 'todo', assignee: 'Eva', priority: 'alta', updatedAt: iso(12) },
      { id: 't-3-4', title: 'Pedir revisão com outra equipa', description: 'Ler em voz alta e corrigir.', phase: 'revisao', status: 'todo', assignee: 'Tiago', priority: 'media', updatedAt: iso(12) },
    ],
    teacherNote: '',
    lastActivityAt: iso(12),
  };

  const team4: TeamGroup = {
    id: 4,
    name: 'Equipa 4 · Arco-Íris',
    members: [
      { id: 'm-4-1', name: 'Mariana', role: 'Ilustradora' },
      { id: 'm-4-2', name: 'Afonso', role: 'Planeador' },
      { id: 'm-4-3', name: 'Rita', role: 'Escritora' },
      { id: 'm-4-4', name: 'Gabriel', role: 'Revisor' },
    ],
    creature: {
      nome: 'Lulu',
      cor: '#B58CF5',
      olhos: '2',
      extra: 'asas',
      tracos: ['divertida', 'gigante'],
      gosta: ['dançar', 'comer bolo'],
    },
    plano: {
      quem: 'A Lulu e o seu amigo ouriço',
      onde: 'Numa festa de aniversário no parque',
      problema: 'A música da festa parou porque acabou a pilha da coluna',
      solucao: 'A Lulu bateu as asas com ritmo e todos cantaram juntos',
    },
    titulo: 'A festa musical da Lulu',
    texto:
      'Era uma vez uma criatura lilás gigante chamada Lulu. Ela tinha asas suaves e adorava dançar com o seu amigo ouriço. Um dia, foram a uma festa no parque, mas de repente a música parou! Todos ficaram tristes. Então, a Lulu começou a bater as asas com muito ritmo e o ouriço bateu palmas. No fim, toda a gente cantou e dançou até comerem o bolo.',
    ajuda: { pedido: 'Ideia para resolver o problema sem coluna', usamos: 'sim' },
    rever: [true, true, true, false],
    revisao: {
      gostamos: 'A ideia de fazer música com as asas é muito criativa.',
      melhorar: 'Confirmar se a Lulu aparece sempre com o mesmo nome.',
      reviewerGroup: 5,
    },
    luz: { enganar: 'amarelo', rever: 'verde' },
    aprendemos: 'O robô sugeriu usar instrumentos, mas nós adaptámos para as asas da Lulu.',
    tasks: [
      { id: 't-4-1', title: 'Construir a criatura Lulu', description: 'Lilás, gigante, com asas.', phase: 'criatura', status: 'done', assignee: 'Mariana', priority: 'media', updatedAt: iso(42) },
      { id: 't-4-2', title: 'Planear problema da festa', description: 'Festa sem música e solução musical.', phase: 'plano', status: 'done', assignee: 'Afonso', priority: 'alta', updatedAt: iso(32) },
      { id: 't-4-3', title: 'Redigir texto da festa', description: 'Usar Era uma vez, Um dia, De repente, Então, No fim.', phase: 'historia', status: 'done', assignee: 'Rita', priority: 'alta', updatedAt: iso(18) },
      { id: 't-4-4', title: 'Validar 4.º ponto da revisão', description: 'Confirmar consistência do nome Lulu.', phase: 'revisao', status: 'doing', assignee: 'Gabriel', priority: 'media', updatedAt: iso(6) },
    ],
    teacherNote: '',
    lastActivityAt: iso(6),
  };

  const team5: TeamGroup = {
    id: 5,
    name: 'Equipa 5 · Cometas',
    members: [
      { id: 'm-5-1', name: 'Carolina', role: 'Ilustradora' },
      { id: 'm-5-2', name: 'Martim', role: 'Planeador' },
      { id: 'm-5-3', name: 'Lara', role: 'Escritora' },
    ],
    creature: {
      nome: 'Mimi',
      cor: '#FF8FB8',
      olhos: '2',
      extra: 'orelhas',
      tracos: ['peluda', 'divertida'],
      gosta: ['brincar à chuva', 'cantar'],
    },
    plano: {
      quem: 'A Mimi e uma rã saltitona',
      onde: 'Junto a um lago depois da chuva',
      problema: 'A Mimi perdeu uma bota de borracha na lama',
      solucao: 'A rã mergulhou na poça e encontrou a bota cor-de-rosa',
    },
    titulo: 'A bota perdida na poça',
    texto:
      'Era uma vez a Mimi, uma criatura rosa que gostava muito de saltar nas poças de água. Um dia, depois da chuva, perdeu uma bota na lama.',
    ajuda: { pedido: '', usamos: '' },
    rever: [false, false, false, false],
    revisao: { gostamos: '', melhorar: '', reviewerGroup: null },
    luz: { enganar: '', rever: '' },
    aprendemos: '',
    tasks: [
      { id: 't-5-1', title: 'Criar a Mimi', description: 'Cor rosa, orelhas e gosto pela chuva.', phase: 'criatura', status: 'done', assignee: 'Carolina', priority: 'media', updatedAt: iso(30) },
      { id: 't-5-2', title: 'Completar o plano da história', description: 'Lago, rã e bota perdida.', phase: 'plano', status: 'done', assignee: 'Martim', priority: 'alta', updatedAt: iso(20) },
      { id: 't-5-3', title: 'Continuar a história até ao final', description: 'Contar como a rã encontra a bota.', phase: 'historia', status: 'doing', assignee: 'Lara', priority: 'alta', updatedAt: iso(7) },
      { id: 't-5-4', title: 'Rever e preencher semáforo', description: 'Trocar com outro grupo no fim.', phase: 'revisao', status: 'todo', assignee: 'Martim', priority: 'baixa', updatedAt: iso(7) },
    ],
    teacherNote: '',
    lastActivityAt: iso(7),
  };

  return {
    teams: [team1, team2, team3, team4, team5],
    lastReport: null,
  };
}
