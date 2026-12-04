import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  App as McpApp,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import {
  Building2,
  MessageSquare,
  Play,
  Plus,
  Rocket,
  RotateCw,
  Trash2,
  Users,
  CheckSquare,
} from 'lucide-react';
import { Office3DCanvas, type CameraFocus } from './Office3DCanvas.js';
import type {
  AgentActionState,
  AgentMember,
  AgentRoleType,
  Department,
  OfficeState,
  SnackType,
  StationType,
} from '../server/types.js';

const ROLE_PRESETS: Record<
  AgentRoleType,
  { title: string; color: string; station: StationType; model: string }
> = {
  lead: { title: 'Tech Lead', color: '#378ADD', station: 'review', model: 'claude-sonnet-4' },
  dev: { title: 'Developer', color: '#1D9E75', station: 'code', model: 'claude-sonnet-4' },
  design: { title: 'UI/UX Designer', color: '#D85A30', station: 'design', model: 'gemini-2.5-pro' },
  tester: { title: 'QA Tester', color: '#BA7517', station: 'test', model: 'claude-haiku' },
  devops: { title: 'DevOps', color: '#8B5CF6', station: 'deploy', model: 'claude-sonnet-4' },
  custom: { title: 'Specialist', color: '#EC4899', station: 'desk', model: 'gemini-2.5-pro' },
};

const STATION_OPTIONS: { value: StationType; label: string }[] = [
  { value: 'code', label: 'Code Station' },
  { value: 'design', label: 'Design Station' },
  { value: 'test', label: 'Test Station' },
  { value: 'review', label: 'Lead / Review' },
  { value: 'deploy', label: 'Deploy Pad' },
  { value: 'desk', label: 'Desk' },
  { value: 'meeting', label: 'Meeting Table' },
];

export const RootApp: React.FC = () => {
  const mcpRef = useRef<McpApp | null>(null);
  const [connected, setConnected] = useState(false);
  const [canMessageHost, setCanMessageHost] = useState(false);
  const [state, setState] = useState<OfficeState | null>(null);
  const [tab, setTab] = useState<'org' | 'chat' | 'tasks'>('org');
  const [autoRotate, setAutoRotate] = useState(true);
  const [cameraFocus, setCameraFocus] = useState<CameraFocus>('overview');
  const [promptInput, setPromptInput] = useState('');
  const [showAddRole, setShowAddRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleType, setNewRoleType] = useState<AgentRoleType>('dev');
  const [newRoleStation, setNewRoleStation] = useState<StationType>('code');
  const [newRoleModel, setNewRoleModel] = useState('claude-sonnet-4');
  const [showAddDept, setShowAddDept] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');
  const [useAntigravityChat, setUseAntigravityChat] = useState(true);
  const simTimersRef = useRef<number[]>([]);

  const clearSimTimers = () => {
    simTimersRef.current.forEach((id) => window.clearTimeout(id));
    simTimersRef.current = [];
  };

  useEffect(() => {
    const app = new McpApp({ name: 'Agent Office 3D', version: '1.0.0' }, {});
    mcpRef.current = app;

    app.ontoolresult = (result) => {
      if (result?.structuredContent) {
        setState(result.structuredContent as unknown as OfficeState);
      }
    };

    app.onhostcontextchanged = (ctx) => {
      if (ctx.theme) applyDocumentTheme(ctx.theme);
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    };

    app
      .connect()
      .then(async () => {
        setConnected(true);
        const ctx = app.getHostContext();
        if (ctx?.theme) applyDocumentTheme(ctx.theme);
        if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
        const caps = app.getHostCapabilities();
        setCanMessageHost(Boolean((caps as Record<string, unknown> | undefined)?.message));

        try {
          const res = await app.callServerTool({ name: 'app_get_state', arguments: {} });
          if (res?.structuredContent) {
            setState(res.structuredContent as unknown as OfficeState);
          }
        } catch {
          // Wait for ontoolresult
        }
      })
      .catch(() => {
        setConnected(false);
      });

    return () => {
      clearSimTimers();
    };
  }, []);

  // Poll live state periodically when connected
  useEffect(() => {
    if (!connected) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await mcpRef.current?.callServerTool({
          name: 'app_get_state',
          arguments: {},
        });
        if (res?.structuredContent) {
          setState(res.structuredContent as unknown as OfficeState);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [connected]);

  const activeDept = useMemo(() => {
    if (!state) return null;
    return (
      state.departments.find((d) => d.id === state.activeDepartmentId) ||
      state.departments[0] ||
      null
    );
  }, [state]);

  const saveOrg = useCallback(
    async (departments: Department[], activeDepartmentId: string) => {
      setState((prev) => (prev ? { ...prev, departments, activeDepartmentId } : prev));
      if (!mcpRef.current) return;
      const res = await mcpRef.current.callServerTool({
        name: 'app_save_org',
        arguments: { departments, activeDepartmentId },
      });
      if (res?.structuredContent) {
        setState(res.structuredContent as unknown as OfficeState);
      }
    },
    [],
  );

  const handleSelectDept = (deptId: string) => {
    if (!state) return;
    saveOrg(state.departments, deptId);
  };

  const handleAddDepartment = () => {
    if (!state || !newDeptName.trim()) return;
    const id = `dept-${Date.now()}`;
    const nextDept: Department = {
      id,
      name: newDeptName.trim(),
      description: 'Phòng ban tuỳ chỉnh',
      budgetMonthlyUsd: 150,
      members: [
        {
          id: `agent-${Date.now()}-lead`,
          name: 'Lead',
          role: 'lead',
          title: 'Team Lead',
          color: ROLE_PRESETS.lead.color,
          model: 'claude-sonnet-4',
          station: 'review',
          state: 'idle',
          currentAction: 'Sẵn sàng điều phối',
          speech: null,
          reportsTo: null,
        },
      ],
    };
    saveOrg([...state.departments, nextDept], id);
    setNewDeptName('');
    setShowAddDept(false);
  };

  const handleAddRole = () => {
    if (!state || !activeDept || !newRoleName.trim()) return;
    const preset = ROLE_PRESETS[newRoleType];
    const lead = activeDept.members.find((m) => m.role === 'lead');
    const newMember: AgentMember = {
      id: `agent-${Date.now()}`,
      name: newRoleName.trim(),
      role: newRoleType,
      title: preset.title,
      color: preset.color,
      model: newRoleModel || preset.model,
      station: newRoleStation || preset.station,
      state: 'idle',
      currentAction: 'Sẵn sàng nhận việc',
      speech: null,
      reportsTo: newRoleType === 'lead' ? null : lead?.id || null,
    };
    const nextDepts = state.departments.map((d) =>
      d.id === activeDept.id ? { ...d, members: [...d.members, newMember] } : d,
    );
    saveOrg(nextDepts, activeDept.id);
    setNewRoleName('');
    setShowAddRole(false);
  };

  const handleDeleteRole = (memberId: string) => {
    if (!state || !activeDept) return;
    const nextDepts = state.departments.map((d) =>
      d.id === activeDept.id
        ? { ...d, members: d.members.filter((m) => m.id !== memberId) }
        : d,
    );
    saveOrg(nextDepts, activeDept.id);
  };

  const setAllMembersState = async (
    nextState: AgentActionState,
    actionText: string,
    snackOrder?: SnackType,
  ) => {
    if (!activeDept || !mcpRef.current) return;
    const res = await mcpRef.current.callServerTool({
      name: 'app_step_run',
      arguments: {
        members: activeDept.members.map((m) => ({
          id: m.id,
          state: nextState,
          currentAction: actionText,
          speech: null,
          ...(snackOrder ? { snackOrder } : {}),
        })),
      },
    });
    if (res?.structuredContent) {
      setState(res.structuredContent as unknown as OfficeState);
    }
  };

  const handleOrderAtCounter = async (snack: SnackType, targetMemberId?: string) => {
    if (!activeDept || !mcpRef.current) return;
    const labels: Record<SnackType, string> = {
      coffee: 'Cà phê sữa đá ☕',
      milktea: 'Trà sữa trân châu 🧋',
      cake: 'Bánh ngọt Tiramisu 🍰',
      combo: 'Combo Trà sữa + Bánh 🧋🍰',
    };
    const targets = targetMemberId
      ? activeDept.members.filter((m) => m.id === targetMemberId)
      : activeDept.members;

    // Step 1: Walk to the Cafe & Bubble Tea Counter to order!
    const orderRes = await mcpRef.current.callServerTool({
      name: 'app_step_run',
      arguments: {
        members: targets.map((m) => ({
          id: m.id,
          state: 'ordering',
          currentAction: `Đang order ${labels[snack]} tại quầy`,
          speech: `Cho mình 1 ${labels[snack]} nha!`,
          snackOrder: snack,
        })),
        addMessage: {
          senderId: targets[0]?.id || 'team',
          senderName: targetMemberId ? targets[0]?.name || 'Member' : activeDept.name,
          senderRole: 'Order Quầy',
          senderColor: '#f59e0b',
          text: `Đã tới quầy order ${labels[snack]}!`,
          phase: 'output',
        },
      },
    });
    if (orderRes?.structuredContent) {
      setState(orderRes.structuredContent as unknown as OfficeState);
    }

    // Step 2: Receive drink/cake & sit back in Lounge to enjoy!
    simTimersRef.current.push(
      window.setTimeout(async () => {
        const enjoyRes = await mcpRef.current?.callServerTool({
          name: 'app_step_run',
          arguments: {
            members: targets.map((m) => ({
              id: m.id,
              state: 'done',
              currentAction: `Đang thưởng thức ${labels[snack]}`,
              speech: `Ngon quá! ${labels[snack]}`,
              snackOrder: snack,
            })),
          },
        });
        if (enjoyRes?.structuredContent) {
          setState(enjoyRes.structuredContent as unknown as OfficeState);
        }
      }, 2800),
    );
  };

  const handleLaunchAgentTeams = async () => {
    if (!mcpRef.current) return;
    await mcpRef.current.callServerTool({
      name: 'app_launch_agent_teams',
      arguments: {},
    });
  };

  const handleRunPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = promptInput.trim();
    if (!prompt || !activeDept || !mcpRef.current) return;

    clearSimTimers();
    setPromptInput('');
    setTab('chat');

    // 1. Start run on server (syncs to agent-teams-ai if running + sets everyone to preparing)
    const startRes = await mcpRef.current.callServerTool({
      name: 'app_start_run',
      arguments: {
        prompt,
        departmentId: activeDept.id,
        syncAgentTeams: true,
      },
    });
    if (startRes?.structuredContent) {
      setState(startRes.structuredContent as unknown as OfficeState);
    }

    // 2. If inside Antigravity Side Pane and user enabled Antigravity orchestration, send prompt to Antigravity
    if (canMessageHost && useAntigravityChat) {
      const rolesSummary = activeDept.members.map((m) => `${m.name} (${m.title})`).join(', ');
      mcpRef.current
        .sendMessage({
          role: 'user',
          content: [
            {
              type: 'text',
              text: `[Agent Office 3D - ${activeDept.name}] Yêu cầu mới: "${prompt}".\nHãy điều phối các thành viên [${rolesSummary}] thảo luận và thực hiện qua agent-teams-mcp (hoặc subagents), đồng thời gọi tool \`update_office_state\` để cập nhật trạng thái (discussing -> running/sitting -> done) và tin nhắn thảo luận lên màn hình 3D đến khi ra output cuối cùng.`,
            },
          ],
        })
        .catch(() => {
          // Ignore if host declines message
        });
    }

    // 3. Visual lifecycle choreography (preparing -> discussing -> running/sitting -> done)
    //    If agent-teams-ai or Antigravity updates via update_office_state, those override naturally.
    const members = activeDept.members;
    const lead = members.find((m) => m.role === 'lead') || members[0];
    const others = members.filter((m) => m.id !== lead?.id);

    // T+1.8s: Gather at Central Meeting Table to discuss
    simTimersRef.current.push(
      window.setTimeout(async () => {
        const res = await mcpRef.current?.callServerTool({
          name: 'app_step_run',
          arguments: {
            runStatus: 'discussing',
            members: members.map((m) => ({
              id: m.id,
              state: 'discussing',
              currentAction: 'Đang họp bàn tròn',
              speech: m.id === lead?.id ? 'Mọi người họp nhanh phân tích yêu cầu!' : 'Đã rõ, đang tới bàn họp!',
            })),
            addMessage: lead
              ? {
                  senderId: lead.id,
                  senderName: lead.name,
                  senderRole: lead.title,
                  senderColor: lead.color,
                  text: `Đã nhận đề bài: "${prompt}". Team mình thống nhất kiến trúc và chia việc nhé!`,
                  phase: 'discussing',
                }
              : undefined,
          },
        });
        if (res?.structuredContent) setState(res.structuredContent as unknown as OfficeState);
      }, 1800),
    );

    // T+4.5s: Teammate responds in meeting
    if (others[0]) {
      const firstOther = others[0];
      simTimersRef.current.push(
        window.setTimeout(async () => {
          const res = await mcpRef.current?.callServerTool({
            name: 'app_step_run',
            arguments: {
              members: members.map((m) => ({
                id: m.id,
                state: 'discussing',
                currentAction: 'Đang thảo luận giải pháp',
                speech:
                  m.id === firstOther.id
                    ? `Phần ${firstOther.title} mình sẽ lo ngay!`
                    : null,
              })),
              addMessage: {
                senderId: firstOther.id,
                senderName: firstOther.name,
                senderRole: firstOther.title,
                senderColor: firstOther.color,
                text: `Ok ${lead?.name || 'Lead'}, mình sẽ phụ trách phần ${firstOther.title} và phối hợp với các bạn.`,
                phase: 'discussing',
              },
            },
          });
          if (res?.structuredContent) setState(res.structuredContent as unknown as OfficeState);
        }, 4500),
      );
    }

    // T+7.5s: Working phase (everyone sits at their desk typing & working!)
    simTimersRef.current.push(
      window.setTimeout(async () => {
        const res = await mcpRef.current?.callServerTool({
          name: 'app_step_run',
          arguments: {
            runStatus: 'working',
            members: members.map((m) => ({
              id: m.id,
              state: 'sitting',
              currentAction: `Đang ngồi bàn làm việc (${m.station})`,
              speech: `Đang xử lý phần ${m.title}...`,
            })),
            taskUpdates: members.map((m) => ({
              assigneeId: m.id,
              status: 'in_progress',
            })),
          },
        });
        if (res?.structuredContent) setState(res.structuredContent as unknown as OfficeState);
      }, 7500),
    );

    // T+13s: Review / QA handoff (still sitting at desks)
    const tester = members.find((m) => m.role === 'tester') || others[others.length - 1];
    if (tester) {
      simTimersRef.current.push(
        window.setTimeout(async () => {
          const res = await mcpRef.current?.callServerTool({
            name: 'app_step_run',
            arguments: {
              members: members.map((m) => ({
                id: m.id,
                state: 'sitting',
                currentAction: m.id === tester.id ? 'Đang ngồi chạy QA & Verify' : 'Đang hoàn thiện phần việc',
                speech: m.id === tester.id ? 'Đang kiểm thử toàn bộ luồng!' : null,
              })),
              addMessage: {
                senderId: tester.id,
                senderName: tester.name,
                senderRole: tester.title,
                senderColor: tester.color,
                text: 'Đã kiểm tra các case chính, đang đồng bộ kết quả với Lead.',
                phase: 'working',
              },
              taskUpdates: members.map((m) => ({
                assigneeId: m.id,
                status: 'review',
              })),
            },
          });
          if (res?.structuredContent) setState(res.structuredContent as unknown as OfficeState);
        }, 13000),
      );
    }

    // T+17s: Done -> Coffee, cake & rest at the lounge!
    if (!(canMessageHost && useAntigravityChat)) {
      simTimersRef.current.push(
        window.setTimeout(async () => {
          const res = await mcpRef.current?.callServerTool({
            name: 'app_step_run',
            arguments: {
              runStatus: 'done',
              outputSummary: `Hoàn thành xử lý "${prompt}" bởi ${activeDept.name} (${members.length} thành viên).`,
              members: members.map((m) => ({
                id: m.id,
                state: 'done',
                currentAction: 'Đang uống cà phê, ăn bánh nghỉ ngơi ☕🍰',
                speech: 'Xong việc! Làm ly cà phê & miếng bánh nào ☕🍰',
              })),
              addMessage: lead
                ? {
                    senderId: lead.id,
                    senderName: lead.name,
                    senderRole: lead.title,
                    senderColor: lead.color,
                    text: `Team đã hoàn thành "${prompt}". Mọi người nghỉ ngơi uống cà phê ăn bánh nhé!`,
                    phase: 'output',
                  }
                : undefined,
              taskUpdates: members.map((m) => ({
                assigneeId: m.id,
                status: 'done',
              })),
            },
          });
          if (res?.structuredContent) setState(res.structuredContent as unknown as OfficeState);
        }, 17000),
      );
    }
  };

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <Building2 size={16} color="#38bdf8" />
            <span>Agent Office 3D</span>
          </div>

          {state && (
            <select
              className="select"
              style={{ width: 'auto', minWidth: 160 }}
              value={state.activeDepartmentId}
              onChange={(e) => handleSelectDept(e.target.value)}
            >
              {state.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.members.length})
                </option>
              ))}
            </select>
          )}

          <button className="btn btn-sm" onClick={() => setShowAddDept((v) => !v)}>
            <Plus size={12} /> Phòng ban
          </button>
        </div>

        <div className="topbar-right">
          <span className={`pill ${state?.agentTeamsStatus.connected ? 'ok' : 'warn'}`}>
            <span className="dot" />
            agent-teams-ai:{' '}
            {state?.agentTeamsStatus.connected
              ? `Connected (${state.agentTeamsStatus.teamsCount} teams)`
              : 'Standby'}
          </span>

          {!state?.agentTeamsStatus.connected && (
            <button className="btn btn-sm" onClick={handleLaunchAgentTeams}>
              <Rocket size={12} /> Mở agent-teams-ai
            </button>
          )}

          <button
            className="btn btn-sm"
            onClick={() => setAutoRotate((r) => !r)}
            title="Bật/tắt xoay camera"
          >
            <RotateCw size={12} /> {autoRotate ? 'Auto Orbit' : 'Manual'}
          </button>

          <div style={{ display: 'flex', gap: 3 }}>
            <button
              className={`btn btn-sm ${cameraFocus === 'overview' ? 'btn-primary' : ''}`}
              onClick={() => setCameraFocus('overview')}
            >
              2 Tầng
            </button>
            <button
              className={`btn btn-sm ${cameraFocus === 'floor1' ? 'btn-primary' : ''}`}
              onClick={() => setCameraFocus('floor1')}
            >
              Tầng 1 (Quầy)
            </button>
            <button
              className={`btn btn-sm ${cameraFocus === 'floor2' ? 'btn-primary' : ''}`}
              onClick={() => setCameraFocus('floor2')}
            >
              Tầng 2 (Làm việc)
            </button>
          </div>
        </div>
      </header>

      {showAddDept && (
        <div
          style={{
            padding: '8px 12px',
            background: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <input
            className="input"
            style={{ maxWidth: 260 }}
            placeholder="Tên phòng ban mới (vd: Phòng Marketing, Mobile IT...)"
            value={newDeptName}
            onChange={(e) => setNewDeptName(e.target.value)}
          />
          <button className="btn btn-primary btn-sm" onClick={handleAddDepartment}>
            Tạo phòng ban
          </button>
          <button className="btn btn-sm" onClick={() => setShowAddDept(false)}>
            Huỷ
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="main-area">
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <Office3DCanvas
            members={activeDept?.members || []}
            autoRotate={autoRotate}
            cameraFocus={cameraFocus}
            onSelectMember={() => setTab('org')}
          />

          {/* Quick 3D Action HUD */}
          <div className="hud-controls">
            <div className="hud-box">
              <div style={{ fontWeight: 700, marginBottom: 5 }}>
                {activeDept?.name || 'Loading...'}
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-sm"
                  onClick={() => setAllMembersState('preparing', 'Đang chuẩn bị...')}
                >
                  Chuẩn bị
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => setAllMembersState('discussing', 'Đang họp bàn tròn')}
                >
                  Họp bàn tròn
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => setAllMembersState('sitting', 'Đang ngồi bàn làm việc')}
                >
                  Ngồi làm việc
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => setAllMembersState('idle', 'Sẵn sàng')}
                >
                  Nghỉ tại chỗ
                </button>
              </div>
              <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 4, color: '#fbbf24' }}>
                🧋 Quầy Order Cafe & Bánh (Cả team)
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                <button className="btn btn-sm" onClick={() => handleOrderAtCounter('coffee')}>
                  ☕ Cà phê
                </button>
                <button className="btn btn-sm" onClick={() => handleOrderAtCounter('milktea')}>
                  🧋 Trà sữa
                </button>
                <button className="btn btn-sm" onClick={() => handleOrderAtCounter('cake')}>
                  🍰 Bánh ngọt
                </button>
                <button className="btn btn-sm" onClick={() => handleOrderAtCounter('combo')}>
                  🧋🍰 Combo
                </button>
              </div>
            </div>

            {state?.activeRun && (
              <div className="hud-box" style={{ maxWidth: 320 }}>
                <div style={{ fontWeight: 700, color: '#38bdf8' }}>
                  Run: {state.activeRun.status.toUpperCase()}
                </div>
                <div style={{ opacity: 0.85, marginTop: 2 }}>{state.activeRun.prompt}</div>
                {state.activeRun.outputSummary && (
                  <div style={{ marginTop: 4, color: '#34d399' }}>
                    {state.activeRun.outputSummary}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Drawer: Org Chart / Discussion / Tasks */}
        <aside className="side-drawer">
          <div className="tabs">
            <button
              className={`tab-btn ${tab === 'org' ? 'active' : ''}`}
              onClick={() => setTab('org')}
            >
              <Users size={12} style={{ marginRight: 4, verticalAlign: '-2px' }} />
              Phòng ban
            </button>
            <button
              className={`tab-btn ${tab === 'chat' ? 'active' : ''}`}
              onClick={() => setTab('chat')}
            >
              <MessageSquare size={12} style={{ marginRight: 4, verticalAlign: '-2px' }} />
              Thảo luận ({state?.messages.length || 0})
            </button>
            <button
              className={`tab-btn ${tab === 'tasks' ? 'active' : ''}`}
              onClick={() => setTab('tasks')}
            >
              <CheckSquare size={12} style={{ marginRight: 4, verticalAlign: '-2px' }} />
              Tasks ({state?.tasks.length || 0})
            </button>
          </div>

          <div className="drawer-body">
            {tab === 'org' && activeDept && (
              <>
                <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 12 }}>{activeDept.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--fg-muted)' }}>
                      Budget: ${activeDept.budgetMonthlyUsd}/mo · {activeDept.members.length} roles
                    </div>
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowAddRole((v) => !v)}
                  >
                    <Plus size={12} /> Thêm Role
                  </button>
                </div>

                {showAddRole && (
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <input
                      className="input"
                      placeholder="Tên thành viên (vd: Nam Backend)"
                      value={newRoleName}
                      onChange={(e) => setNewRoleName(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select
                        className="select"
                        value={newRoleType}
                        onChange={(e) => {
                          const r = e.target.value as AgentRoleType;
                          setNewRoleType(r);
                          setNewRoleStation(ROLE_PRESETS[r].station);
                          setNewRoleModel(ROLE_PRESETS[r].model);
                        }}
                      >
                        <option value="lead">Lead</option>
                        <option value="dev">Dev</option>
                        <option value="design">Design</option>
                        <option value="tester">Tester</option>
                        <option value="devops">DevOps</option>
                        <option value="custom">Custom</option>
                      </select>
                      <select
                        className="select"
                        value={newRoleStation}
                        onChange={(e) => setNewRoleStation(e.target.value as StationType)}
                      >
                        {STATION_OPTIONS.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      className="input"
                      placeholder="Model (vd: claude-sonnet-4, gemini-2.5-pro)"
                      value={newRoleModel}
                      onChange={(e) => setNewRoleModel(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-primary btn-sm" onClick={handleAddRole}>
                        Lưu Role
                      </button>
                      <button className="btn btn-sm" onClick={() => setShowAddRole(false)}>
                        Huỷ
                      </button>
                    </div>
                  </div>
                )}

                {activeDept.members.map((m) => (
                  <div key={m.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          className="dot"
                          style={{ background: m.color, width: 9, height: 9 }}
                        />
                        <span style={{ fontWeight: 700, fontSize: 12 }}>{m.name}</span>
                        <span className="pill" style={{ padding: '1px 6px', fontSize: 10 }}>
                          {m.title}
                        </span>
                      </div>
                      <button
                        className="btn btn-sm"
                        onClick={() => handleDeleteRole(m.id)}
                        title="Xoá role"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--fg-muted)', marginTop: 4 }}>
                      Model: <code>{m.model}</code> · Trạm: <b>{m.station}</b> ·{' '}
                      <span style={{ color: '#38bdf8' }}>{m.state}</span>
                    </div>
                    <div style={{ fontSize: 11, marginTop: 3, opacity: 0.9 }}>{m.currentAction}</div>
                    <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                      <button
                        className="btn btn-sm"
                        title="Order cà phê cho thành viên này"
                        onClick={() => handleOrderAtCounter('coffee', m.id)}
                      >
                        ☕
                      </button>
                      <button
                        className="btn btn-sm"
                        title="Order trà sữa cho thành viên này"
                        onClick={() => handleOrderAtCounter('milktea', m.id)}
                      >
                        🧋
                      </button>
                      <button
                        className="btn btn-sm"
                        title="Order bánh ngọt cho thành viên này"
                        onClick={() => handleOrderAtCounter('cake', m.id)}
                      >
                        🍰
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}

            {tab === 'chat' && (
              <>
                {(!state || state.messages.length === 0) && (
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)', textAlign: 'center', marginTop: 20 }}>
                    Nhập prompt bên dưới để team bắt đầu chuẩn bị, họp bàn tròn và thực hiện!
                  </div>
                )}
                {state?.messages.map((msg) => (
                  <div key={msg.id} className="msg-item">
                    <div className="msg-head">
                      <span style={{ fontWeight: 700, color: msg.senderColor }}>
                        {msg.senderName} · {msg.senderRole}
                      </span>
                      <span style={{ fontSize: 10, color: 'var(--fg-muted)' }}>{msg.phase}</span>
                    </div>
                    <div>{msg.text}</div>
                  </div>
                ))}
              </>
            )}

            {tab === 'tasks' && (
              <>
                {(!state || state.tasks.length === 0) && (
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)', textAlign: 'center', marginTop: 20 }}>
                    Chưa có task nào. Hãy giao việc qua thanh Prompt bên dưới.
                  </div>
                )}
                {state?.tasks.map((t) => (
                  <div key={t.id} className="card">
                    <div style={{ fontWeight: 600, fontSize: 12 }}>{t.title}</div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginTop: 5,
                        fontSize: 11,
                        color: 'var(--fg-muted)',
                      }}
                    >
                      <span>Assignee: {t.assigneeName}</span>
                      <span className="pill" style={{ padding: '1px 6px', fontSize: 10 }}>
                        {t.status}
                      </span>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Prompt Bar */}
      <form className="prompt-bar" onSubmit={handleRunPrompt}>
        <input
          className="prompt-input"
          placeholder="Gõ prompt giao việc cho phòng ban (vd: Thiết kế & code màn hình Dashboard mới)..."
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
        />
        {canMessageHost && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={useAntigravityChat}
              onChange={(e) => setUseAntigravityChat(e.target.checked)}
            />
            Chạy qua Antigravity
          </label>
        )}
        <button type="submit" className="btn btn-primary" disabled={!promptInput.trim()}>
          <Play size={13} /> Chạy Team
        </button>
      </form>
    </div>
  );
};
