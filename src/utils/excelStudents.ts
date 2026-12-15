import * as XLSX from 'xlsx';
import type { ExcelStudentDraft, StudentTeamNumber } from '../types.ts';

const TEAM_ROLES = ['Ilustrador', 'Planeador', 'Escritor', 'Revisor'];

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseTeamNumber(value: unknown): StudentTeamNumber {
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const match = raw.match(/[1-5]/);
  if (!match) return 0;
  const num = Number(match[0]);
  return num >= 1 && num <= 5 ? (num as StudentTeamNumber) : 0;
}

export async function parseStudentsFromExcelFile(file: File): Promise<ExcelStudentDraft[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('O ficheiro Excel não contém nenhuma folha de cálculo.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!rows || rows.length === 0) {
    throw new Error('A folha selecionada está vazia.');
  }

  const firstRow = Array.isArray(rows[0]) ? rows[0] : [];
  const normalizedHeaders = firstRow.map(normalizeHeader);

  const findCol = (candidates: string[]): number =>
    normalizedHeaders.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const nameCol = findCol(['nome', 'aluno', 'estudante', 'name', 'student']);
  const numberCol = findCol(['numero', 'num', 'processo', 'n', 'no', 'id']);
  const teamCol = findCol(['equipa', 'grupo', 'team', 'group']);
  const roleCol = findCol(['funcao', 'papel', 'cargo', 'role']);
  const notesCol = findCol(['nota', 'observacao', 'observacoes', 'obs', 'notes']);

  const hasHeaderRow = nameCol !== -1 || teamCol !== -1 || numberCol !== -1;
  const startRow = hasHeaderRow ? 1 : 0;
  const effectiveNameCol = nameCol !== -1 ? nameCol : 0;

  const parsed: ExcelStudentDraft[] = [];
  for (let i = startRow; i < rows.length; i++) {
    const row = Array.isArray(rows[i]) ? rows[i] : [];
    const name = String(row[effectiveNameCol] ?? '').trim().slice(0, 100);
    if (!name) continue;

    const studentNumber =
      numberCol !== -1 ? String(row[numberCol] ?? '').trim().slice(0, 30) : '';
    const teamNumber = teamCol !== -1 ? parseTeamNumber(row[teamCol]) : 0;
    const role = roleCol !== -1 ? String(row[roleCol] ?? '').trim().slice(0, 40) : '';
    const notes = notesCol !== -1 ? String(row[notesCol] ?? '').trim().slice(0, 300) : '';

    parsed.push({
      tempId: `draft-${i}-${Date.now()}`,
      name,
      studentNumber,
      teamNumber,
      role,
      notes,
    });
  }

  if (parsed.length === 0) {
    throw new Error(
      'Não foi possível encontrar nomes de alunos. Certifique-se de que existe uma coluna «Nome» ou «Aluno».'
    );
  }

  return parsed.slice(0, 200);
}

export function distributeDraftsAcrossFiveTeams(
  drafts: ExcelStudentDraft[]
): ExcelStudentDraft[] {
  return drafts.map((student, index) => {
    const teamNumber = ((index % 5) + 1) as StudentTeamNumber;
    const roleIndex = Math.floor(index / 5) % TEAM_ROLES.length;
    return {
      ...student,
      teamNumber,
      role: student.role || TEAM_ROLES[roleIndex],
    };
  });
}

export function downloadStudentsExcelTemplate(): void {
  const sampleRows = [
    { Número: '1', Nome: 'Ana Silva', Equipa: 1, Função: 'Ilustrador', Observações: '' },
    { Número: '2', Nome: 'Bruno Costa', Equipa: 1, Função: 'Planeador', Observações: '' },
    { Número: '3', Nome: 'Carla Mendes', Equipa: 2, Função: 'Escritor', Observações: '' },
    { Número: '4', Nome: 'Diogo Rocha', Equipa: 3, Função: 'Revisor', Observações: '' },
    { Número: '5', Nome: 'Eva Martins', Equipa: 4, Função: 'Ilustrador', Observações: '' },
    { Número: '6', Nome: 'Filipe Nunes', Equipa: 5, Função: 'Escritor', Observações: '' },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Alunos');
  XLSX.writeFile(workbook, 'modelo_alunos_5_equipas.xlsx');
}
