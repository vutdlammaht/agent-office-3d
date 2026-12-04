import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import type { AgentTeamsStatus, Department, DiscussionMessage, TaskItem } from './types.js';

const require = createRequire(import.meta.url);
const AGENT_TEAMS_REPO = '/Users/lammatech/StudioProjects/agent-teams-ai';
const CONTROLLER_PATH = path.join(AGENT_TEAMS_REPO, 'agent-teams-controller/src/index.js');

function getTeamControlBaseUrl(): string | null {
  const envUrl = process.env.CLAUDE_TEAM_CONTROL_URL?.trim();
  if (envUrl) return envUrl;
  const statePath = path.join(os.homedir(), '.claude', 'team-control-api.json');
  try {
    if (!fs.existsSync(statePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    if (parsed && typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()) {
      return parsed.baseUrl.trim();
    }
  } catch {
    return null;
  }
  return null;
}

function getController(teamName = 'default') {
  if (!fs.existsSync(CONTROLLER_PATH)) return null;
  const mod = require(CONTROLLER_PATH);
  const createController = mod.createController || mod.default?.createController;
  if (typeof createController !== 'function') return null;
  return createController({
    teamName,
    allowUserMessageSender: true,
  });
}

export async function getAgentTeamsStatus(): Promise<AgentTeamsStatus> {
  const baseUrl = getTeamControlBaseUrl();
  if (!baseUrl) {
    return {
      connected: false,
      teamsCount: 0,
      teams: [],
    };
  }
  try {
    const ctrl = getController('default');
    if (!ctrl) {
      return {
        connected: true,
        baseUrl,
        teamsCount: 0,
        teams: [],
        error: 'agent-teams-controller not found',
      };
    }
    const listRes = await ctrl.teamList();
    const rawTeams = Array.isArray(listRes?.teams) ? listRes.teams : [];
    const teams = rawTeams.map((t: { name?: string }) => String(t.name || '')).filter(Boolean);
    return {
      connected: true,
      baseUrl,
      teamsCount: teams.length,
      teams,
    };
  } catch (err) {
    return {
      connected: false,
      baseUrl,
      teamsCount: 0,
      teams: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function slugifyTeamName(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'office-team'
  );
}

export async function syncDepartmentAndStartTeam(
  department: Department,
  prompt: string,
): Promise<{ synced: boolean; teamName?: string; error?: string }> {
  const baseUrl = getTeamControlBaseUrl();
  if (!baseUrl) {
    return { synced: false, error: 'agent-teams-ai desktop runtime is not running' };
  }
  const ctrl = getController('default');
  if (!ctrl) {
    return { synced: false, error: 'agent-teams-controller unavailable' };
  }

  const teamName = slugifyTeamName(department.name);
  try {
    const listRes = await ctrl.teamList();
    const existing = Array.isArray(listRes?.teams)
      ? listRes.teams.find((t: { name?: string }) => t.name === teamName)
      : null;

    const lead = department.members.find((m) => m.role === 'lead') || department.members[0];

    if (!existing) {
      await ctrl.teamCreate({
        name: teamName,
        description: department.description || department.name,
        leadName: lead?.name || 'Lead',
        members: department.members.map((m) => ({
          name: m.name,
          role: m.title,
          instructions: m.instructions || `Act as ${m.title}`,
        })),
      });
    }

    const teamCtrl = getController(teamName);
    if (teamCtrl) {
      // Create task in agent-teams-ai kanban
      await teamCtrl.taskCreate({
        subject: prompt.slice(0, 80),
        description: prompt,
        owner: lead?.name,
      });

      // Launch team if not running
      try {
        await teamCtrl.teamLaunch({
          teamName,
          prompt,
        });
      } catch {
        // Team may already be running; send direct message to lead
        if (lead) {
          await teamCtrl.messageSend({
            recipient: lead.name,
            content: prompt,
            sender: 'Boss',
          });
        }
      }
    }

    return { synced: true, teamName };
  } catch (err) {
    return {
      synced: false,
      teamName,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pullTeamUpdates(
  teamName: string,
  department: Department,
): Promise<{ tasks: TaskItem[]; messages: DiscussionMessage[] }> {
  const baseUrl = getTeamControlBaseUrl();
  if (!baseUrl) return { tasks: [], messages: [] };
  const teamCtrl = getController(teamName);
  if (!teamCtrl) return { tasks: [], messages: [] };

  const tasks: TaskItem[] = [];
  const messages: DiscussionMessage[] = [];

  try {
    const taskRes = await teamCtrl.taskList({});
    const rawTasks = Array.isArray(taskRes?.tasks) ? taskRes.tasks : [];
    for (const t of rawTasks.slice(0, 20)) {
      const member = department.members.find(
        (m) => m.name.toLowerCase() === String(t.owner || '').toLowerCase(),
      );
      const rawStatus = String(t.status || 'pending').toLowerCase();
      const status: TaskItem['status'] =
        rawStatus === 'completed' || rawStatus === 'done'
          ? 'done'
          : rawStatus === 'in_progress'
            ? 'in_progress'
            : rawStatus === 'review'
              ? 'review'
              : 'todo';
      tasks.push({
        id: String(t.id || Math.random()),
        title: String(t.subject || t.title || 'Task'),
        assigneeId: member?.id || department.members[0]?.id || 'lead',
        assigneeName: String(t.owner || member?.name || 'Team'),
        status,
      });
    }
  } catch {
    // Ignore partial polling failures
  }

  try {
    const chatRes = await teamCtrl.groupChatList({});
    const chats = Array.isArray(chatRes?.chats) ? chatRes.chats : [];
    for (const chat of chats.slice(0, 2)) {
      const msgs = Array.isArray(chat.messages) ? chat.messages : [];
      for (const m of msgs.slice(-10)) {
        const senderName = String(m.sender || m.from || 'Agent');
        const member = department.members.find(
          (mem) => mem.name.toLowerCase() === senderName.toLowerCase(),
        );
        messages.push({
          id: String(m.id || `${chat.id}-${m.timestamp || Date.now()}`),
          timestamp: Number(m.timestamp) || Date.now(),
          senderId: member?.id || 'external',
          senderName,
          senderRole: member?.title || 'Agent',
          senderColor: member?.color || '#38BDF8',
          text: String(m.content || m.text || ''),
          phase: 'discussing',
        });
      }
    }
  } catch {
    // Ignore group chat polling failures
  }

  return { tasks, messages };
}

export function launchAgentTeamsDesktop(): { started: boolean; message: string } {
  if (!fs.existsSync(AGENT_TEAMS_REPO)) {
    return { started: false, message: `Repo not found at ${AGENT_TEAMS_REPO}` };
  }
  const child = spawn('pnpm', ['dev'], {
    cwd: AGENT_TEAMS_REPO,
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  return { started: true, message: 'Launching agent-teams-ai desktop app...' };
}
