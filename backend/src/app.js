const path = require('path');
const express = require('express');
const app = express();

app.disable('x-powered-by');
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
