import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { OfficeStore } from './store.js';
import {
  getAgentTeamsStatus,
  launchAgentTeamsDesktop,
  pullTeamUpdates,
  syncDepartmentAndStartTeam,
} from './agentTeamsBridge.js';
import type { AgentActionState, Department, OfficeState } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://agent-office-3d/app.html';

function parseDataDir(): string {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--data_dir=')) {
      const val = arg.slice('--data_dir='.length).trim();
      if (val && !val.includes('${')) return val;
    }
  }
  return path.join(os.homedir(), '.gemini', 'config', 'plugins', 'agent-office-3d', 'data');
}

function loadAppHtml(): string {
  const overridePath = process.env.AGENT_OFFICE_APP_HTML?.trim();
  const candidates = [
    overridePath,
    path.resolve(__dirname, 'index.html'),
    path.resolve(__dirname, '../dist/index.html'),
  ].filter((p): p is string => Boolean(p));

  for (const file of candidates) {
    if (fs.existsSync(file)) {
      return fs.readFileSync(file, 'utf8');
    }
  }
  return '<!doctype html><html><body><h1>Agent Office 3D</h1><p>UI bundle not built yet. Run pnpm build.</p></body></html>';
}

const store = new OfficeStore(parseDataDir());

async function getEnrichedState(): Promise<OfficeState> {
  const status = await getAgentTeamsStatus();
  const current = store.getState();

  if (status.connected && current.activeRun?.syncedTeamName) {
    const dept =
      current.departments.find((d) => d.id === current.activeDepartmentId) ||
      current.departments[0];
    if (dept) {
      const updates = await pullTeamUpdates(current.activeRun.syncedTeamName, dept);
      if (updates.tasks.length > 0 || updates.messages.length > 0) {
        const next = store.update((draft) => {
          draft.agentTeamsStatus = status;
          if (updates.tasks.length > 0) {
            draft.tasks = updates.tasks;
          }
          if (updates.messages.length > 0) {
            const existingIds = new Set(draft.messages.map((m) => m.id));
            for (const msg of updates.messages) {
              if (!existingIds.has(msg.id)) {
                draft.messages.push(msg);
              }
            }
          }
        });
        return next;
      }
    }
  }

  return {
    ...current,
    agentTeamsStatus: status,
  };
}

const server = new McpServer({
  name: 'agent-office-3d',
  version: '1.0.0',
});

server.registerResource(
  'agent-office-app',
  APP_URI,
  {
    description: '3D Agent Office & Paperclip Department Control Plane UI',
    mimeType: 'text/html;profile=mcp-app',
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: loadAppHtml(),
      },
    ],
  }),
);

server.registerTool(
  'open_agent_office',
  {
    title: 'Agent Office 3D',
    description:
      'Open the 3D Agent Office & Paperclip-style Department Control Plane connected to agent-teams-ai.',
    inputSchema: {
      departmentId: z.string().optional().describe('Optional department ID to focus'),
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Agent Office 3D' },
          { type: 'global', title: 'Agent Office 3D' },
        ],
      },
    },
  },
  async ({ departmentId }) => {
    if (departmentId) {
      store.update((draft) => {
        if (draft.departments.some((d) => d.id === departmentId)) {
          draft.activeDepartmentId = departmentId;
        }
      });
    }
    const state = await getEnrichedState();
    const activeDept =
      state.departments.find((d) => d.id === state.activeDepartmentId) || state.departments[0];
    return {
      content: [
        {
          type: 'text',
          text: `Agent Office 3D opened. Active department: ${activeDept?.name || 'None'} (${activeDept?.members.length || 0} roles). agent-teams-ai: ${state.agentTeamsStatus.connected ? 'Connected' : 'Not running'}.`,
        },
      ],
      structuredContent: state as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'update_office_state',
  {
    title: 'Update 3D Agent Office State',
    description:
      'Update agent animation states (idle, preparing, discussing, running, sitting, done), speech bubbles, discussion messages, tasks, or final output in the 3D Office.',
    inputSchema: {
      runStatus: z
        .enum(['idle', 'preparing', 'discussing', 'working', 'done'])
        .optional()
        .describe('Overall run phase'),
      outputSummary: z.string().optional().describe('Final output summary when done'),
      agentUpdates: z
        .array(
          z.object({
            memberId: z.string().optional(),
            name: z.string().optional(),
            state: z.enum(['idle', 'preparing', 'discussing', 'running', 'sitting', 'ordering', 'done']),
            currentAction: z.string().optional(),
            speech: z.string().nullable().optional(),
            snackOrder: z.enum(['coffee', 'milktea', 'cake', 'combo']).optional(),
          }),
        )
        .optional(),
      message: z
        .object({
          senderName: z.string(),
          senderRole: z.string().optional(),
          text: z.string(),
          phase: z.enum(['preparing', 'discussing', 'working', 'output']).optional(),
        })
        .optional(),
    },
  },
  async ({ runStatus, outputSummary, agentUpdates, message }) => {
    const next = store.update((draft) => {
      const dept =
        draft.departments.find((d) => d.id === draft.activeDepartmentId) || draft.departments[0];

      if (runStatus && draft.activeRun) {
        draft.activeRun.status = runStatus;
        if (outputSummary) draft.activeRun.outputSummary = outputSummary;
      }

      if (dept && agentUpdates) {
        for (const upd of agentUpdates) {
          const member = dept.members.find(
            (m) =>
              (upd.memberId && m.id === upd.memberId) ||
              (upd.name && m.name.toLowerCase().includes(upd.name.toLowerCase())),
          );
          if (member) {
            member.state = upd.state as AgentActionState;
            if (upd.currentAction !== undefined) member.currentAction = upd.currentAction;
            if (upd.speech !== undefined) member.speech = upd.speech;
            if (upd.snackOrder !== undefined) member.snackOrder = upd.snackOrder;
          }
        }
      }

      if (message && dept) {
        const sender = dept.members.find((m) =>
          m.name.toLowerCase().includes(message.senderName.toLowerCase()),
        );
        draft.messages.push({
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          senderId: sender?.id || 'model',
          senderName: sender?.name || message.senderName,
          senderRole: sender?.title || message.senderRole || 'Agent',
          senderColor: sender?.color || '#38BDF8',
          text: message.text,
          phase: message.phase || 'discussing',
        });
      }
    });

    return {
      content: [{ type: 'text', text: 'Updated 3D Agent Office state.' }],
      structuredContent: next as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_get_state',
  {
    title: 'Get Office State',
    description: 'App-only tool to fetch live office state and agent-teams-ai connection status.',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const state = await getEnrichedState();
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: state as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_save_org',
  {
    title: 'Save Org Chart',
    description: 'App-only tool to save departments and roles.',
    inputSchema: {
      departments: z.array(z.any()),
      activeDepartmentId: z.string(),
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  async ({ departments, activeDepartmentId }) => {
    const next = store.update((draft) => {
      draft.departments = departments as Department[];
      draft.activeDepartmentId = activeDepartmentId;
    });
    const status = await getAgentTeamsStatus();
    return {
      content: [{ type: 'text', text: 'saved' }],
      structuredContent: { ...next, agentTeamsStatus: status } as unknown as Record<
        string,
        unknown
      >,
    };
  },
);

server.registerTool(
  'app_start_run',
  {
    title: 'Start Prompt Run',
    description: 'App-only tool to start a prompt run across the active department.',
    inputSchema: {
      prompt: z.string(),
      departmentId: z.string().optional(),
      syncAgentTeams: z.boolean().optional(),
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  async ({ prompt, departmentId, syncAgentTeams = true }) => {
    const deptId = departmentId || store.getState().activeDepartmentId;
    const dept =
      store.getState().departments.find((d) => d.id === deptId) ||
      store.getState().departments[0];

    let syncResult: { synced: boolean; teamName?: string; error?: string } = { synced: false };
    if (syncAgentTeams && dept) {
      syncResult = await syncDepartmentAndStartTeam(dept, prompt);
    }

    const runId = `run-${Date.now()}`;
    const next = store.update((draft) => {
      draft.activeDepartmentId = dept?.id || draft.activeDepartmentId;
      draft.activeRun = {
        id: runId,
        prompt,
        status: 'preparing',
        startedAt: Date.now(),
        syncedTeamName: syncResult.teamName,
      };
      draft.messages = [
        {
          id: `msg-${Date.now()}`,
          timestamp: Date.now(),
          senderId: 'boss',
          senderName: 'Boss (Bạn)',
          senderRole: 'Director',
          senderColor: '#F43F5E',
          text: prompt,
          phase: 'preparing',
        },
      ];
      if (dept) {
        draft.tasks = dept.members.map((m, idx) => ({
          id: `task-${Date.now()}-${idx}`,
          title: `${m.title}: Xử lý phần việc cho "${prompt.slice(0, 36)}..."`,
          assigneeId: m.id,
          assigneeName: m.name,
          status: 'todo',
        }));
        for (const m of dept.members) {
          m.state = 'preparing';
          m.currentAction = 'Đang chuẩn bị nhận việc...';
          m.speech = 'Đã nhận lệnh!';
        }
      }
    });

    const status = await getAgentTeamsStatus();
    return {
      content: [{ type: 'text', text: JSON.stringify(syncResult) }],
      structuredContent: {
        ...next,
        agentTeamsStatus: status,
        syncResult,
      } as unknown as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'app_step_run',
  {
    title: 'Step Prompt Run',
    description: 'App-only tool to update character states, speeches, tasks, and messages.',
    inputSchema: {
      runStatus: z.enum(['idle', 'preparing', 'discussing', 'working', 'done']).optional(),
      outputSummary: z.string().optional(),
      members: z
        .array(
          z.object({
            id: z.string(),
            state: z.enum(['idle', 'preparing', 'discussing', 'running', 'sitting', 'ordering', 'done']),
            currentAction: z.string(),
            speech: z.string().nullable(),
            snackOrder: z.enum(['coffee', 'milktea', 'cake', 'combo']).optional(),
          }),
        )
        .optional(),
      addMessage: z
        .object({
          senderId: z.string(),
          senderName: z.string(),
          senderRole: z.string(),
          senderColor: z.string(),
          text: z.string(),
          phase: z.enum(['preparing', 'discussing', 'working', 'output']),
        })
        .optional(),
      taskUpdates: z
        .array(
          z.object({
            assigneeId: z.string(),
            status: z.enum(['todo', 'in_progress', 'review', 'done']),
          }),
        )
        .optional(),
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  async ({ runStatus, outputSummary, members, addMessage, taskUpdates }) => {
    const next = store.update((draft) => {
      if (runStatus && draft.activeRun) {
        draft.activeRun.status = runStatus;
        if (outputSummary !== undefined) draft.activeRun.outputSummary = outputSummary;
      }
      const dept = draft.departments.find((d) => d.id === draft.activeDepartmentId);
      if (dept && members) {
        for (const upd of members) {
          const m = dept.members.find((x) => x.id === upd.id);
          if (m) {
            m.state = upd.state;
            m.currentAction = upd.currentAction;
            m.speech = upd.speech;
            if (upd.snackOrder !== undefined) m.snackOrder = upd.snackOrder;
          }
        }
      }
      if (addMessage) {
        draft.messages.push({
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          ...addMessage,
        });
      }
      if (taskUpdates) {
        for (const tu of taskUpdates) {
          const t = draft.tasks.find((x) => x.assigneeId === tu.assigneeId);
          if (t) t.status = tu.status;
        }
      }
    });
    const status = await getAgentTeamsStatus();
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: { ...next, agentTeamsStatus: status } as unknown as Record<
        string,
        unknown
      >,
    };
  },
);

server.registerTool(
  'app_launch_agent_teams',
  {
    title: 'Launch agent-teams-ai',
    description: 'App-only tool to launch agent-teams-ai desktop app.',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const res = launchAgentTeamsDesktop();
    return {
      content: [{ type: 'text', text: res.message }],
      structuredContent: res as unknown as Record<string, unknown>,
    };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
