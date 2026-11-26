require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const app = require('./app');
const User = require('./models/User');
const Note = require('./models/Note');
const Post = require('./models/Post');

async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) {
    console.warn('Admin seed skipped: set ADMIN_EMAIL and ADMIN_PASSWORD in .env.');
    return;
  }
  const existing = await User.exists({ email });
  if (existing) return;

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({ name: 'Administrator', email, passwordHash, role: 'admin' });
  console.log('Initial administrator account created.');
}

async function start() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set and contain at least 32 characters.');
  }
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/secure_notes';
  await mongoose.connect(mongoUri);

  // Ensure only the indexes declared with schema.index() are built before listening.
  await Promise.all([User.init(), Note.init(), Post.init()]);
  await seedAdmin();

  const port = Number(process.env.PORT) || 3000;
  const server = app.listen(port, () => console.log(`Secure Notes API listening on port ${port}`));

  const shutdown = async (signal) => {
    console.log(`${signal} received. Closing server...`);
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch(async (error) => {
  console.error('Startup failed:', error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
