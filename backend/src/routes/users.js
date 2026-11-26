const router = require('express').Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Note = require('../models/Note');
const Post = require('../models/Post');
const { authenticate, requireRole } = require('../middleware/auth');
const { getPagination, pageMeta } = require('../utils/pagination');
const { isObjectId, isEmail, isString, cleanInterests } = require('../utils/validate');

const publicUser = (user) => ({
  _id: user._id, name: user.name, email: user.email, role: user.role,
  interests: user.interests || [], createdAt: user.createdAt, updatedAt: user.updatedAt,
});

router.use(authenticate, requireRole('admin'));

/**
 * Scenario 1: exactly one User.aggregate() call. Interest match is supported by
 * the declared multikey interests index. Facet provides paginated groups and
 * total group count in the same aggregation.
 */
router.get('/by-interests', async (req, res, next) => {
  try {
    const { page, limit, skip } = getPagination(req.query);
    const interest = typeof req.query.interest === 'string'
      ? req.query.interest.trim().toLowerCase()
      : '';

    const pipeline = [];
    if (interest) pipeline.push({ $match: { interests: interest } });
    pipeline.push(
      { $unwind: '$interests' },
      ...(interest ? [{ $match: { interests: interest } }] : []),
      {
        $group: {
          _id: '$interests',
          count: { $sum: 1 },
          users: { $push: { _id: '$_id', name: '$name', email: '$email' } },
        },
      },
      { $sort: { _id: 1 } },
      {
        $facet: {
          data: [
            { $skip: skip },
            { $limit: limit },
            { $project: { _id: 0, interest: '$_id', count: 1, users: 1 } },
          ],
          total: [{ $count: 'count' }],
        },
      },
    );

    const [result] = await User.aggregate(pipeline);
    const total = result?.total?.[0]?.count || 0;
    return res.json({ data: result?.data || [], pagination: pageMeta(page, limit, total) });
  } catch (error) { return next(error); }
});

router.get('/', async (req, res, next) => {
  try {
    const { page, limit, skip } = getPagination(req.query);
    const [users, total] = await Promise.all([
      User.find().sort({ _id: -1 }).skip(skip).limit(limit).lean(),
      User.estimatedDocumentCount(),
    ]);
    return res.json({ data: users.map(publicUser), pagination: pageMeta(page, limit, total) });
  } catch (error) { return next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid user ID.' });
    const user = await User.findById(req.params.id).lean();
    if (!user) return res.status(404).json({ error: 'User not found.' });
    return res.json(publicUser(user));
  } catch (error) { return next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const { name, email, password, role = 'user' } = req.body;
    if (!isString(name, 1, 100) || !isEmail(email) || !isString(password, 8, 128)) {
      return res.status(400).json({ error: 'Name, valid email and password (8–128 characters) are required.' });
    }
    if (!['user', 'admin'].includes(role)) return res.status(400).json({ error: 'Role must be user or admin.' });
    const interests = req.body.interests === undefined ? [] : cleanInterests(req.body.interests);
    if (!interests) return res.status(400).json({ error: 'Interests must be an array of strings.' });

    const user = await User.create({
      name: name.trim(), email: email.trim().toLowerCase(), role, interests,
      passwordHash: await bcrypt.hash(password, 12),
    });
    return res.status(201).json(publicUser(user));
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Email is already registered.' });
    return next(error);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid user ID.' });
    const { name, email, password, role, interests } = req.body;
    const update = {};

    if (name !== undefined) {
      if (!isString(name, 1, 100)) return res.status(400).json({ error: 'Invalid name.' });
      update.name = name.trim();
    }
    if (email !== undefined) {
      if (!isEmail(email)) return res.status(400).json({ error: 'Invalid email.' });
      update.email = email.trim().toLowerCase();
    }
    if (role !== undefined) {
      if (!['user', 'admin'].includes(role)) return res.status(400).json({ error: 'Role must be user or admin.' });
      if (String(req.user._id) === req.params.id && role !== 'admin') {
        return res.status(400).json({ error: 'You cannot remove your own admin role.' });
      }
      update.role = role;
    }
    if (interests !== undefined) {
      const normalized = cleanInterests(interests);
      if (!normalized) return res.status(400).json({ error: 'Interests must be an array of strings.' });
      update.interests = normalized;
    }
    if (password !== undefined) {
      if (!isString(password, 8, 128)) return res.status(400).json({ error: 'Password must be 8–128 characters.' });
      update.passwordHash = await bcrypt.hash(password, 12);
    }
    if (!Object.keys(update).length) return res.status(400).json({ error: 'No valid fields to update.' });

    const user = await User.findByIdAndUpdate(req.params.id, update, {
      new: true, runValidators: true,
    }).lean();
    if (!user) return res.status(404).json({ error: 'User not found.' });
    return res.json(publicUser(user));
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Email is already registered.' });
    return next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid user ID.' });
    if (String(req.user._id) === req.params.id) return res.status(400).json({ error: 'You cannot delete your own account.' });

    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    await Promise.all([
      Note.deleteMany({ owner: user._id }),
      Post.deleteMany({ author: user._id }),
    ]);
    return res.status(204).end();
  } catch (error) { return next(error); }
});

module.exports = router;
