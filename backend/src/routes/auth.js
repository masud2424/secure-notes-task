const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { authenticate } = require('../middleware/auth');
const { isEmail, isString, cleanInterests } = require('../utils/validate');

const safeUser = (user) => ({
  _id: user._id, name: user.name, email: user.email, role: user.role,
  interests: user.interests || [], createdAt: user.createdAt,
});

function issueToken(user) {
  return jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    if (!isString(name, 1, 100) || !isEmail(email) || !isString(password, 8, 128)) {
      return res.status(400).json({ error: 'Name, valid email and password (8–128 characters) are required.' });
    }
    const interests = req.body.interests === undefined ? [] : cleanInterests(req.body.interests);
    if (!interests) return res.status(400).json({ error: 'Interests must be an array of strings.' });

    const user = await User.create({
      name: name.trim(), email: email.trim().toLowerCase(), interests,
      passwordHash: await bcrypt.hash(password, 12), role: 'user',
    });
    return res.status(201).json({ token: issueToken(user), user: safeUser(user) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Email is already registered.' });
    return next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!isEmail(email) || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    return res.json({ token: issueToken(user), user: safeUser(user) });
  } catch (error) { return next(error); }
});

router.get('/me', authenticate, (req, res) => res.json(safeUser(req.user)));

router.patch('/me', authenticate, async (req, res, next) => {
  try {
    const { name, interests, password } = req.body;
    const user = req.user;

    if (name !== undefined) {
      if (!isString(name, 1, 100)) return res.status(400).json({ error: 'Name must be 1–100 characters.' });
      user.name = name.trim();
    }
    if (interests !== undefined) {
      const normalized = cleanInterests(interests);
      if (!normalized) return res.status(400).json({ error: 'Interests must be an array of strings.' });
      user.interests = normalized;
    }
    if (password !== undefined) {
      if (!isString(password, 8, 128)) return res.status(400).json({ error: 'Password must be 8–128 characters.' });
      user.passwordHash = await bcrypt.hash(password, 12);
    }
    await user.save();
    return res.json(safeUser(user));
  } catch (error) { return next(error); }
});

module.exports = router;
