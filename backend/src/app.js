const path = require('path');
const express = require('express');
const app = express();

app.disable('x-powered-by');

// CORS: allow the Netlify frontend to call this API.
// Optional: set CORS_ORIGIN on Render to restrict (e.g. https://secure-notes-task-p43y.netlify.app). Defaults to *.
const allowedOrigin = (process.env.CORS_ORIGIN || '*').replace(/\/$/, '');
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', allowedOrigin);
  res.header('Vary', 'Origin');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/notes', require('./routes/notes'));
app.use('/api/users', require('./routes/users'));
app.use('/api/posts', require('./routes/posts'));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found.' }));

// Serve the simple functional client after API routes.
app.use(express.static(path.resolve(__dirname, '../../frontend')));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.resolve(__dirname, '../../frontend/index.html'));
});

// Centralized, non-sensitive error responses.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.name === 'ValidationError') {
    return res.status(400).json({ error: 'Validation failed.', details: Object.values(error.errors).map((e) => e.message) });
  }
  if (error.code === 11000) return res.status(409).json({ error: 'A record with this value already exists.' });
  if (error.name === 'CastError') return res.status(400).json({ error: 'Invalid identifier or value.' });
  console.error(error);
  return res.status(500).json({ error: 'Internal server error.' });
});

module.exports = app;
