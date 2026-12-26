import { Router } from 'express';
import { z } from 'zod';
import { getEnvConfig } from '../config/env';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { GuidedProject } from '../models/GuidedProject';
import { ProjectStep } from '../models/ProjectStep';
import { UserProjectProgress } from '../models/UserProjectProgress';
import { UserStepAttempt } from '../models/UserStepAttempt';
import {
  UserPreferences,
  type DailyGoalMinutes,
  type EditorTabSize,
  type SidebarPreference,
} from '../models/UserPreferences';
import { validateCodeWithAST } from '../services/astValidationService';
import { runInSandbox } from '../services/jestSandboxRunner';
import { getPersonalizedMeme, recordMemeReaction } from '../services/memeService';

export const guidedRouter = Router();

function getReqUser(req: AuthenticatedRequest) {
  if (!req.user) {
    throw new Error('Authenticated user missing on request');
  }
  return req.user;
}

async function dispatchXpIfConfigured(payload: {
  userId: string;
  sourceEventId: string;
  amount: number;
}) {
  const { xpServiceUrl, xpServiceToken } = getEnvConfig();
  if (!xpServiceUrl) return;

  const eventBody = {
    userId: payload.userId,
    producer: 'workspace',
    sourceType: 'workspace',
    sourceEventId: payload.sourceEventId,
    amount: payload.amount,
    awardedAt: new Date().toISOString(),
  };

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Idempotency-Key': payload.sourceEventId,
    };
    if (xpServiceToken) {
      headers.Authorization = `Bearer ${xpServiceToken}`;
    }

    await fetch(xpServiceUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(eventBody),
    });
  } catch {
    // Non-blocking: XP is already persisted in UserProjectProgress
  }
}

// GET /api/guided/projects
guidedRouter.get('/projects', async (req, res) => {
  const { q, difficulty, tech, type } = req.query as Record<string, string | undefined>;
  const filter: Record<string, unknown> = {};

  if (difficulty && difficulty !== 'All') filter.difficulty = difficulty;
  if (type && type !== 'All') filter.type = type;
  if (tech && tech !== 'All') filter.technologies = tech;
  if (q?.trim()) {
    const regex = new RegExp(q.trim(), 'i');
    filter.$or = [{ title: regex }, { description: regex }, { technologies: regex }];
  }

  const projects = await GuidedProject.find(filter).sort({ popularity: -1 }).lean();
  res.json({ data: projects });
});

// GET /api/guided/projects/:projectId
guidedRouter.get('/projects/:projectId', async (req, res) => {
  const project = await GuidedProject.findOne({ slug: req.params.projectId }).lean();
  if (!project) {
    res.status(404).json({ error: 'Guided project not found' });
    return;
  }

  const steps = await ProjectStep.find({ projectSlug: project.slug })
    .sort({ stepNumber: 1 })
    .select('-conceptCheck.correctOptionId')
    .lean();

  res.json({ data: { ...project, steps } });
});

// GET /api/guided/progress — All project progress for the authenticated user
guidedRouter.get('/progress', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = getReqUser(req).userId;
  const rows = await UserProjectProgress.find({ userId })
    .select('projectSlug currentStepIndex completedSteps clearedConceptChecks totalXpEarned status lastActiveTimestamp')
    .lean();
  res.json({ data: rows });
});

// GET /api/guided/projects/:projectId/progress
guidedRouter.get('/projects/:projectId/progress', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = getReqUser(req).userId;
  const projectSlug = String(req.params.projectId);

  const progress = await UserProjectProgress.findOneAndUpdate(
    { userId, projectSlug },
    { $setOnInsert: { userId, projectSlug, currentStepIndex: 0, completedSteps: [], clearedConceptChecks: [] } },
    { upsert: true, new: true }
  ).lean();

  res.json({ data: progress });
});

// PUT /api/guided/projects/:projectId/buffers
guidedRouter.put('/projects/:projectId/buffers', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = getReqUser(req).userId;
  const projectSlug = String(req.params.projectId);
  const { fileBuffers, currentStepIndex } = req.body as {
    fileBuffers?: Record<string, string>;
    currentStepIndex?: number;
  };

  const updateFields: Record<string, unknown> = {
    lastActiveTimestamp: new Date(),
  };
  if (fileBuffers !== undefined) {
    updateFields.fileBuffers = fileBuffers;
  }
  if (typeof currentStepIndex === 'number' && currentStepIndex >= 0) {
    updateFields.currentStepIndex = currentStepIndex;
  }

  await UserProjectProgress.findOneAndUpdate(
    { userId, projectSlug },
    {
      $set: updateFields,
      $setOnInsert: { userId, projectSlug },
    },
    { upsert: true, new: true }
  );

  res.json({ data: { saved: true } });
});

// POST /api/guided/steps/:stepId/concept-check
guidedRouter.post('/steps/:stepId/concept-check', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = getReqUser(req).userId;
  const { projectId, selectedOptionId } = req.body as {
    projectId: string;
    selectedOptionId: string;
  };

  const step = await ProjectStep.findOne({ stepId: req.params.stepId }).lean();
  if (!step || !step.conceptCheck) {
    res.status(404).json({ error: 'Concept checkpoint not found' });
    return;
  }

  const passed = step.conceptCheck.correctOptionId === selectedOptionId;
  let xpAwarded = 0;

  if (passed) {
    const progress = await UserProjectProgress.findOne({ userId, projectSlug: projectId });
    const alreadyCleared = progress?.clearedConceptChecks.includes(step.stepId);
    if (!alreadyCleared) {
      xpAwarded = 10;
      await UserProjectProgress.findOneAndUpdate(
        { userId, projectSlug: projectId },
        {
          $addToSet: { clearedConceptChecks: step.stepId },
          $inc: { totalXpEarned: xpAwarded },
          $set: { lastActiveTimestamp: new Date() },
        },
        { upsert: true }
      );
      await dispatchXpIfConfigured({
        userId,
        sourceEventId: `ws-concept-${projectId}-${step.stepId}`,
        amount: xpAwarded,
      });
    }
  }

  res.json({ data: { passed, xpAwarded, explanation: step.conceptCheck.explanation } });
});

// POST /api/guided/steps/:stepId/validate
guidedRouter.post('/steps/:stepId/validate', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = getReqUser(req).userId;
  const { projectId, fileName, code } = req.body as {
    projectId: string;
    fileName: string;
    code: string;
  };

  const step = await ProjectStep.findOne({ stepId: req.params.stepId }).lean();
  if (!step) {
    res.status(404).json({ error: 'Project step not found' });
    return;
  }

  // Stage 1: AST Static Analysis
  const astResult = validateCodeWithAST(code, step.astRules || []);

  if (!astResult.astPassed) {
    await UserStepAttempt.create({
      userId,
      projectSlug: projectId,
      stepId: step.stepId,
      fileName,
      submittedCode: code,
      passStatus: false,
      astPassed: false,
      testsPassed: false,
      failedRuleIds: astResult.failedRuleIds,
      executionTimeMs: 0,
    });

    const testResults = step.unitTests.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      passed: false,
      errorHint: t.errorHint,
    }));

    res.json({
      data: {
        passed: false,
        astPassed: false,
        testsPassed: false,
        failedRuleIds: astResult.failedRuleIds,
        diagnostics: astResult.diagnostics,
        testResults,
        logs: [
          `✗ Stage 1 AST Check Failed (${fileName}): ${astResult.diagnostics.map((d) => d.message).join(' | ')}`,
        ],
        xpAwarded: 0,
        executionTimeMs: 0,
      },
    });
    return;
  }

  // Stage 2: Isolated Node vm Sandbox
  const sandboxResult = runInSandbox(code, step.unitTests || []);
  const passed = astResult.astPassed && sandboxResult.testsPassed;
  const failedRuleIds = sandboxResult.testResults.filter((r) => !r.passed).map((r) => r.id);

  let xpAwarded = 0;
  if (passed) {
    const existing = await UserProjectProgress.findOne({ userId, projectSlug: projectId });
    const alreadyCompleted = existing?.completedSteps.includes(step.stepId);
    xpAwarded = alreadyCompleted ? 0 : step.xpReward;

    await UserProjectProgress.findOneAndUpdate(
      { userId, projectSlug: projectId },
      {
        $addToSet: { completedSteps: step.stepId },
        $inc: { totalXpEarned: xpAwarded },
        $set: { lastActiveTimestamp: new Date() },
      },
      { upsert: true }
    );

    if (xpAwarded > 0) {
      await dispatchXpIfConfigured({
        userId,
        sourceEventId: `ws-step-${projectId}-${step.stepId}`,
        amount: xpAwarded,
      });
    }
  }

  await UserStepAttempt.create({
    userId,
    projectSlug: projectId,
    stepId: step.stepId,
    fileName,
    submittedCode: code,
    passStatus: passed,
    astPassed: true,
    testsPassed: sandboxResult.testsPassed,
    failedRuleIds,
    executionTimeMs: sandboxResult.executionTimeMs,
  });

  res.json({
    data: {
      passed,
      astPassed: true,
      testsPassed: sandboxResult.testsPassed,
      failedRuleIds,
      diagnostics: [],
      testResults: sandboxResult.testResults,
      logs: sandboxResult.logs,
      previewPayload: sandboxResult.previewPayload,
      xpAwarded,
      executionTimeMs: sandboxResult.executionTimeMs,
    },
  });
});

// POST /api/guided/memes/contextual
guidedRouter.post('/memes/contextual', requireAuth, async (req: AuthenticatedRequest, res) => {
  const meme = await getPersonalizedMeme(getReqUser(req), req.body);
  if (!meme) {
    res.status(404).json({ error: 'No memes available' });
    return;
  }
  res.json({ data: meme });
});

// POST /api/guided/memes/:memeId/react
guidedRouter.post('/memes/:memeId/react', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { reaction, projectId, stepId, triggerReason } = req.body as {
    reaction: 'dismiss' | 'snooze' | 'upvote';
    projectId: string;
    stepId: string;
    triggerReason: 'consecutive_failures' | 'fatigue_timer';
  };

  const result = await recordMemeReaction(
    getReqUser(req).userId,
    String(req.params.memeId),
    reaction,
    {
      projectId,
      stepId,
      triggerReason,
    }
  );
  res.json({ data: result });
});

interface PreferencesPayload {
  editor?: Partial<{
    fontSize: number;
    tabSize: EditorTabSize;
    wordWrap: boolean;
    lineNumbers: boolean;
    minimap: boolean;
    autoSave: boolean;
    antiBoredomBreaks: boolean;
  }>;
  notifications?: Partial<{
    validationToasts: boolean;
    conceptCheckReminders: boolean;
    mentorReplyAlerts: boolean;
    streakReminders: boolean;
    weeklyDigest: boolean;
  }>;
  learning?: Partial<{
    dailyGoalMinutes: DailyGoalMinutes;
    weeklyXpTarget: number;
  }>;
  appearance?: Partial<{
    sidebarDefault: SidebarPreference;
  }>;
  profile?: Partial<{
    displayName: string;
    title: string;
    skills: string[];
  }>;
}

const ALLOWED_DAILY_GOALS: DailyGoalMinutes[] = [15, 30, 45, 60, 90];

function normalizePreferences(raw?: PreferencesPayload | null) {
  const fontSizeRaw = Number(raw?.editor?.fontSize);
  const fontSize = Number.isFinite(fontSizeRaw)
    ? Math.min(20, Math.max(12, Math.round(fontSizeRaw)))
    : 13;

  const tabSize: EditorTabSize = raw?.editor?.tabSize === 4 ? 4 : 2;

  const goalRaw = raw?.learning?.dailyGoalMinutes;
  const dailyGoalMinutes: DailyGoalMinutes =
    typeof goalRaw === 'number' && ALLOWED_DAILY_GOALS.includes(goalRaw)
      ? goalRaw
      : 30;

  const xpRaw = Number(raw?.learning?.weeklyXpTarget);
  const weeklyXpTarget = Number.isFinite(xpRaw)
    ? Math.min(5000, Math.max(100, Math.round(xpRaw / 50) * 50))
    : 500;

  const sidebarDefault: SidebarPreference =
    raw?.appearance?.sidebarDefault === 'collapsed' ? 'collapsed' : 'expanded';

  const skills = Array.isArray(raw?.profile?.skills)
    ? raw.profile.skills
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12)
        .map((s) => s.slice(0, 40))
    : [];

  const displayName =
    typeof raw?.profile?.displayName === 'string' && raw.profile.displayName.trim()
      ? raw.profile.displayName.trim().slice(0, 120)
      : undefined;

  const title =
    typeof raw?.profile?.title === 'string' && raw.profile.title.trim()
      ? raw.profile.title.trim().slice(0, 120)
      : undefined;

  return {
    editor: {
      fontSize,
      tabSize,
      wordWrap: typeof raw?.editor?.wordWrap === 'boolean' ? raw.editor.wordWrap : true,
      lineNumbers: typeof raw?.editor?.lineNumbers === 'boolean' ? raw.editor.lineNumbers : true,
      minimap: typeof raw?.editor?.minimap === 'boolean' ? raw.editor.minimap : false,
      autoSave: typeof raw?.editor?.autoSave === 'boolean' ? raw.editor.autoSave : true,
      antiBoredomBreaks:
        typeof raw?.editor?.antiBoredomBreaks === 'boolean'
          ? raw.editor.antiBoredomBreaks
          : true,
    },
    notifications: {
      validationToasts:
        typeof raw?.notifications?.validationToasts === 'boolean'
          ? raw.notifications.validationToasts
          : true,
      conceptCheckReminders:
        typeof raw?.notifications?.conceptCheckReminders === 'boolean'
          ? raw.notifications.conceptCheckReminders
          : true,
      mentorReplyAlerts:
        typeof raw?.notifications?.mentorReplyAlerts === 'boolean'
          ? raw.notifications.mentorReplyAlerts
          : true,
      streakReminders:
        typeof raw?.notifications?.streakReminders === 'boolean'
          ? raw.notifications.streakReminders
          : true,
      weeklyDigest:
        typeof raw?.notifications?.weeklyDigest === 'boolean'
          ? raw.notifications.weeklyDigest
          : false,
    },
    learning: {
      dailyGoalMinutes,
      weeklyXpTarget,
    },
    appearance: {
      sidebarDefault,
    },
    profile: {
      displayName,
      title,
      skills,
    },
  };
}

// GET /api/guided/preferences — Fetch user settings/preferences from MongoDB
guidedRouter.get('/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = getReqUser(req).userId;
    const existing = await UserPreferences.findOne({ userId }).lean();
    res.json({
      data: {
        ...normalizePreferences(existing),
        updatedAt: existing?.updatedAt ?? null,
      },
    });
  } catch (err) {
    console.error('Failed to fetch user preferences:', err);
    res.status(500).json({ error: 'Failed to fetch user preferences' });
  }
});

const preferencesSchema = z.object({
  editor: z
    .object({
      fontSize: z.number().finite().optional(),
      tabSize: z.union([z.literal(2), z.literal(4)]).optional(),
      wordWrap: z.boolean().optional(),
      lineNumbers: z.boolean().optional(),
      minimap: z.boolean().optional(),
      autoSave: z.boolean().optional(),
      antiBoredomBreaks: z.boolean().optional(),
    })
    .strict()
    .optional(),
  notifications: z
    .object({
      validationToasts: z.boolean().optional(),
      conceptCheckReminders: z.boolean().optional(),
      mentorReplyAlerts: z.boolean().optional(),
      streakReminders: z.boolean().optional(),
      weeklyDigest: z.boolean().optional(),
    })
    .strict()
    .optional(),
  learning: z
    .object({
      dailyGoalMinutes: z
        .union([z.literal(15), z.literal(30), z.literal(45), z.literal(60), z.literal(90)])
        .optional(),
      weeklyXpTarget: z.number().finite().optional(),
    })
    .strict()
    .optional(),
  appearance: z
    .object({
      sidebarDefault: z.enum(['expanded', 'collapsed']).optional(),
    })
    .strict()
    .optional(),
  profile: z
    .object({
      displayName: z.string().max(120).optional(),
      title: z.string().max(120).optional(),
      skills: z.array(z.string().max(40)).max(12).optional(),
    })
    .strict()
    .optional(),
});

// PUT /api/guided/preferences — Upsert user settings/preferences in MongoDB
guidedRouter.put(
  '/preferences',
  requireAuth,
  validateBody(preferencesSchema),
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = getReqUser(req).userId;
      const body = (req.body || {}) as PreferencesPayload;
      const normalized = normalizePreferences(body);

      const setFields: Record<string, unknown> = {};
      const onInsertFields: Record<string, unknown> = { userId };

      if (body.editor !== undefined) setFields.editor = normalized.editor;
      else onInsertFields.editor = normalized.editor;

      if (body.notifications !== undefined) setFields.notifications = normalized.notifications;
      else onInsertFields.notifications = normalized.notifications;

      if (body.learning !== undefined) setFields.learning = normalized.learning;
      else onInsertFields.learning = normalized.learning;

      if (body.appearance !== undefined) setFields.appearance = normalized.appearance;
      else onInsertFields.appearance = normalized.appearance;

      if (body.profile !== undefined) setFields.profile = normalized.profile;
      else onInsertFields.profile = normalized.profile;

      const updateDoc: Record<string, unknown> = { $setOnInsert: onInsertFields };
      if (Object.keys(setFields).length > 0) {
        updateDoc.$set = setFields;
      }

      const updated = await UserPreferences.findOneAndUpdate({ userId }, updateDoc, {
        upsert: true,
        new: true,
      }).lean();

      res.json({
        data: {
          ...normalizePreferences(updated),
          updatedAt: updated?.updatedAt ?? new Date(),
        },
      });
    } catch (err) {
      console.error('Failed to save user preferences:', err);
      res.status(500).json({ error: 'Failed to save user preferences' });
    }
  }
);
