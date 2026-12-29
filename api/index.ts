import express from 'express';
import { createAiRouter, mountSafeJsonParser } from './_router';

const app = express();
mountSafeJsonParser(app);

const aiRouter = createAiRouter();
// Mount on both /api and / so Vercel rewrites work regardless of path prefix forwarding
app.use('/api', aiRouter);
app.use('/', aiRouter);

export default app;
