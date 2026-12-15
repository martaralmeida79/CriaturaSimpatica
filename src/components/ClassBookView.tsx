import React, { useState } from 'react';
import { Copy, Volume2, Square, BookOpen } from 'lucide-react';
import type { TeamGroup } from '../types.ts';
import { getCompletedStepsCount, getWordCount } from '../utils/teamHelpers.ts';
import { CreatureSvg } from './CreatureSvg.tsx';

interface ClassBookViewProps {
  teams: TeamGroup[];
  onSelectTeamWorkshop: (teamId: number) => void;
}

export const ClassBookView: React.FC<ClassBookViewProps> = ({ teams, onSelectTeamWorkshop }) => {
  const [speakingTeamId, setSpeakingTeamId] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const handleSpeakTeam = (team: TeamGroup) => {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (synth.speaking && speakingTeamId === team.id) {
      synth.cancel();
      setSpeakingTeamId(null);
      return;
    }
    synth.cancel();
    const content = `${team.titulo ? `${team.titulo}. ` : ''}${team.texto}`.trim();
    if (!content) return;
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.lang = 'pt-PT';
    utterance.rate = 0.92;
    utterance.onend = () => setSpeakingTeamId(null);
    utterance.onerror = () => setSpeakingTeamId(null);
    setSpeakingTeamId(team.id);
    synth.speak(utterance);
  };

  const handleCopyAll = async () => {
    const sections = teams
      .filter((t) => t.texto.trim())
      .map(
        (t) =>
          `=== ${t.titulo.trim() || `História da ${t.name}`} ===\n(${t.name} · Criatura: ${
            t.creature.nome || 'Sem nome'
          })\n\n${t.texto.trim()}`
      )
      .join('\n\n----------------------------------------\n\n');

    if (!sections) return;
    try {
      await navigator.clipboard.writeText(sections);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 3000);
    } catch {
      // ignore clipboard errors gracefully
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Livro da Turma
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Coletânea ao vivo das criaturas e histórias produzidas por todas as equipas.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyAll}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Copy className="w-4 h-4" />
          {copiedAll ? 'Livro copiado!' : 'Copiar livro completo'}
        </button>
      </div>

      <div className="space-y-5">
        {teams.map((team) => {
          const words = getWordCount(team.texto);
          const stepsDone = getCompletedStepsCount(team);
          const isSpeaking = speakingTeamId === team.id;

          return (
            <article
              key={team.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center"
            >
              <div className="md:col-span-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 flex flex-col items-center text-center gap-2">
                <CreatureSvg creature={team.creature} className="w-36 h-36" />
                <span className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  {team.creature.nome.trim() || 'Sem nome'}
                </span>
              </div>

              <div className="md:col-span-9 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {team.name} · {stepsDone}/5 passos · {words} palavras
                  </p>
                  <div className="flex items-center gap-2">
                    {team.texto.trim() && typeof window !== 'undefined' && 'speechSynthesis' in window && (
                      <button
                        type="button"
                        onClick={() => handleSpeakTeam(team)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {isSpeaking ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                        {isSpeaking ? 'Parar' : 'Ouvir'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectTeamWorkshop(team.id)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                    >
                      Editar na oficina
                    </button>
                  </div>
                </div>

                <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
                  {team.titulo.trim() || 'História ainda sem título'}
                </h3>

                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                  {team.texto.trim() || 'Esta equipa ainda está a preparar a sua história.'}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
