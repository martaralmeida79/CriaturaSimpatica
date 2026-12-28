import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createBlankTeam, createDefaultTasks } from '../data/seedState.ts';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  ClassStudent,
  ClassroomAIReport,
  ExcelStudentDraft,
  SchoolClass,
  StudentTeamNumber,
  TeacherProfile,
  TeamGroup,
  TeamMember,
  TeamTask,
} from '../types.ts';

function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned ? cleaned.slice(0, 128) : `${fallbackPrefix}-${Date.now()}`;
}

function sanitizeAjuda(ajuda: TeamGroup['ajuda']) {
  const clean: Record<string, string> = {
    pedido: String(ajuda.pedido ?? '').slice(0, 300),
    usamos: ajuda.usamos === 'sim' || ajuda.usamos === 'nao' ? ajuda.usamos : '',
  };
  if (
    ajuda.status === 'none' ||
    ajuda.status === 'pending' ||
    ajuda.status === 'approved' ||
    ajuda.status === 'rejected' ||
    ajuda.status === 'answered'
  ) {
    clean.status = ajuda.status;
  }
  if (
    ajuda.helpType === 'palavra' ||
    ajuda.helpType === 'rima' ||
    ajuda.helpType === 'ideia'
  ) {
    clean.helpType = ajuda.helpType;
  }
  if (typeof ajuda.suggestion === 'string') {
    clean.suggestion = ajuda.suggestion.slice(0, 300);
  }
  if (typeof ajuda.whyItHelps === 'string') {
    clean.whyItHelps = ajuda.whyItHelps.slice(0, 400);
  }
  if (typeof ajuda.requestedAt === 'string') {
    clean.requestedAt = ajuda.requestedAt.slice(0, 64);
  }
  if (typeof ajuda.reviewedAt === 'string') {
    clean.reviewedAt = ajuda.reviewedAt.slice(0, 64);
  }
  return clean;
}

function sanitizeAjudaRevisao(ajudaRevisao: TeamGroup['ajudaRevisao']) {
  if (!ajudaRevisao) return undefined;
  const status =
    ajudaRevisao.status === 'none' ||
    ajudaRevisao.status === 'pending' ||
    ajudaRevisao.status === 'approved' ||
    ajudaRevisao.status === 'rejected' ||
    ajudaRevisao.status === 'answered'
      ? ajudaRevisao.status
      : 'none';

  const clean: Record<string, unknown> = {
    status,
    storySnapshot: String(ajudaRevisao.storySnapshot ?? '').slice(0, 6000),
    storyTitleSnapshot: String(ajudaRevisao.storyTitleSnapshot ?? '').slice(0, 120),
  };

  if (typeof ajudaRevisao.requestedAt === 'string') {
    clean.requestedAt = ajudaRevisao.requestedAt.slice(0, 64);
  }
  if (typeof ajudaRevisao.reviewedAt === 'string') {
    clean.reviewedAt = ajudaRevisao.reviewedAt.slice(0, 64);
  }
  if (typeof ajudaRevisao.summary === 'string') {
    clean.summary = ajudaRevisao.summary.slice(0, 600);
  }
  if (Array.isArray(ajudaRevisao.suggestions)) {
    const validCategories = ['ortografia', 'pontuacao', 'frases', 'organizacao', 'clareza'];
    clean.suggestions = ajudaRevisao.suggestions.slice(0, 12).map((item, idx) => ({
      id: sanitizeId(String(item.id || `rev-${idx + 1}`), `rev-${idx + 1}`).slice(0, 64),
      category: validCategories.includes(item.category) ? item.category : 'clareza',
      original: String(item.original ?? '').slice(0, 400),
      suggestion: String(item.suggestion ?? '').slice(0, 400),
      explanation: String(item.explanation ?? '').slice(0, 400),
      decision:
        item.decision === 'aproveitar' || item.decision === 'ignorar' ? item.decision : '',
    }));
  }

  return clean;
}

function sanitizeTeamMutableFields(team: TeamGroup) {
  const members: TeamMember[] = (team.members || []).slice(0, 12).map((m, idx) => ({
    id: sanitizeId(String(m.id || `m-${team.id}-${idx + 1}`)),
    name: String(m.name || `Elemento ${idx + 1}`).slice(0, 100),
    role: String(m.role || '').slice(0, 40),
  }));

  const eyes = team.creature?.olhos;
  const extra = team.creature?.extra;
  const reviewerGroup =
    typeof team.revisao?.reviewerGroup === 'number' &&
    team.revisao.reviewerGroup >= 1 &&
    team.revisao.reviewerGroup <= 5
      ? Math.trunc(team.revisao.reviewerGroup)
      : null;

  return {
    name: (String(team.name || `Equipa ${team.id}`).trim() || `Equipa ${team.id}`).slice(0, 60),
    members,
    creature: {
      nome: String(team.creature?.nome ?? '').slice(0, 80),
      cor: String(team.creature?.cor ?? '#F0644B').slice(0, 20),
      olhos: eyes === '1' || eyes === '2' || eyes === '3' ? eyes : '2',
      extra:
        extra === 'orelhas' || extra === 'antenas' || extra === 'asas'
          ? extra
          : 'orelhas',
      tracos: (team.creature?.tracos || [])
        .slice(0, 10)
        .map((t) => String(t).slice(0, 40)),
      gosta: (team.creature?.gosta || [])
        .slice(0, 10)
        .map((g) => String(g).slice(0, 60)),
    },
    plano: {
      quem: String(team.plano?.quem ?? '').slice(0, 300),
      onde: String(team.plano?.onde ?? '').slice(0, 300),
      problema: String(team.plano?.problema ?? '').slice(0, 400),
      solucao: String(team.plano?.solucao ?? '').slice(0, 400),
    },
    titulo: String(team.titulo ?? '').slice(0, 120),
    texto: String(team.texto ?? '').slice(0, 6000),
    ajuda: sanitizeAjuda(team.ajuda || { pedido: '', usamos: '' }),
    ...(team.ajudaRevisao ? { ajudaRevisao: sanitizeAjudaRevisao(team.ajudaRevisao) } : {}),
    rever: [
      Boolean(team.rever?.[0]),
      Boolean(team.rever?.[1]),
      Boolean(team.rever?.[2]),
      Boolean(team.rever?.[3]),
    ] as [boolean, boolean, boolean, boolean],
    revisao: {
      gostamos: String(team.revisao?.gostamos ?? '').slice(0, 600),
      melhorar: String(team.revisao?.melhorar ?? '').slice(0, 600),
      reviewerGroup,
    },
    luz: {
      enganar:
        team.luz?.enganar === 'verde' ||
        team.luz?.enganar === 'amarelo' ||
        team.luz?.enganar === 'vermelho'
          ? team.luz.enganar
          : '',
      rever:
        team.luz?.rever === 'verde' ||
        team.luz?.rever === 'amarelo' ||
        team.luz?.rever === 'vermelho'
          ? team.luz.rever
          : '',
    },
    aprendemos: String(team.aprendemos ?? '').slice(0, 1000),
    teacherNote: String(team.teacherNote ?? '').slice(0, 1000),
    lastActivityAt: String(team.lastActivityAt || new Date().toISOString()).slice(0, 64),
  };
}

export async function ensureTeacherProfile(user: User): Promise<TeacherProfile> {
  const path = `teachers/${user.uid}`;
  try {
    const ref = doc(db, 'teachers', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as TeacherProfile;
      return {
        uid: user.uid,
        email: data.email || user.email || '',
        displayName: data.displayName || user.displayName || 'Professor',
        activeClassId: data.activeClassId || '',
      };
    }

    const profile: TeacherProfile = {
      uid: user.uid,
      email: (user.email || '').slice(0, 200),
      displayName: (user.displayName || 'Professor').slice(0, 120),
      activeClassId: '',
    };

    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateTeacherActiveClass(
  uid: string,
  activeClassId: string
): Promise<void> {
  const path = `teachers/${uid}`;
  try {
    await updateDoc(doc(db, 'teachers', uid), {
      activeClassId: activeClassId ? sanitizeId(activeClassId) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchTeacherClasses(uid: string): Promise<SchoolClass[]> {
  const path = 'classes';
  try {
    const q = query(
      collection(db, 'classes'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerUid: String(data.ownerUid || uid),
        ownerEmail: String(data.ownerEmail || ''),
        name: String(data.name || ''),
        schoolYear: String(data.schoolYear || ''),
        schoolName: String(data.schoolName || ''),
        notes: String(data.notes || ''),
        teamCount: Number(data.teamCount || 5),
        studentCount: Number(data.studentCount || 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSchoolClass(params: {
  uid: string;
  email: string;
  name: string;
  schoolYear: string;
  schoolName: string;
  notes: string;
  initialTeams?: TeamGroup[];
}): Promise<SchoolClass> {
  const classId = `cls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `classes/${classId}`;
  try {
    const batch = writeBatch(db);
    const classRef = doc(db, 'classes', classId);
    const cleanName = params.name.trim().slice(0, 80) || 'Nova Turma';

    batch.set(classRef, {
      id: classId,
      ownerUid: params.uid,
      ownerEmail: params.email.slice(0, 200),
      name: cleanName,
      schoolYear: params.schoolYear.trim().slice(0, 30),
      schoolName: params.schoolName.trim().slice(0, 120),
      notes: params.notes.trim().slice(0, 500),
      teamCount: 5,
      studentCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (let n = 1; n <= 5; n++) {
      const teamId = `team-${n}`;
      const sourceTeam =
        params.initialTeams?.find((t) => t.id === n) ?? createBlankTeam(n);
      const teamRef = doc(db, 'classes', classId, 'teams', teamId);

      batch.set(teamRef, {
        id: teamId,
        classId,
        ownerUid: params.uid,
        teamNumber: n,
        ...sanitizeTeamMutableFields(sourceTeam),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const starterTasks =
        sourceTeam.tasks && sourceTeam.tasks.length > 0
          ? sourceTeam.tasks.slice(0, 20)
          : createDefaultTasks(n);

      for (let i = 0; i < starterTasks.length; i++) {
        const task = starterTasks[i];
        const taskId = sanitizeId(task.id || `t-${n}-${i + 1}`, `t-${n}`);
        const taskRef = doc(db, 'classes', classId, 'teams', teamId, 'tasks', taskId);
        batch.set(taskRef, {
          id: taskId,
          classId,
          teamId,
          ownerUid: params.uid,
          title: (task.title.trim() || 'Tarefa').slice(0, 140),
          description: (task.description || '').slice(0, 400),
          phase: task.phase,
          status: task.status,
          assignee: (task.assignee || 'Toda a equipa').slice(0, 60),
          priority: task.priority,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.update(doc(db, 'teachers', params.uid), {
      activeClassId: classId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      id: classId,
      ownerUid: params.uid,
      ownerEmail: params.email,
      name: cleanName,
      schoolYear: params.schoolYear.trim().slice(0, 30),
      schoolName: params.schoolName.trim().slice(0, 120),
      notes: params.notes.trim().slice(0, 500),
      teamCount: 5,
      studentCount: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateSchoolClassDetails(
  classId: string,
  patch: Pick<SchoolClass, 'name' | 'schoolYear' | 'schoolName' | 'notes'>
): Promise<void> {
  const path = `classes/${classId}`;
  try {
    await updateDoc(doc(db, 'classes', classId), {
      name: patch.name.trim().slice(0, 80),
      schoolYear: patch.schoolYear.trim().slice(0, 30),
      schoolName: patch.schoolName.trim().slice(0, 120),
      notes: patch.notes.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadClassBundle(
  classId: string,
  uid: string
): Promise<{
  students: ClassStudent[];
  teams: TeamGroup[];
  lastReport: ClassroomAIReport | null;
}> {
  const basePath = `classes/${classId}`;
  try {
    const studentsPromise = getDocs(
      query(
        collection(db, 'classes', classId, 'students'),
        where('ownerUid', '==', uid),
        limit(200)
      )
    );
    const teamsPromise = getDocs(
      query(
        collection(db, 'classes', classId, 'teams'),
        where('ownerUid', '==', uid),
        limit(5)
      )
    );
    const tasksPromises = [1, 2, 3, 4, 5].map((n) =>
      getDocs(
        query(
          collection(db, 'classes', classId, 'teams', `team-${n}`, 'tasks'),
          where('ownerUid', '==', uid),
          limit(100)
        )
      )
    );
    const reportPromise = getDoc(doc(db, 'classes', classId, 'reports', 'latest'));

    const [studentsSnap, teamsSnap, reportSnap, ...tasksSnaps] = await Promise.all([
      studentsPromise,
      teamsPromise,
      reportPromise,
      ...tasksPromises,
    ]);

    const students: ClassStudent[] = studentsSnap.docs
      .map((d) => {
        const data = d.data();
        const tn = Number(data.teamNumber ?? 0);
        return {
          id: d.id,
          classId,
          ownerUid: String(data.ownerUid || uid),
          name: String(data.name || ''),
          studentNumber: String(data.studentNumber || ''),
          teamNumber: (tn >= 1 && tn <= 5 ? tn : 0) as StudentTeamNumber,
          role: String(data.role || ''),
          notes: String(data.notes || ''),
          importSource: (data.importSource === 'excel' ? 'excel' : 'manual') as
            | 'excel'
            | 'manual',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt'));

    const teamDocsByNumber = new Map<number, TeamGroup>();
    teamsSnap.docs.forEach((d) => {
      const data = d.data();
      const teamNumber = Number(data.teamNumber || 0);
      if (teamNumber >= 1 && teamNumber <= 5) {
        const tasks: TeamTask[] = (tasksSnaps[teamNumber - 1]?.docs || []).map((td) => {
          const tData = td.data();
          const updatedAt =
            typeof tData.updatedAt?.toDate === 'function'
              ? tData.updatedAt.toDate().toISOString()
              : new Date().toISOString();
          return {
            id: td.id,
            title: String(tData.title || ''),
            description: String(tData.description || ''),
            phase: tData.phase,
            status: tData.status,
            assignee: String(tData.assignee || 'Toda a equipa'),
            priority: tData.priority,
            updatedAt,
          };
        });

        teamDocsByNumber.set(teamNumber, {
          id: teamNumber,
          name: String(data.name || `Equipa ${teamNumber}`),
          members: Array.isArray(data.members) ? data.members : [],
          creature: data.creature,
          plano: data.plano,
          titulo: String(data.titulo || ''),
          texto: String(data.texto || ''),
          ajuda: data.ajuda || { pedido: '', usamos: '' },
          ...(data.ajudaRevisao ? { ajudaRevisao: data.ajudaRevisao } : {}),
          rever: Array.isArray(data.rever)
            ? ([
                Boolean(data.rever[0]),
                Boolean(data.rever[1]),
                Boolean(data.rever[2]),
                Boolean(data.rever[3]),
              ] as [boolean, boolean, boolean, boolean])
            : [false, false, false, false],
          revisao: data.revisao || { gostamos: '', melhorar: '', reviewerGroup: null },
          luz: data.luz || { enganar: '', rever: '' },
          aprendemos: String(data.aprendemos || ''),
          teacherNote: String(data.teacherNote || ''),
          lastActivityAt: String(data.lastActivityAt || new Date().toISOString()),
          tasks,
        });
      }
    });

    const teams: TeamGroup[] = [1, 2, 3, 4, 5].map(
      (n) => teamDocsByNumber.get(n) ?? createBlankTeam(n)
    );

    const lastReport = reportSnap.exists()
      ? (reportSnap.data() as ClassroomAIReport)
      : null;

    return { students, teams, lastReport };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, basePath);
  }
}

export async function saveClassTeam(
  classId: string,
  team: TeamGroup
): Promise<void> {
  const teamId = `team-${team.id}`;
  const path = `classes/${classId}/teams/${teamId}`;
  try {
    await updateDoc(doc(db, 'classes', classId, 'teams', teamId), {
      ...sanitizeTeamMutableFields(team),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetTeamInClass(
  classId: string,
  uid: string,
  teamNumber: number,
  currentTasks: TeamTask[],
  assignedStudents: ClassStudent[]
): Promise<TeamGroup> {
  const teamId = `team-${teamNumber}`;
  const path = `classes/${classId}/teams/${teamId}`;
  try {
    const fresh = createBlankTeam(teamNumber);
    if (assignedStudents.length > 0) {
      fresh.members = assignedStudents.slice(0, 12).map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role || 'Elemento',
      }));
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'classes', classId, 'teams', teamId), {
      ...sanitizeTeamMutableFields(fresh),
      updatedAt: serverTimestamp(),
    });

    for (const oldTask of currentTasks) {
      batch.delete(doc(db, 'classes', classId, 'teams', teamId, 'tasks', oldTask.id));
    }

    for (const task of fresh.tasks) {
      const taskId = sanitizeId(task.id, `t-${teamNumber}`);
      batch.set(doc(db, 'classes', classId, 'teams', teamId, 'tasks', taskId), {
        id: taskId,
        classId,
        teamId,
        ownerUid: uid,
        title: task.title.slice(0, 140),
        description: task.description.slice(0, 400),
        phase: task.phase,
        status: task.status,
        assignee: task.assignee.slice(0, 60),
        priority: task.priority,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return fresh;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createTaskInClass(
  classId: string,
  uid: string,
  teamNumber: number,
  task: Omit<TeamTask, 'id' | 'updatedAt'>
): Promise<TeamTask> {
  const teamId = `team-${teamNumber}`;
  const taskId = `t-${teamNumber}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const path = `classes/${classId}/teams/${teamId}/tasks/${taskId}`;
  try {
    await setDoc(doc(db, 'classes', classId, 'teams', teamId, 'tasks', taskId), {
      id: taskId,
      classId,
      teamId,
      ownerUid: uid,
      title: (task.title.trim() || 'Nova tarefa').slice(0, 140),
      description: task.description.trim().slice(0, 400),
      phase: task.phase,
      status: task.status,
      assignee: (task.assignee.trim() || 'Toda a equipa').slice(0, 60),
      priority: task.priority,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ...task,
      id: taskId,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTaskInClass(
  classId: string,
  teamNumber: number,
  taskId: string,
  fullTask: TeamTask
): Promise<void> {
  const teamId = `team-${teamNumber}`;
  const path = `classes/${classId}/teams/${teamId}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'classes', classId, 'teams', teamId, 'tasks', taskId), {
      title: (fullTask.title.trim() || 'Tarefa').slice(0, 140),
      description: fullTask.description.trim().slice(0, 400),
      phase: fullTask.phase,
      status: fullTask.status,
      assignee: (fullTask.assignee.trim() || 'Toda a equipa').slice(0, 60),
      priority: fullTask.priority,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTaskInClass(
  classId: string,
  teamNumber: number,
  taskId: string
): Promise<void> {
  const teamId = `team-${teamNumber}`;
  const path = `classes/${classId}/teams/${teamId}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'classes', classId, 'teams', teamId, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function buildMembersByTeam(
  students: ClassStudent[],
  teams: TeamGroup[]
): Map<number, TeamMember[]> {
  const map = new Map<number, TeamMember[]>();
  for (let n = 1; n <= 5; n++) {
    const teamStudents = students
      .filter((s) => s.teamNumber === n)
      .slice(0, 12)
      .map((s) => ({
        id: s.id,
        name: s.name.slice(0, 100),
        role: (s.role || 'Elemento').slice(0, 40),
      }));

    if (teamStudents.length > 0) {
      map.set(n, teamStudents);
    } else if (students.length > 0) {
      // Once the teacher manages real students in this class, teams with 0 students show 0 real members
      map.set(n, []);
    } else {
      const existing = teams.find((t) => t.id === n)?.members ?? [];
      map.set(n, existing);
    }
  }
  return map;
}

export async function importStudentsFromExcelBatch(params: {
  classId: string;
  uid: string;
  drafts: ExcelStudentDraft[];
  existingStudents: ClassStudent[];
  replaceExisting: boolean;
  teams: TeamGroup[];
}): Promise<{ students: ClassStudent[]; updatedTeams: TeamGroup[] }> {
  const path = `classes/${params.classId}/students`;
  try {
    const batch = writeBatch(db);
    const nowStamp = Date.now();

    if (params.replaceExisting) {
      for (const oldStudent of params.existingStudents) {
        batch.delete(doc(db, 'classes', params.classId, 'students', oldStudent.id));
      }
    }

    const createdStudents: ClassStudent[] = params.drafts.slice(0, 200).map((d, idx) => {
      const id = `stu-${nowStamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      const clean: ClassStudent = {
        id,
        classId: params.classId,
        ownerUid: params.uid,
        name: d.name.trim().slice(0, 100),
        studentNumber: d.studentNumber.trim().slice(0, 30),
        teamNumber: d.teamNumber,
        role: d.role.trim().slice(0, 40),
        notes: d.notes.trim().slice(0, 300),
        importSource: 'excel',
      };
      batch.set(doc(db, 'classes', params.classId, 'students', id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return clean;
    });

    const combinedStudents = params.replaceExisting
      ? createdStudents
      : [...params.existingStudents, ...createdStudents].slice(0, 200);

    batch.update(doc(db, 'classes', params.classId), {
      studentCount: combinedStudents.length,
      updatedAt: serverTimestamp(),
    });

    const membersByTeam = buildMembersByTeam(combinedStudents, params.teams);
    const updatedTeams = params.teams.map((t) => {
      const nextMembers = membersByTeam.get(t.id) ?? t.members;
      const updated = { ...t, members: nextMembers };
      batch.update(doc(db, 'classes', params.classId, 'teams', `team-${t.id}`), {
        members: nextMembers,
        updatedAt: serverTimestamp(),
      });
      return updated;
    });

    await batch.commit();
    return {
      students: combinedStudents.sort((a, b) => a.name.localeCompare(b.name, 'pt')),
      updatedTeams,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSingleStudentAndSyncTeams(params: {
  classId: string;
  uid: string;
  student: Omit<ClassStudent, 'id' | 'classId' | 'ownerUid'> & { id?: string };
  existingStudents: ClassStudent[];
  teams: TeamGroup[];
}): Promise<{ students: ClassStudent[]; updatedTeams: TeamGroup[] }> {
  const isNew = !params.student.id;
  const studentId =
    params.student.id || `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `classes/${params.classId}/students/${studentId}`;
  try {
    const clean: ClassStudent = {
      id: studentId,
      classId: params.classId,
      ownerUid: params.uid,
      name: params.student.name.trim().slice(0, 100),
      studentNumber: params.student.studentNumber.trim().slice(0, 30),
      teamNumber: params.student.teamNumber,
      role: params.student.role.trim().slice(0, 40),
      notes: params.student.notes.trim().slice(0, 300),
      importSource: params.student.importSource,
    };

    const batch = writeBatch(db);
    const ref = doc(db, 'classes', params.classId, 'students', studentId);

    if (isNew) {
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        name: clean.name,
        studentNumber: clean.studentNumber,
        teamNumber: clean.teamNumber,
        role: clean.role,
        notes: clean.notes,
        importSource: clean.importSource,
        updatedAt: serverTimestamp(),
      });
    }

    const nextStudents = isNew
      ? [...params.existingStudents, clean]
      : params.existingStudents.map((s) => (s.id === clean.id ? clean : s));

    batch.update(doc(db, 'classes', params.classId), {
      studentCount: nextStudents.length,
      updatedAt: serverTimestamp(),
    });

    const membersByTeam = buildMembersByTeam(nextStudents, params.teams);
    const updatedTeams = params.teams.map((t) => {
      const nextMembers = membersByTeam.get(t.id) ?? t.members;
      batch.update(doc(db, 'classes', params.classId, 'teams', `team-${t.id}`), {
        members: nextMembers,
        updatedAt: serverTimestamp(),
      });
      return { ...t, members: nextMembers };
    });

    await batch.commit();
    return {
      students: nextStudents.sort((a, b) => a.name.localeCompare(b.name, 'pt')),
      updatedTeams,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStudentAndSyncTeams(params: {
  classId: string;
  studentId: string;
  existingStudents: ClassStudent[];
  teams: TeamGroup[];
}): Promise<{ students: ClassStudent[]; updatedTeams: TeamGroup[] }> {
  const path = `classes/${params.classId}/students/${params.studentId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'classes', params.classId, 'students', params.studentId));

    const nextStudents = params.existingStudents.filter((s) => s.id !== params.studentId);

    batch.update(doc(db, 'classes', params.classId), {
      studentCount: nextStudents.length,
      updatedAt: serverTimestamp(),
    });

    const membersByTeam = buildMembersByTeam(nextStudents, params.teams);
    const updatedTeams = params.teams.map((t) => {
      const nextMembers = membersByTeam.get(t.id) ?? t.members;
      batch.update(doc(db, 'classes', params.classId, 'teams', `team-${t.id}`), {
        members: nextMembers,
        updatedAt: serverTimestamp(),
      });
      return { ...t, members: nextMembers };
    });

    await batch.commit();
    return { students: nextStudents, updatedTeams };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveReportInClass(
  classId: string,
  uid: string,
  report: ClassroomAIReport
): Promise<void> {
  const path = `classes/${classId}/reports/latest`;
  try {
    const ref = doc(db, 'classes', classId, 'reports', 'latest');
    const existingSnap = await getDoc(ref);
    const payload = {
      generatedAt: String(report.generatedAt || new Date().toISOString()).slice(0, 64),
      classOverview: String(report.classOverview || '').slice(0, 2000),
      classPriorityAction: String(report.classPriorityAction || '').slice(0, 1000),
      collaborationHighlight: String(report.collaborationHighlight || '').slice(0, 1000),
      teams: (report.teams || []).slice(0, 5),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id: 'latest',
        classId,
        ownerUid: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
