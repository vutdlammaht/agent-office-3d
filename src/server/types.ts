export type AgentRoleType = 'lead' | 'dev' | 'design' | 'tester' | 'devops' | 'custom';

export type StationType = 'desk' | 'code' | 'design' | 'test' | 'review' | 'deploy' | 'meeting';

export type AgentActionState =
  | 'idle'
  | 'preparing'
  | 'discussing'
  | 'running'
  | 'sitting'
  | 'ordering'
  | 'done';

export type SnackType = 'coffee' | 'milktea' | 'cake' | 'combo';

export interface AgentMember {
  id: string;
  name: string;
  role: AgentRoleType;
  title: string;
  color: string;
  model: string;
  station: StationType;
  state: AgentActionState;
  currentAction: string;
  speech: string | null;
  snackOrder?: SnackType;
  reportsTo: string | null;
  instructions?: string;
}

export interface Department {
  id: string;
  name: string;
  description: string;
  budgetMonthlyUsd: number;
  members: AgentMember[];
}

export interface DiscussionMessage {
  id: string;
  timestamp: number;
  senderId: string;
  senderName: string;
  senderRole: string;
  senderColor: string;
  text: string;
  phase: 'preparing' | 'discussing' | 'working' | 'output';
}

export interface TaskItem {
  id: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
  status: 'todo' | 'in_progress' | 'review' | 'done';
}

export interface ActiveRun {
  id: string;
  prompt: string;
  status: 'idle' | 'preparing' | 'discussing' | 'working' | 'done';
  startedAt: number;
  outputSummary?: string;
  syncedTeamName?: string;
}

export interface AgentTeamsStatus {
  connected: boolean;
  baseUrl?: string;
  teamsCount: number;
  teams: string[];
  activeTeamName?: string;
  error?: string;
}

export interface OfficeState {
  departments: Department[];
  activeDepartmentId: string;
  activeRun: ActiveRun | null;
  messages: DiscussionMessage[];
  tasks: TaskItem[];
  agentTeamsStatus: AgentTeamsStatus;
}
