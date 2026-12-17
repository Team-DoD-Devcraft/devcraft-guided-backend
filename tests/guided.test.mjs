import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import request from 'supertest';
import { validateCodeWithAST } from '../src/services/astValidationService.ts';
import { guidedRouter } from '../src/routes/guidedRoutes.ts';

test('validateCodeWithAST reports syntax error for malformed code', () => {
  const result = validateCodeWithAST('const x = ;', []);
  assert.equal(result.astPassed, false);
  assert.deepEqual(result.failedRuleIds, ['syntax-error']);
  assert.equal(result.diagnostics[0]?.severity, 'error');
});

test('validateCodeWithAST verifies CallExpression rule matches', () => {
  const result = validateCodeWithAST(
    "import mongoose from 'mongoose'; export default mongoose.model('Task', {});",
    [
      {
        ruleId: 'mongoose-model',
        targetNodeType: 'CallExpression',
        requiredProperties: { calleeObject: 'mongoose', calleeProperty: 'model' },
        errorMessage: 'Must call mongoose.model',
      },
    ]
  );
  assert.equal(result.astPassed, true);
  assert.deepEqual(result.failedRuleIds, []);
});

test('protected guided endpoints reject unauthenticated requests with 401', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/guided', guidedRouter);

  const res = await request(app).get('/api/guided/progress');
  assert.equal(res.status, 401);
});
