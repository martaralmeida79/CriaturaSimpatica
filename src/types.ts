export type CreatureColor = '#F0644B' | '#FFC53D' | '#4CC38A' | '#4DA3FF' | '#B58CF5' | '#FF8FB8';
export type EyeCount = '1' | '2' | '3';
export type CreatureExtra = 'orelhas' | 'antenas' | 'asas';
export type LightValue = '' | 'verde' | 'amarelo' | 'vermelho';
export type RobotUsedChoice = '' | 'sim' | 'nao';

export type TaskPhase = 'criatura' | 'plano' | 'historia' | 'revisao' | 'entrega';
export type TaskStatus = 'todo' | 'doing' | 'done';
export type TaskPriority = 'alta' | 'media' | 'baixa';

export interface TeamMember {
  id: string;
  name: string;
  role: string;
}

export interface TeamTask {
  id: string;
  title: string;
  description: string;
  phase: TaskPhase;
  status: TaskStatus;
  assignee: string;
  priority: TaskPriority;
  updatedAt: string;
}

export interface CreatureProfile {
  nome: string;
  cor: string;
  olhos: EyeCount;
  extra: CreatureExtra;
  tracos: string[];
  gosta: string[];
}

export interface StoryPlan {
  quem: string;
  onde: string;
  problema: string;
  solucao: string;
}

export type HelpRequestStatus =
  | 'none'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'answered';

export type HelpRequestType = 'palavra' | 'rima' | 'ideia';

export interface StoryHelp {
  pedido: string;
  usamos: RobotUsedChoice;
  status?: HelpRequestStatus;
  helpType?: HelpRequestType;
  suggestion?: string;
  whyItHelps?: string;
  requestedAt?: string;
  reviewedAt?: string;
}

export type StoryReviewCategory =
  | 'ortografia'
  | 'pontuacao'
  | 'frases'
  | 'organizacao'
  | 'clareza';

export type StoryReviewSuggestionDecision = '' | 'aproveitar' | 'ignorar';

export interface StoryReviewSuggestionItem {
  id: string;
  category: StoryReviewCategory;
  original: string;
  suggestion: string;
  explanation: string;
  decision?: StoryReviewSuggestionDecision;
}

export interface StoryReviewHelp {
  status: HelpRequestStatus;
  storySnapshot: string;
  storyTitleSnapshot: string;
  requestedAt?: string;
  reviewedAt?: string;
  summary?: string;
  suggestions?: StoryReviewSuggestionItem[];
}

export interface PeerReview {
  checks: [boolean, boolean, boolean, boolean];
  gostamos: string;
  melhorar: string;
  reviewerGroup: number | null;
}

export interface TrafficLights {
  enganar: LightValue;
  rever: LightValue;
}

export interface RubricScores {
  criatividade: number;
  estrutura: number;
  colaboracao: number;
  revisao: number;
}

export interface TeamAIInsight {
  teamId: number;
  analyzedAt: string;
  attentionLevel: 'excelente' | 'no_caminho' | 'precisa_apoio';
  summary: string;
  strengths: string[];
  personalizedImprovements: string[];
  suggestedTask: {
    title: string;
    description: string;
    phase: TaskPhase;
    priority: TaskPriority;
  };
  teacherScript: string;
  rubricScores: RubricScores;
}

export interface ClassroomAIReport {
  generatedAt: string;
  classOverview: string;
  classPriorityAction: string;
  collaborationHighlight: string;
  teams: TeamAIInsight[];
}

export interface TeamGroup {
  id: number;
  name: string;
  members: TeamMember[];
  creature: CreatureProfile;
  plano: StoryPlan;
  titulo: string;
  texto: string;
  ajuda: StoryHelp;
  ajudaRevisao?: StoryReviewHelp;
  rever: [boolean, boolean, boolean, boolean];
  revisao: {
    gostamos: string;
    melhorar: string;
    reviewerGroup: number | null;
  };
  luz: TrafficLights;
  aprendemos: string;
  tasks: TeamTask[];
  teacherNote: string;
  lastActivityAt: string;
}

export interface WorkshopState {
  teams: TeamGroup[];
  lastReport: ClassroomAIReport | null;
}

export interface TeacherProfile {
  uid: string;
  email: string;
  displayName: string;
  activeClassId: string;
}

export interface SchoolClass {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  name: string;
  schoolYear: string;
  schoolName: string;
  notes: string;
  teamCount: number;
  studentCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export type StudentTeamNumber = 0 | 1 | 2 | 3 | 4 | 5;

export interface ClassStudent {
  id: string;
  classId: string;
  ownerUid: string;
  name: string;
  studentNumber: string;
  teamNumber: StudentTeamNumber;
  role: string;
  notes: string;
  importSource: 'manual' | 'excel';
}

export interface ExcelStudentDraft {
  tempId: string;
  name: string;
  studentNumber: string;
  teamNumber: StudentTeamNumber;
  role: string;
  notes: string;
}

