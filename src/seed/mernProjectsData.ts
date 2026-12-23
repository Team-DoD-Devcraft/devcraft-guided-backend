import type { IASTValidationRule, IConceptCheckpoint, IUnitTestSpec } from '../models/ProjectStep';

export interface SeedStepInput {
  stepId: string;
  projectSlug: string;
  stepNumber: number;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  xpReward: number;
  objectives: { id: string; text: string }[];
  instructionsMarkdown: string[];
  codeSnippets: { title: string; code: string }[];
  hints: { level1: string; level2: string; solutionSnippet?: string };
  files: {
    name: string;
    path: string;
    language: string;
    initialCode: string;
    solutionCode: string;
    readOnly?: boolean;
  }[];
  defaultActiveFile: string;
  conceptCheck?: IConceptCheckpoint;
  astRules: IASTValidationRule[];
  unitTests: IUnitTestSpec[];
}

type StepBlueprint = {
  slug: string;
  stepNumber: number;
  title: string;
  subtitle: string;
  xpReward?: number;
  fileName: string;
  instructions: string[];
  hint1: string;
  hint2: string;
  initialCode: string;
  solutionCode: string;
  astRules: IASTValidationRule[];
  unitTests: IUnitTestSpec[];
  conceptCheck?: IConceptCheckpoint;
};

function makeStep(bp: StepBlueprint): SeedStepInput {
  const stepId = `${bp.slug}-step-${bp.stepNumber}`;
  return {
    stepId,
    projectSlug: bp.slug,
    stepNumber: bp.stepNumber,
    title: bp.title,
    subtitle: bp.subtitle,
    estimatedMinutes: 12,
    xpReward: bp.xpReward ?? 50,
    objectives: bp.instructions.slice(0, 3).map((text, idx) => ({
      id: `obj-${bp.stepNumber}-${idx + 1}`,
      text,
    })),
    instructionsMarkdown: bp.instructions,
    codeSnippets: [{ title: `${bp.title} Pattern`, code: bp.solutionCode }],
    hints: {
      level1: bp.hint1,
      level2: bp.hint2,
      solutionSnippet: bp.solutionCode,
    },
    defaultActiveFile: bp.fileName,
    files: [
      {
        name: bp.fileName,
        path: `/${bp.fileName}`,
        language: 'javascript',
        initialCode: bp.initialCode,
        solutionCode: bp.solutionCode,
      },
    ],
    conceptCheck: bp.conceptCheck,
    astRules: bp.astRules,
    unitTests: bp.unitTests,
  };
}

function expressSetupStep(slug: string, appLabel: string, conceptCheck?: IConceptCheckpoint): SeedStepInput {
  return makeStep({
    slug,
    stepNumber: 1,
    title: 'Express Server Setup',
    subtitle: `Initialize the Express server and JSON middleware for ${appLabel}`,
    xpReward: 50,
    fileName: 'server.js',
    instructions: [
      'Import `express` and instantiate `const app = express()`.',
      'Register `app.use(express.json())` to parse incoming JSON request bodies.',
      'Export `app` as the default export (`export default app;`).',
    ],
    hint1: 'Call `express()` instead of `null` and register `express.json()`.',
    hint2: 'Use `app.use(express.json());` before `export default app;`.',
    initialCode:
      "import express from 'express';\n\n// TODO: Initialize Express app\nconst app = null;\n\n// TODO: Register express.json() middleware\n\nexport default app;\n",
    solutionCode:
      "import express from 'express';\n\nconst app = express();\napp.use(express.json());\n\nexport default app;\n",
    conceptCheck,
    astRules: [
      {
        ruleId: `${slug}-1-ast-1`,
        targetNodeType: 'CallExpression',
        requiredProperties: { calleeName: 'express' },
        errorMessage: 'Must call express() to create the app instance.',
      },
      {
        ruleId: `${slug}-1-ast-2`,
        targetNodeType: 'CallExpression',
        requiredProperties: { calleeObject: 'app', calleeProperty: 'use' },
        errorMessage: 'Must register middleware using app.use(express.json()).',
      },
      {
        ruleId: `${slug}-1-ast-3`,
        targetNodeType: 'ExportDefaultDeclaration',
        requiredProperties: { identifierName: 'app' },
        errorMessage: 'Must export app as default (`export default app;`).',
      },
    ],
    unitTests: [
      {
        id: `${slug}-1-test-1`,
        name: 'Express App Initialized',
        description: 'Verify express() creates a valid Express instance',
        assertionScript: "expect(exported._isExpressApp).toBe(true);",
        errorHint: 'Initialize app with `express()`',
        timeoutMs: 3000,
      },
      {
        id: `${slug}-1-test-2`,
        name: 'JSON Middleware Registered',
        description: 'Verify express.json() is attached via app.use()',
        assertionScript: 'expect(exported._middlewares.length).toBeGreaterThan(0);',
        errorHint: 'Call `app.use(express.json())`',
        timeoutMs: 3000,
      },
    ],
  });
}

function mongooseSchemaStep(
  slug: string,
  stepNumber: number,
  modelName: string,
  fileName: string,
  field1: string,
  field2: string
): SeedStepInput {
  const schemaVar = `${modelName.charAt(0).toLowerCase()}${modelName.slice(1)}Schema`;
  const conceptCheck: IConceptCheckpoint = {
    question: `In Mongoose, what is the purpose of compiling ${schemaVar} with mongoose.model('${modelName}', ${schemaVar})?`,
    concept: `Mongoose Models & Schemas (${modelName})`,
    explanation: `A Mongoose schema defines the structure and validation rules for documents (${field1}, ${field2}), while mongoose.model('${modelName}', ${schemaVar}) creates a constructor/interface to query and persist documents in the MongoDB collection.`,
    options: [
      { id: 'opt-a', text: 'A. It creates a React component for rendering forms' },
      { id: 'opt-b', text: `B. It compiles the schema into a Model interface for querying and saving ${modelName} documents in MongoDB` },
      { id: 'opt-c', text: 'C. It starts an Express HTTP server listening on port 3000' },
      { id: 'opt-d', text: 'D. It encrypts all JSON responses sent to the browser' },
    ],
    correctOptionId: 'opt-b',
  };
  return makeStep({
    slug,
    stepNumber,
    title: `Mongoose ${modelName} Schema`,
    subtitle: `Define the ${modelName} schema with ${field1} and ${field2} fields`,
    xpReward: 60,
    fileName,
    instructions: [
      `Define \`${schemaVar}\` with \`${field1}\` and \`${field2}\` fields.`,
      `Compile and export the \`${modelName}\` model using \`mongoose.model('${modelName}', ${schemaVar})\`.`,
    ],
    hint1: `Include both \`${field1}\` and \`${field2}\` inside \`new mongoose.Schema({ ... })\`.`,
    hint2: `Export \`mongoose.model('${modelName}', ${schemaVar})\` as default.`,
    initialCode: `import mongoose from 'mongoose';\n\nconst ${schemaVar} = new mongoose.Schema({\n  // TODO: add ${field1} and ${field2} fields\n});\n\nexport default null;\n`,
    solutionCode: `import mongoose from 'mongoose';\n\nconst ${schemaVar} = new mongoose.Schema({\n  ${field1}: { type: String, required: true },\n  ${field2}: { type: String, default: '' },\n});\n\nexport default mongoose.model('${modelName}', ${schemaVar});\n`,
    conceptCheck,
    astRules: [
      {
        ruleId: `${slug}-${stepNumber}-ast-1`,
        targetNodeType: 'ObjectProperty',
        requiredProperties: { propertyKey: field1 },
        errorMessage: `Schema must define the \`${field1}\` field.`,
      },
      {
        ruleId: `${slug}-${stepNumber}-ast-2`,
        targetNodeType: 'ObjectProperty',
        requiredProperties: { propertyKey: field2 },
        errorMessage: `Schema must define the \`${field2}\` field.`,
      },
      {
        ruleId: `${slug}-${stepNumber}-ast-3`,
        targetNodeType: 'CallExpression',
        requiredProperties: { calleeObject: 'mongoose', calleeProperty: 'model' },
        errorMessage: `Must call mongoose.model('${modelName}', ${schemaVar}).`,
      },
    ],
    unitTests: [
      {
        id: `${slug}-${stepNumber}-test-1`,
        name: `${modelName} Model Exported`,
        description: `Default export is a Mongoose model named ${modelName}`,
        assertionScript: `expect(exported.modelName).toBe('${modelName}');`,
        errorHint: `Export \`mongoose.model('${modelName}', ${schemaVar})\``,
        timeoutMs: 3000,
      },
      {
        id: `${slug}-${stepNumber}-test-2`,
        name: 'Schema Fields Present',
        description: `Schema includes ${field1} and ${field2}`,
        assertionScript: `expect(exported.schema.definition.${field1}).toBeTruthy(); expect(exported.schema.definition.${field2}).toBeTruthy();`,
        errorHint: `Define both \`${field1}\` and \`${field2}\` in ${schemaVar}`,
        timeoutMs: 3000,
      },
    ],
  });
}

function expressRouteStep(
  slug: string,
  stepNumber: number,
  title: string,
  method: 'get' | 'post' | 'put' | 'delete',
  routePath: string,
  fileName: string,
  modelName: string,
  conceptCheck?: IConceptCheckpoint
): SeedStepInput {
  const upper = method.toUpperCase();
  const modelMethod =
    method === 'get'
      ? `${modelName}.find()`
      : method === 'post'
        ? `${modelName}.create(req.body)`
        : method === 'put'
          ? `${modelName}.findByIdAndUpdate(req.params.id, req.body, { new: true })`
          : `${modelName}.findByIdAndDelete(req.params.id)`;

  const statusLine = method === 'post' ? 'res.status(201).json(data);' : 'res.json(data);';

  const defaultRouteConcept: IConceptCheckpoint =
    method === 'get'
      ? {
          question: `Which HTTP status code and Mongoose call are standard for retrieving records in GET ${routePath}?`,
          concept: `RESTful GET Endpoints (${modelName})`,
          explanation: `A GET endpoint fetches documents using ${modelName}.find() without mutating server state and returns HTTP 200 OK with the JSON payload (or 500 on server errors).`,
          options: [
            { id: 'opt-a', text: `A. 200 OK with ${modelName}.find()` },
            { id: 'opt-b', text: `B. 201 Created with ${modelName}.findByIdAndDelete()` },
            { id: 'opt-c', text: `C. 404 Not Found with ${modelName}.create()` },
            { id: 'opt-d', text: 'D. 301 Moved Permanently with res.send()' },
          ],
          correctOptionId: 'opt-a',
        }
      : method === 'post'
        ? {
            question: `Which HTTP status code should POST ${routePath} return after successfully creating a new ${modelName} document?`,
            concept: `RESTful POST Endpoints (${modelName})`,
            explanation: `HTTP 201 Created indicates the request succeeded and resulted in a new ${modelName} resource being saved in MongoDB.`,
            options: [
              { id: 'opt-a', text: 'A. 204 No Content' },
              { id: 'opt-b', text: 'B. 201 Created' },
              { id: 'opt-c', text: 'C. 302 Found' },
              { id: 'opt-d', text: 'D. 400 Bad Request' },
            ],
            correctOptionId: 'opt-b',
          }
        : method === 'put'
          ? {
              question: `Why do we pass { new: true } to ${modelName}.findByIdAndUpdate(req.params.id, req.body, { new: true })?`,
              concept: `Updating Documents in Mongoose (${modelName})`,
              explanation: `By default, findByIdAndUpdate returns the document before the update. Passing { new: true } tells Mongoose to return the updated ${modelName} document.`,
              options: [
                { id: 'opt-a', text: 'A. It creates a new collection in MongoDB' },
                { id: 'opt-b', text: 'B. It skips all schema validation checks' },
                { id: 'opt-c', text: `C. It returns the updated ${modelName} document instead of the old one` },
                { id: 'opt-d', text: 'D. It deletes the previous record from the database' },
              ],
              correctOptionId: 'opt-c',
            }
          : {
              question: `Why should DELETE ${routePath} wrap ${modelName}.findByIdAndDelete(req.params.id) inside a try...catch block?`,
              concept: `Error Handling in Async Routes (${modelName})`,
              explanation: `Database calls are asynchronous and can fail (e.g., invalid ObjectId or connection error). Wrapping them in try...catch prevents unhandled rejections and lets you return a clean JSON error response.`,
              options: [
                { id: 'opt-a', text: 'A. It makes MongoDB queries execute synchronously' },
                { id: 'opt-b', text: 'B. It catches async errors so the server responds cleanly instead of crashing or hanging' },
                { id: 'opt-c', text: 'C. Express requires try...catch to parse JSON bodies' },
                { id: 'opt-d', text: 'D. It automatically backs up deleted records' },
              ],
              correctOptionId: 'opt-b',
            };

  return makeStep({
    slug,
    stepNumber,
    title,
    subtitle: `Implement ${upper} ${routePath} with Express Router and ${modelName}`,
    xpReward: 75,
    fileName,
    instructions: [
      `Create an Express router with \`const router = express.Router()\`.`,
      `Register \`router.${method}('${routePath}', async (req, res) => { ... })\` calling \`await ${modelMethod}\`.`,
      `Return the JSON response inside a \`try...catch\` block and \`export default router;\`.`,
    ],
    hint1: `Use \`router.${method}('${routePath}', async (req, res) => { ... })\`.`,
    hint2: `Wrap \`await ${modelMethod}\` in \`try...catch\` and export \`router\`.`,
    initialCode: `import express from 'express';\nimport ${modelName} from '../models/${modelName}.js';\n\nconst router = express.Router();\n\n// TODO: Implement ${upper} ${routePath}\n\nexport default router;\n`,
    solutionCode: `import express from 'express';\nimport ${modelName} from '../models/${modelName}.js';\n\nconst router = express.Router();\n\nrouter.${method}('${routePath}', async (req, res) => {\n  try {\n    const data = await ${modelMethod};\n    ${statusLine}\n  } catch (err) {\n    res.status(500).json({ error: err.message });\n  }\n});\n\nexport default router;\n`,
    conceptCheck: conceptCheck ?? defaultRouteConcept,
    astRules: [
      {
        ruleId: `${slug}-${stepNumber}-ast-1`,
        targetNodeType: 'CallExpression',
        requiredProperties: { calleeObject: 'router', calleeProperty: method },
        errorMessage: `Must register a ${upper} route using router.${method}('${routePath}', ...).`,
      },
      {
        ruleId: `${slug}-${stepNumber}-ast-2`,
        targetNodeType: 'ExportDefaultDeclaration',
        requiredProperties: { identifierName: 'router' },
        errorMessage: 'Must export router as default (`export default router;`).',
      },
    ],
    unitTests: [
      {
        id: `${slug}-${stepNumber}-test-1`,
        name: `${upper} ${routePath} Registered`,
        description: `Router registers ${upper} ${routePath}`,
        assertionScript: `expect(exported._routes.some((r) => r.method === '${upper}' && r.path === '${routePath}')).toBe(true);`,
        errorHint: `Call \`router.${method}('${routePath}', ...)\``,
        timeoutMs: 3000,
      },
    ],
  });
}

function reactComponentStep(
  slug: string,
  stepNumber: number,
  title: string,
  subtitle: string,
  fileName: string,
  componentName: string,
  headingText: string,
  withForm: boolean,
  conceptCheck?: IConceptCheckpoint
): SeedStepInput {
  const initialCode = withForm
    ? `import React, { useState } from 'react';\n\nexport default function ${componentName}() {\n  const [items, setItems] = useState([]);\n  // TODO: Add form state and submit handler\n  return <div className="p-4"><h2>${headingText}</h2></div>;\n}\n`
    : `import React, { useState, useEffect } from 'react';\n\nexport default function ${componentName}() {\n  const [items, setItems] = useState([]);\n  // TODO: Fetch data in useEffect and render list\n  return <div className="p-4"><h2>${headingText}</h2></div>;\n}\n`;

  const solutionCode = withForm
    ? `import React, { useState } from 'react';\n\nexport default function ${componentName}() {\n  const [items, setItems] = useState([]);\n  const [input, setInput] = useState('');\n\n  const handleSubmit = (e) => {\n    e.preventDefault();\n    if (!input.trim()) return;\n    setItems((prev) => [{ id: Date.now().toString(), title: input }, ...prev]);\n    setInput('');\n  };\n\n  return (\n    <div className="p-4">\n      <h2>${headingText}</h2>\n      <form onSubmit={handleSubmit}>\n        <input value={input} onChange={(e) => setInput(e.target.value)} />\n        <button type="submit">Submit</button>\n      </form>\n      <ul>{items.map((item) => <li key={item.id}>{item.title}</li>)}</ul>\n    </div>\n  );\n}\n`
    : `import React, { useState, useEffect } from 'react';\n\nexport default function ${componentName}() {\n  const [items, setItems] = useState([]);\n\n  useEffect(() => {\n    setItems([{ id: '1', title: '${headingText} Ready' }]);\n  }, []);\n\n  return (\n    <div className="p-4">\n      <h2>${headingText}</h2>\n      <ul>{items.map((item) => <li key={item.id}>{item.title}</li>)}</ul>\n    </div>\n  );\n}\n`;

  const astRules: IASTValidationRule[] = [
    {
      ruleId: `${slug}-${stepNumber}-ast-1`,
      targetNodeType: 'CallExpression',
      requiredProperties: { calleeName: 'useState' },
      errorMessage: 'Must use React `useState` hook.',
    },
    {
      ruleId: `${slug}-${stepNumber}-ast-2`,
      targetNodeType: 'JSXElement',
      requiredProperties: { jsxElementName: withForm ? 'form' : 'ul' },
      errorMessage: withForm
        ? 'Must render a `<form>` element.'
        : 'Must render a `<ul>` element to display items.',
    },
    {
      ruleId: `${slug}-${stepNumber}-ast-3`,
      targetNodeType: 'ExportDefaultDeclaration',
      requiredProperties: {},
      errorMessage: `Must export ${componentName} as default.`,
    },
  ];

  const defaultReactConcept: IConceptCheckpoint = withForm
    ? {
        question: `In ${componentName}, why do we call e.preventDefault() inside handleSubmit?`,
        concept: 'Controlled React Forms',
        explanation:
          'By default, submitting an HTML <form> triggers a full page reload. Calling e.preventDefault() lets React handle the submission in JavaScript and update state smoothly.',
        options: [
          { id: 'opt-a', text: 'A. It clears the MongoDB collection before inserting' },
          { id: 'opt-b', text: 'B. It stops the browser from reloading the page so React can handle the submit in JS' },
          { id: 'opt-c', text: 'C. It automatically validates email addresses' },
          { id: 'opt-d', text: 'D. It encrypts the form input fields' },
        ],
        correctOptionId: 'opt-b',
      }
    : {
        question: `In ${componentName}, why do we pass an empty dependency array [] to useEffect(() => { ... }, [])?`,
        concept: 'React useEffect Lifecycle',
        explanation:
          'An empty dependency array tells React to run the effect only once after the component mounts, preventing repeated data fetches on every re-render.',
        options: [
          { id: 'opt-a', text: 'A. To run the effect on every single keystroke' },
          { id: 'opt-b', text: 'B. To disable the effect completely' },
          { id: 'opt-c', text: 'C. To run the effect only once when the component first mounts' },
          { id: 'opt-d', text: 'D. To prevent React from updating state' },
        ],
        correctOptionId: 'opt-c',
      };

  return makeStep({
    slug,
    stepNumber,
    title,
    subtitle,
    xpReward: 100,
    fileName,
    instructions: [
      `Manage component state in \`${componentName}\` using \`useState\`.`,
      withForm
        ? 'Render a `<form onSubmit={handleSubmit}>` with an `<input>` and submit `<button>`.'
        : 'Load initial items inside `useEffect` and render them inside a `<ul>`.',
      `Export \`${componentName}\` as the default export.`,
    ],
    hint1: 'Initialize state with `useState([])`.',
    hint2: withForm
      ? 'Handle form submission with `e.preventDefault()` and update state.'
      : 'Map over `items` inside a `<ul>` list.',
    initialCode,
    solutionCode,
    conceptCheck: conceptCheck ?? defaultReactConcept,
    astRules,
    unitTests: [
      {
        id: `${slug}-${stepNumber}-test-1`,
        name: `${componentName} Exported`,
        description: `Default export is a React function component`,
        assertionScript: "expect(typeof exported).toBe('function');",
        errorHint: `Export ${componentName} as default`,
        timeoutMs: 3000,
      },
    ],
  });
}

const expressConcept: IConceptCheckpoint = {
  question: 'What is the primary role of Express.js middleware like express.json() in a MERN server?',
  concept: 'Express Server Architecture',
  explanation:
    'express.json() parses incoming JSON request bodies and attaches the parsed object to req.body before route handlers run.',
  options: [
    { id: 'opt-a', text: 'A. Compiles React JSX into HTML on the server' },
    { id: 'opt-b', text: 'B. Parses incoming JSON payloads into req.body before route handlers execute' },
    { id: 'opt-c', text: 'C. Automatically creates MongoDB collections' },
    { id: 'opt-d', text: 'D. Minifies client-side JavaScript bundles' },
  ],
  correctOptionId: 'opt-b',
};

const restConcept: IConceptCheckpoint = {
  question: 'In Express.js, what is the correct order of middleware and route execution?',
  concept: 'Middleware Execution Flow',
  explanation:
    'Middleware runs in the order registered via app.use()/router.use(), followed by matching route handlers, and finally error middleware.',
  options: [
    { id: 'opt-a', text: 'A. Route handler -> Error handler -> Middleware' },
    { id: 'opt-b', text: 'B. Middleware (in registration order) -> Route handler -> Error handler' },
    { id: 'opt-c', text: 'C. Error handler -> Middleware -> Route handler' },
    { id: 'opt-d', text: 'D. Database model -> Error handler -> Middleware' },
  ],
  correctOptionId: 'opt-b',
};

export const mernProjects = [
  {
    slug: 'mern-task-manager',
    title: 'Full-Stack MERN Task Manager',
    description: 'Build a complete MERN task manager with MongoDB schemas, Express CRUD APIs, and a responsive React UI.',
    overview: 'Master the core MERN workflow end-to-end: Express server setup, Mongoose Task models, full REST CRUD endpoints, and a reactive React frontend.',
    difficulty: 'Beginner' as const,
    type: 'Full Stack' as const,
    duration: '45 mins',
    minutes: 45,
    totalSteps: 8,
    xp: 250,
    technologies: ['MongoDB', 'Express', 'React', 'Node.js'],
    skills: ['REST APIs', 'CRUD Operations', 'Mongoose Schemas', 'React State'],
    image: '/368bf567-4a7f-4bf0-a92e-615d5e0fb52c.jpg',
    popularity: 98,
    rating: 4.8,
    reviewsCount: 24,
  },
  {
    slug: 'weather-app',
    title: 'MERN Weather & Saved Cities',
    description: 'Build a MERN weather tracker with MongoDB saved cities, an Express API proxy, and a React forecast UI.',
    overview: 'Combine external weather data with MongoDB persistence, Express REST routes for saving favorite cities, and a clean React forecast dashboard.',
    difficulty: 'Beginner' as const,
    type: 'Full Stack' as const,
    duration: '30 mins',
    minutes: 30,
    totalSteps: 6,
    xp: 150,
    technologies: ['MongoDB', 'Express', 'React', 'Node.js'],
    skills: ['Fetch API', 'Mongoose Models', 'Express Routes', 'React Hooks'],
    image: '/d24a982f-01a2-4833-8982-d9243750ea66.jpg',
    popularity: 91,
    rating: 4.7,
    reviewsCount: 41,
  },
  {
    slug: 'ecommerce-catalog',
    title: 'MERN E-Commerce Catalog',
    description: 'Build a MERN product catalog with MongoDB search/filtering, Express pagination APIs, and a React storefront.',
    overview: 'Model products and categories in MongoDB, build searchable & paginated Express endpoints, and render a responsive React catalog with cart state.',
    difficulty: 'Beginner' as const,
    type: 'Full Stack' as const,
    duration: '40 mins',
    minutes: 40,
    totalSteps: 7,
    xp: 200,
    technologies: ['MongoDB', 'Express', 'React', 'Node.js'],
    skills: ['Query Filtering', 'Pagination', 'Mongoose Schemas', 'React Storefront'],
    image: '/fafd7ec3-fa02-4073-a498-f29605d6bfd5.jpg',
    popularity: 86,
    rating: 4.7,
    reviewsCount: 33,
  },
  {
    slug: 'realtime-chat',
    title: 'MERN Real-Time Chat App',
    description: 'Build a MERN real-time chat app with MongoDB message history, Express + Socket.io, and a React chat UI.',
    overview: 'Persist chat rooms and messages in MongoDB, wire Socket.io real-time events on Node/Express, and keep a React message feed in sync.',
    difficulty: 'Intermediate' as const,
    type: 'Full Stack' as const,
    duration: '1 hour',
    minutes: 60,
    totalSteps: 8,
    xp: 300,
    technologies: ['MongoDB', 'Express', 'React', 'Node.js', 'Socket.io'],
    skills: ['WebSockets', 'MongoDB Persistence', 'Rooms & Events', 'Optimistic UI'],
    image: '/f1c31848-ee3d-49c0-8c81-d654ea4acde5.jpg',
    popularity: 88,
    rating: 4.6,
    reviewsCount: 18,
  },
  {
    slug: 'rest-api-express',
    title: 'MERN Auth & Secure REST API',
    description: 'Build a complete MERN authentication flow with Mongoose User models, bcrypt/JWT middleware, and React login.',
    overview: 'Implement production-grade Express security, password hashing, JWT verification middleware, centralized error handling, and React protected routes.',
    difficulty: 'Intermediate' as const,
    type: 'API' as const,
    duration: '1 hour',
    minutes: 60,
    totalSteps: 10,
    xp: 280,
    technologies: ['MongoDB', 'Express', 'React', 'Node.js', 'JWT'],
    skills: ['JWT Auth', 'Middleware', 'Mongoose Users', 'Protected Routes'],
    image: '/0cecf4bf-2e48-4be8-83a3-79a0afe6f348.jpg',
    popularity: 95,
    rating: 4.9,
    reviewsCount: 52,
  },
  {
    slug: 'blog-platform',
    title: 'MERN Full-Stack Blog Platform',
    description: 'Create a MERN blogging platform with MongoDB posts/comments, Express publishing APIs, and a React reader.',
    overview: 'Design relational Post & Comment schemas in MongoDB, build Express CRUD + comment routes, and create a React markdown editor & feed.',
    difficulty: 'Intermediate' as const,
    type: 'Full Stack' as const,
    duration: '1 hour',
    minutes: 60,
    totalSteps: 10,
    xp: 300,
    technologies: ['MongoDB', 'Express', 'React', 'Node.js'],
    skills: ['Schema Relations', 'REST APIs', 'Rich Text', 'Nested Comments'],
    image: '/a508e909-90f9-4378-838c-71bc5f5e1f4a.jpg',
    popularity: 79,
    rating: 4.5,
    reviewsCount: 15,
  },
  {
    slug: 'analytics-dashboard',
    title: 'MERN Analytics Dashboard',
    description: 'Build a MERN analytics dashboard with MongoDB aggregation pipelines, Express metric APIs, and React charts.',
    overview: 'Ingest events into MongoDB, compute real-time metrics with aggregation pipelines in Express, and visualize KPIs in React.',
    difficulty: 'Intermediate' as const,
    type: 'Web App' as const,
    duration: '1 hour',
    minutes: 60,
    totalSteps: 9,
    xp: 260,
    technologies: ['MongoDB', 'Express', 'React', 'Node.js', 'Chart.js'],
    skills: ['Aggregation Pipelines', 'Event Ingestion', 'Charting', 'Polling'],
    image: '/30f82630-3584-4822-83a2-5a00ad3f604e.jpg',
    popularity: 82,
    rating: 4.6,
    reviewsCount: 21,
  },
  {
    slug: 'ai-image-generator',
    title: 'MERN AI Image Generator',
    description: 'Build an advanced MERN AI image studio with MongoDB prompt history, rate-limited Express OpenAI proxy, and React gallery.',
    overview: 'Store generated prompts in MongoDB, protect your OpenAI proxy with Express rate-limiting middleware, and display an interactive React gallery.',
    difficulty: 'Advanced' as const,
    type: 'Full Stack' as const,
    duration: '2 hours',
    minutes: 120,
    totalSteps: 8,
    xp: 400,
    technologies: ['MongoDB', 'Express', 'React', 'Node.js', 'OpenAI'],
    skills: ['OpenAI API', 'Rate Limiting', 'MongoDB Gallery', 'Async UI'],
    image: '/f47a9c0d-2d97-4d6b-bfaa-ad8e01735cbe.jpg',
    popularity: 93,
    rating: 4.8,
    reviewsCount: 27,
  },
];

export const mernSteps: SeedStepInput[] = [
  // 1. mern-task-manager (8 steps)
  expressSetupStep('mern-task-manager', 'MERN Task Manager', expressConcept),
  mongooseSchemaStep('mern-task-manager', 2, 'Task', 'models/Task.js', 'title', 'status'),
  expressRouteStep('mern-task-manager', 3, 'Express GET Tasks Route', 'get', '/api/tasks', 'routes/tasks.js', 'Task', restConcept),
  expressRouteStep('mern-task-manager', 4, 'Express POST Task Route', 'post', '/api/tasks', 'routes/tasks.js', 'Task'),
  expressRouteStep('mern-task-manager', 5, 'Express PUT Task Route', 'put', '/api/tasks/:id', 'routes/tasks.js', 'Task'),
  expressRouteStep('mern-task-manager', 6, 'Express DELETE Task Route', 'delete', '/api/tasks/:id', 'routes/tasks.js', 'Task'),
  reactComponentStep('mern-task-manager', 7, 'React TaskList View', 'Fetch and display tasks from /api/tasks', 'client/TaskList.jsx', 'TaskList', 'Task Manager', false),
  reactComponentStep('mern-task-manager', 8, 'React TaskForm & Integration', 'Create new tasks with a controlled React form', 'client/TaskManager.jsx', 'TaskManager', 'MERN Task Manager', true),

  // 2. weather-app (6 steps)
  expressSetupStep('weather-app', 'MERN Weather & Saved Cities', expressConcept),
  mongooseSchemaStep('weather-app', 2, 'SavedCity', 'models/SavedCity.js', 'cityName', 'country'),
  expressRouteStep('weather-app', 3, 'GET Saved Cities Route', 'get', '/api/cities', 'routes/weather.js', 'SavedCity', restConcept),
  expressRouteStep('weather-app', 4, 'POST Save City Route', 'post', '/api/cities', 'routes/weather.js', 'SavedCity'),
  reactComponentStep('weather-app', 5, 'React Forecast Search', 'Build the city search form for weather forecasts', 'client/WeatherSearch.jsx', 'WeatherSearch', 'Weather Forecast', true),
  reactComponentStep('weather-app', 6, 'React Saved Cities List', 'Display saved MongoDB cities in React', 'client/SavedCities.jsx', 'SavedCities', 'Saved Cities', false),

  // 3. ecommerce-catalog (7 steps)
  expressSetupStep('ecommerce-catalog', 'MERN E-Commerce Catalog', expressConcept),
  mongooseSchemaStep('ecommerce-catalog', 2, 'Product', 'models/Product.js', 'name', 'category'),
  mongooseSchemaStep('ecommerce-catalog', 3, 'Category', 'models/Category.js', 'title', 'slug'),
  expressRouteStep('ecommerce-catalog', 4, 'GET Products Catalog Route', 'get', '/api/products', 'routes/products.js', 'Product', restConcept),
  expressRouteStep('ecommerce-catalog', 5, 'POST Create Product Route', 'post', '/api/products', 'routes/products.js', 'Product'),
  reactComponentStep('ecommerce-catalog', 6, 'React Product Grid', 'Render searchable catalog items in React', 'client/ProductGrid.jsx', 'ProductGrid', 'Product Catalog', false),
  reactComponentStep('ecommerce-catalog', 7, 'React Quick-Add Storefront', 'Add products and filter catalog state', 'client/Storefront.jsx', 'Storefront', 'MERN Storefront', true),

  // 4. realtime-chat (8 steps)
  expressSetupStep('realtime-chat', 'MERN Real-Time Chat', expressConcept),
  mongooseSchemaStep('realtime-chat', 2, 'Message', 'models/Message.js', 'sender', 'content'),
  mongooseSchemaStep('realtime-chat', 3, 'Room', 'models/Room.js', 'name', 'topic'),
  expressRouteStep('realtime-chat', 4, 'GET Chat History Route', 'get', '/api/messages', 'routes/messages.js', 'Message', restConcept),
  expressRouteStep('realtime-chat', 5, 'POST Send Message Route', 'post', '/api/messages', 'routes/messages.js', 'Message'),
  expressRouteStep('realtime-chat', 6, 'POST Create Room Route', 'post', '/api/rooms', 'routes/rooms.js', 'Room'),
  reactComponentStep('realtime-chat', 7, 'React Message Feed', 'Display live room messages from MongoDB', 'client/MessageFeed.jsx', 'MessageFeed', 'Live Chat Feed', false),
  reactComponentStep('realtime-chat', 8, 'React Chat Composer', 'Send real-time messages from React', 'client/ChatComposer.jsx', 'ChatComposer', 'MERN Chat Room', true),

  // 5. rest-api-express (10 steps)
  expressSetupStep('rest-api-express', 'MERN Auth & Secure REST API', expressConcept),
  mongooseSchemaStep('rest-api-express', 2, 'User', 'models/User.js', 'email', 'passwordHash'),
  mongooseSchemaStep('rest-api-express', 3, 'RefreshToken', 'models/RefreshToken.js', 'token', 'userId'),
  expressRouteStep('rest-api-express', 4, 'POST Register User Route', 'post', '/api/auth/register', 'routes/auth.js', 'User', restConcept),
  expressRouteStep('rest-api-express', 5, 'POST Login User Route', 'post', '/api/auth/login', 'routes/auth.js', 'User'),
  expressRouteStep('rest-api-express', 6, 'GET Current User Route', 'get', '/api/auth/me', 'routes/auth.js', 'User'),
  expressRouteStep('rest-api-express', 7, 'PUT Update Profile Route', 'put', '/api/users/:id', 'routes/users.js', 'User'),
  expressRouteStep('rest-api-express', 8, 'DELETE Revoke Token Route', 'delete', '/api/auth/tokens/:id', 'routes/auth.js', 'RefreshToken'),
  reactComponentStep('rest-api-express', 9, 'React Login Form', 'Build the controlled JWT login form', 'client/LoginForm.jsx', 'LoginForm', 'Sign In to DevCraft', true),
  reactComponentStep('rest-api-express', 10, 'React Protected Profile', 'Fetch and display authenticated user profile', 'client/ProtectedProfile.jsx', 'ProtectedProfile', 'Authenticated Profile', false),

  // 6. blog-platform (10 steps)
  expressSetupStep('blog-platform', 'MERN Blog Platform', expressConcept),
  mongooseSchemaStep('blog-platform', 2, 'Post', 'models/Post.js', 'title', 'markdownBody'),
  mongooseSchemaStep('blog-platform', 3, 'Comment', 'models/Comment.js', 'author', 'text'),
  expressRouteStep('blog-platform', 4, 'GET Blog Posts Route', 'get', '/api/posts', 'routes/posts.js', 'Post', restConcept),
  expressRouteStep('blog-platform', 5, 'POST Publish Article Route', 'post', '/api/posts', 'routes/posts.js', 'Post'),
  expressRouteStep('blog-platform', 6, 'PUT Edit Article Route', 'put', '/api/posts/:id', 'routes/posts.js', 'Post'),
  expressRouteStep('blog-platform', 7, 'DELETE Article Route', 'delete', '/api/posts/:id', 'routes/posts.js', 'Post'),
  expressRouteStep('blog-platform', 8, 'POST Add Comment Route', 'post', '/api/comments', 'routes/comments.js', 'Comment'),
  reactComponentStep('blog-platform', 9, 'React Article Feed', 'Display published MERN blog articles', 'client/BlogFeed.jsx', 'BlogFeed', 'Developer Blogs', false),
  reactComponentStep('blog-platform', 10, 'React Article Editor', 'Write and submit new blog articles', 'client/PostEditor.jsx', 'PostEditor', 'Write Article', true),

  // 7. analytics-dashboard (9 steps)
  expressSetupStep('analytics-dashboard', 'MERN Analytics Dashboard', expressConcept),
  mongooseSchemaStep('analytics-dashboard', 2, 'MetricEvent', 'models/MetricEvent.js', 'eventType', 'source'),
  mongooseSchemaStep('analytics-dashboard', 3, 'DashboardWidget', 'models/DashboardWidget.js', 'title', 'chartType'),
  expressRouteStep('analytics-dashboard', 4, 'POST Ingest Metric Route', 'post', '/api/metrics', 'routes/metrics.js', 'MetricEvent', restConcept),
  expressRouteStep('analytics-dashboard', 5, 'GET Aggregated Metrics Route', 'get', '/api/analytics', 'routes/analytics.js', 'MetricEvent'),
  expressRouteStep('analytics-dashboard', 6, 'GET Widgets Config Route', 'get', '/api/widgets', 'routes/widgets.js', 'DashboardWidget'),
  expressRouteStep('analytics-dashboard', 7, 'POST Save Widget Route', 'post', '/api/widgets', 'routes/widgets.js', 'DashboardWidget'),
  reactComponentStep('analytics-dashboard', 8, 'React KPI Summary', 'Display live aggregated metrics in React', 'client/KpiCards.jsx', 'KpiCards', 'Analytics KPIs', false),
  reactComponentStep('analytics-dashboard', 9, 'React Custom Metric Filter', 'Filter and submit dashboard queries', 'client/AnalyticsDashboard.jsx', 'AnalyticsDashboard', 'MERN Analytics', true),

  // 8. ai-image-generator (8 steps)
  expressSetupStep('ai-image-generator', 'MERN AI Image Generator', expressConcept),
  mongooseSchemaStep('ai-image-generator', 2, 'Generation', 'models/Generation.js', 'prompt', 'imageUrl'),
  mongooseSchemaStep('ai-image-generator', 3, 'PromptPreset', 'models/PromptPreset.js', 'name', 'style'),
  expressRouteStep('ai-image-generator', 4, 'GET Gallery History Route', 'get', '/api/generations', 'routes/generate.js', 'Generation', restConcept),
  expressRouteStep('ai-image-generator', 5, 'POST Generate Image Route', 'post', '/api/generations', 'routes/generate.js', 'Generation'),
  expressRouteStep('ai-image-generator', 6, 'DELETE Remove Generation Route', 'delete', '/api/generations/:id', 'routes/generate.js', 'Generation'),
  reactComponentStep('ai-image-generator', 7, 'React AI Gallery Grid', 'Display generated images from MongoDB', 'client/ImageGallery.jsx', 'ImageGallery', 'AI Image Gallery', false),
  reactComponentStep('ai-image-generator', 8, 'React Prompt Studio', 'Submit AI generation prompts from React', 'client/PromptStudio.jsx', 'PromptStudio', 'AI Prompt Studio', true),
];

export const mernProjectsWithRoadmap = mernProjects.map((proj) => {
  const projSteps = mernSteps.filter((s) => s.projectSlug === proj.slug);
  return {
    ...proj,
    totalSteps: projSteps.length,
    roadmap: projSteps.map((s, idx) => ({
      id: s.stepNumber,
      title: s.title,
      description: s.subtitle,
      status: (idx === 0 ? 'current' : 'locked') as 'done' | 'current' | 'locked',
    })),
  };
});
