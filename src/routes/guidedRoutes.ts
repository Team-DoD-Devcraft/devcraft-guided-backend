import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { GuidedProject } from '../models/GuidedProject';
import { ProjectStep } from '../models/ProjectStep';
import { UserProjectProgress } from '../models/UserProjectProgress';
import { UserStepAttempt } from '../models/UserStepAttempt';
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
  sourceType: string;
  sourceEventId: string;
  amount: number;
}) {
  const xpUrl = process.env.XP_SERVICE_URL;
  if (!xpUrl) return;
  try {
    await fetch(xpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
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
        sourceType: 'CONCEPT_CHECK',
        sourceEventId: `${projectId}:${step.stepId}`,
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
        sourceType: 'GUIDED_STEP',
        sourceEventId: `${projectId}:${step.stepId}`,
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
