import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const templateService = vi.hoisted(() => ({
  createTemplate: vi.fn(),
  getTemplates: vi.fn(),
  getActiveTemplate: vi.fn(),
  setActiveTemplate: vi.fn(),
  updateTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
}));

vi.mock('../services/combatTemplateService', () => templateService);
vi.mock('../services/skillPointService', () => ({ getUnlockedActions: vi.fn(async () => ['cleave']) }));
vi.mock('../middleware/auth', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.player = { playerId: 'player-1', username: 'Tester' } as express.Request['player'];
    next();
  },
}));

import { errorHandler } from '../middleware/errorHandler';
import { templatesRouter } from './templates';

const app = express();
app.use(express.json());
app.use('/templates', templatesRouter);
app.use(errorHandler);

const slots = [{ sortOrder: 0, actionId: 'light_attack' }];
const counter = { actionId: 'counter', condition: { type: 'physical_announced', threshold: 20 } };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /templates', () => {
  it('passes on the aims and the reactions', async () => {
    templateService.createTemplate.mockResolvedValue({ id: 'template-1' });
    const aimedSlots = [{ ...slots[0], aim: 'strongest' }];
    const reactions = [counter, { actionId: 'cleave', condition: { type: 'enemies_at_least', threshold: 3 }, aim: 'announcing' }];

    await request(app).post('/templates').send({ name: 'Clever', slots: aimedSlots, reactions }).expect(201);

    expect(templateService.createTemplate).toHaveBeenCalledWith('player-1', 'Clever', aimedSlots, ['cleave'], reactions);
  });

  it.each([
    ['a question about the enemies in a step', { slots: [{ ...slots[0], condition: counter.condition, thenActionId: 'counter' }] }],
    ['a question about the enemies without a number', { reactions: [{ actionId: 'counter', condition: { type: 'target_hp_below' } }] }],
    ['a reaction without a condition', { reactions: [{ actionId: 'counter' }] }],
    ['a sixth reaction', { reactions: Array(6).fill(counter) }],
    ['an unknown aim', { slots: [{ ...slots[0], aim: 'nobody' }] }],
  ])('refuses %s', async (_, body) => {
    await request(app).post('/templates').send({ name: 'Bad', slots, ...body }).expect(400);
    expect(templateService.createTemplate).not.toHaveBeenCalled();
  });
});

describe('PATCH /templates/:id', () => {
  it('leaves the reactions alone if the request does not mention them', async () => {
    templateService.updateTemplate.mockResolvedValue({ id: 'template-1' });

    await request(app).patch('/templates/template-1').send({ slots }).expect(200);

    expect(templateService.updateTemplate).toHaveBeenCalledWith('player-1', 'template-1', undefined, slots, ['cleave'], undefined);
  });
});

describe('GET /templates/active', () => {
  it('answers with the steps and the reactions apart', async () => {
    const step = { id: 'slot-1', sortOrder: 0, actionId: 'light_attack' };
    const reaction = { id: 'reaction-1', sortOrder: 0, ...counter, isReaction: true };
    templateService.getActiveTemplate.mockResolvedValue([reaction, step]);

    const { body } = await request(app).get('/templates/active').expect(200);

    expect(body).toEqual({ slots: [step], reactions: [reaction] });
  });
});
