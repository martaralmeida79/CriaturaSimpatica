import type { HelpRequestType, TeamGroup } from '../types.ts';

const WORD_BANK = [
  { word: 'reluzente', why: 'Ajuda a mostrar brilho e magia na história.' },
  { word: 'corajoso', why: 'Mostra como a personagem enfrenta o desafio.' },
  { word: 'saltitante', why: 'Dá mais ritmo e alegria ao movimento da criatura.' },
  { word: 'misterioso', why: 'Cria curiosidade sobre o que vai acontecer a seguir.' },
  { word: 'acolhedor', why: 'Ajuda a descrever um lugar onde todos se sentem bem.' },
  { word: 'inventivo', why: 'Valoriza a boa ideia para resolver o problema.' },
];

const RHYME_BANK = [
  { suggestion: 'alegria / companhia', why: 'Uma rima simples para celebrar a amizade na história.' },
  { suggestion: 'aventura / ternura', why: 'Combina ação com o lado simpático da criatura.' },
  { suggestion: 'brilhar / sonhar', why: 'Ótima para o final ou para um momento mágico.' },
  { suggestion: 'coração / solução', why: 'Liga os sentimentos da equipa ao desfecho.' },
  { suggestion: 'amigo / consigo', why: 'Fácil de ler em voz alta e encaixa em vários finais.' },
];

export function generateLocalRobotSuggestion(
  team: TeamGroup,
  helpType: HelpRequestType
): { suggestion: string; whyItHelps: string } {
  const seed = Math.abs(
    team.id * 7 + team.texto.length + team.creature.nome.length + (team.ajuda.requestedAt?.length || 0)
  );
  const creatureName = team.creature.nome.trim() || 'a criatura';
  const like = team.creature.gosta[0]?.trim() || 'descobrir coisas novas';

  if (helpType === 'palavra') {
    const pick = WORD_BANK[seed % WORD_BANK.length];
    return {
      suggestion: `Palavra: «${pick.word}»`,
      whyItHelps: `${pick.why} (sugestão do banco criativo offline)`,
    };
  }

  if (helpType === 'rima') {
    const pick = RHYME_BANK[seed % RHYME_BANK.length];
    return {
      suggestion: `Rima: ${pick.suggestion}`,
      whyItHelps: `${pick.why} (sugestão do banco criativo offline)`,
    };
  }

  const ideas = [
    `E se ${creatureName} partilhasse o que aprendeu sobre ${like} numa festa com todos os amigos?`,
    `No fim, ${creatureName} podia deixar uma pista mágica para a próxima aventura da turma.`,
    `E se o problema se resolvesse quando ${creatureName} pedisse ajuda a uma personagem inesperada?`,
    `No final, todos descobrem que ${creatureName} tinha guardado um segredo simpático desde o início.`,
  ];

  return {
    suggestion: ideas[seed % ideas.length],
    whyItHelps: 'Ajuda a fechar a história com início, meio e fim claros. (sugestão do banco criativo offline)',
  };
}

export function generateLocalStoryReview(team: TeamGroup): {
  summary: string;
  suggestions: Array<{
    id: string;
    category: 'ortografia' | 'pontuacao' | 'frases' | 'organizacao' | 'clareza';
    original: string;
    suggestion: string;
    explanation: string;
    decision: '';
  }>;
} {
  const text = (team.ajudaRevisao?.storySnapshot || team.texto || '').trim();
  const suggestions: Array<{
    id: string;
    category: 'ortografia' | 'pontuacao' | 'frases' | 'organizacao' | 'clareza';
    original: string;
    suggestion: string;
    explanation: string;
    decision: '';
  }> = [];

  if (text && text[0] === text[0].toLowerCase() && text[0] !== text[0].toUpperCase()) {
    const snippet = text.slice(0, Math.min(text.length, 40));
    suggestions.push({
      id: 'rev-1',
      category: 'pontuacao',
      original: snippet,
      suggestion: snippet[0].toUpperCase() + snippet.slice(1),
      explanation: 'Começamos sempre as frases com letra maiúscula.',
      decision: '',
    });
  }

  if (text && !/[.!?…]$/.test(text)) {
    const snippet = text.slice(Math.max(0, text.length - 40));
    suggestions.push({
      id: `rev-${suggestions.length + 1}`,
      category: 'pontuacao',
      original: snippet,
      suggestion: `${snippet}.`,
      explanation: 'No fim da frase colocamos ponto final, de interrogação ou de exclamação.',
      decision: '',
    });
  }

  const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
  if (wordCount > 0 && wordCount < 20) {
    suggestions.push({
      id: `rev-${suggestions.length + 1}`,
      category: 'organizacao',
      original: text.slice(0, 60),
      suggestion: 'Acrescenta uma frase para o meio (o problema) e outra para o final (a solução).',
      explanation: 'Uma boa história fica ainda mais completa quando tem princípio, meio e fim.',
      decision: '',
    });
  }

  if (suggestions.length === 0) {
    suggestions.push({
      id: 'rev-1',
      category: 'clareza',
      original: text.slice(0, 60),
      suggestion: 'Leiam a história em voz alta para ver se há alguma palavra que queiram trocar por outra mais bonita.',
      explanation: 'Ler em voz alta ajuda a ouvir o ritmo e a clareza das frases.',
      decision: '',
    });
  }

  return {
    summary:
      'Muito bom trabalho de equipa! Aqui ficam algumas pistas simples para reverem (verificação local offline, sem servidor de IA).',
    suggestions,
  };
}

