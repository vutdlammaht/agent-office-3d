import fs from 'node:fs';
import path from 'node:path';
import type { Department, OfficeState } from './types.js';

export function createDefaultDepartments(): Department[] {
  return [
    {
      id: 'dept-it',
      name: 'Phòng IT & Engineering',
      description: 'Đội ngũ phát triển phần mềm: Lead điều phối, Dev code, Design UI/UX, Tester QA.',
      budgetMonthlyUsd: 250,
      members: [
        {
          id: 'agent-lead',
          name: 'Minh Lead',
          role: 'lead',
          title: 'Tech Lead',
          color: '#378ADD',
          model: 'claude-sonnet-4',
          station: 'review',
          state: 'idle',
          currentAction: 'Sẵn sàng điều phối',
          speech: null,
          reportsTo: null,
          instructions: 'Phân tích yêu cầu, chia task cho Dev/Design/Tester và review output cuối cùng.',
        },
        {
          id: 'agent-dev',
          name: 'Tuấn Dev',
          role: 'dev',
          title: 'Fullstack Dev',
          color: '#1D9E75',
          model: 'claude-sonnet-4',
          station: 'code',
          state: 'idle',
          currentAction: 'Đang chờ task code',
          speech: null,
          reportsTo: 'agent-lead',
          instructions: 'Thiết kế kiến trúc, viết code sạch và tối ưu hiệu năng.',
        },
        {
          id: 'agent-design',
          name: 'Linh Design',
          role: 'design',
          title: 'UI/UX Designer',
          color: '#D85A30',
          model: 'gemini-2.5-pro',
          station: 'design',
          state: 'idle',
          currentAction: 'Đang chờ brief UI/UX',
          speech: null,
          reportsTo: 'agent-lead',
          instructions: 'Thiết kế trải nghiệm người dùng, layout, màu sắc và component trực quan.',
        },
        {
          id: 'agent-tester',
          name: 'Huy Tester',
          role: 'tester',
          title: 'QA Engineer',
          color: '#BA7517',
          model: 'claude-haiku',
          station: 'test',
          state: 'idle',
          currentAction: 'Sẵn sàng kiểm thử',
          speech: null,
          reportsTo: 'agent-lead',
          instructions: 'Kiểm tra edge case, viết test và xác nhận chất lượng trước khi deploy.',
        },
      ],
    },
    {
      id: 'dept-product',
      name: 'Phòng Product & Growth',
      description: 'Nghiên cứu thị trường, lập kế hoạch sản phẩm và tối ưu tăng trưởng.',
      budgetMonthlyUsd: 120,
      members: [
        {
          id: 'agent-pm',
          name: 'An PM',
          role: 'lead',
          title: 'Product Manager',
          color: '#8B5CF6',
          model: 'gemini-2.5-pro',
          station: 'meeting',
          state: 'idle',
          currentAction: 'Sẵn sàng lên roadmap',
          speech: null,
          reportsTo: null,
          instructions: 'Xác định bài toán người dùng, viết spec và ưu tiên backlog.',
        },
        {
          id: 'agent-growth',
          name: 'Vy Growth',
          role: 'custom',
          title: 'Growth Analyst',
          color: '#EC4899',
          model: 'claude-sonnet-4',
          station: 'desk',
          state: 'idle',
          currentAction: 'Chờ dữ liệu phân tích',
          speech: null,
          reportsTo: 'agent-pm',
          instructions: 'Phân tích số liệu và đề xuất chiến lược tăng trưởng.',
        },
      ],
    },
  ];
}

export class OfficeStore {
  private readonly filePath: string;
  private state: OfficeState;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'office-state.json');
    this.state = this.load();
  }

  private load(): OfficeState {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<OfficeState>;
        if (Array.isArray(parsed.departments) && parsed.departments.length > 0) {
          return {
            departments: parsed.departments,
            activeDepartmentId: parsed.activeDepartmentId || parsed.departments[0].id,
            activeRun: parsed.activeRun ?? null,
            messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-80) : [],
            tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
            agentTeamsStatus: { connected: false, teamsCount: 0, teams: [] },
          };
        }
      }
    } catch {
      // Fallback to default state on corrupt file
    }

    const defaults = createDefaultDepartments();
    const initial: OfficeState = {
      departments: defaults,
      activeDepartmentId: defaults[0].id,
      activeRun: null,
      messages: [],
      tasks: [],
      agentTeamsStatus: { connected: false, teamsCount: 0, teams: [] },
    };
    this.save(initial);
    return initial;
  }

  private save(next: OfficeState): void {
    this.state = next;
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  getState(): OfficeState {
    return this.state;
  }

  update(mutator: (draft: OfficeState) => void): OfficeState {
    const copy: OfficeState = JSON.parse(JSON.stringify(this.state));
    mutator(copy);
    if (copy.messages.length > 100) {
      copy.messages = copy.messages.slice(-100);
    }
    this.save(copy);
    return copy;
  }
}
