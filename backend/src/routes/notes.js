const router = require('express').Router();
const Note = require('../models/Note');
const { authenticate } = require('../middleware/auth');
const { getPagination, pageMeta } = require('../utils/pagination');
const { isObjectId, isString } = require('../utils/validate');

router.use(authenticate);

// Users list their own notes; admins may list all notes or filter by owner.
router.get('/', async (req, res, next) => {
  try {
    const { page, limit, skip } = getPagination(req.query);
    const filter = {};
    if (req.user.role !== 'admin') filter.owner = req.user._id;
    else if (req.query.owner) {
      if (!isObjectId(req.query.owner)) return res.status(400).json({ error: 'Invalid owner ID.' });
      filter.owner = req.query.owner;
    }
    const [data, total] = await Promise.all([
      Note.find(filter).sort({ _id: -1 }).skip(skip).limit(limit)
        .populate('owner', 'name email').lean(),
      Note.countDocuments(filter),
    ]);
    return res.json({ data, pagination: pageMeta(page, limit, total) });
  } catch (error) { return next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid note ID.' });
    const note = await Note.findById(req.params.id).populate('owner', 'name email').lean();
    const ownerId = note?.owner?._id || note?.owner;
    if (!note || (req.user.role !== 'admin' && String(ownerId) !== String(req.user._id))) {
      return res.status(404).json({ error: 'Note not found.' });
    }
    return res.json(note);
  } catch (error) { return next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const { title, content = '' } = req.body;
    if (!isString(title, 1, 200)) return res.status(400).json({ error: 'Title is required (maximum 200 characters).' });
    if (typeof content !== 'string' || content.length > 20000) {
      return res.status(400).json({ error: 'Content must be a string up to 20,000 characters.' });
    }
    const note = await Note.create({ owner: req.user._id, title: title.trim(), content });
    return res.status(201).json(note);
  } catch (error) { return next(error); }
});

// Even admins can modify/delete only notes they own; admin privilege is view-all.
router.patch('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid note ID.' });
    const update = {};
    if (req.body.title !== undefined) {
      if (!isString(req.body.title, 1, 200)) return res.status(400).json({ error: 'Invalid title.' });
      update.title = req.body.title.trim();
    }
    if (req.body.content !== undefined) {
      if (typeof req.body.content !== 'string' || req.body.content.length > 20000) {
        return res.status(400).json({ error: 'Content must be a string up to 20,000 characters.' });
      }
      update.content = req.body.content;
    }
    if (!Object.keys(update).length) return res.status(400).json({ error: 'No valid fields to update.' });
    const note = await Note.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id }, update, { new: true, runValidators: true }
    );
    if (!note) return res.status(404).json({ error: 'Note not found.' });
    return res.json(note);
  } catch (error) { return next(error); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid note ID.' });
    const deleted = await Note.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!deleted) return res.status(404).json({ error: 'Note not found.' });
    return res.status(204).end();
  } catch (error) { return next(error); }
});

module.exports = router;
