const router = require('express').Router();
const mongoose = require('mongoose');
const User = require('../models/User');
const Post = require('../models/Post');
const { authenticate } = require('../middleware/auth');
const { getPagination, pageMeta } = require('../utils/pagination');
const { isObjectId, isString } = require('../utils/validate');

router.use(authenticate);

// Public to authenticated users; paginated and newest first.
router.get('/', async (req, res, next) => {
  try {
    const { page, limit, skip } = getPagination(req.query);
    const [data, total] = await Promise.all([
      Post.find().sort({ _id: -1 }).skip(skip).limit(limit).populate('author', 'name').lean(),
      Post.estimatedDocumentCount(),
    ]);
    return res.json({ data, pagination: pageMeta(page, limit, total) });
  } catch (error) { return next(error); }
});

/**
 * Scenario 2: retrieve a user's posts with one aggregation pipeline and $lookup.
 * User _id uses MongoDB's built-in index; the foreign lookup is supported by
 * Post schema.index({ author: 1, _id: -1 }). Pagination/count are included in
 * this one aggregation request (no separate find/count query).
 */

router.get('/user/:userId', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.userId)) return res.status(400).json({ error: 'Invalid user ID.' });
    const { page, limit, skip } = getPagination(req.query);
    const postsCollection = Post.collection.name;

    const [user] = await User.aggregate([
      { $match: { _id: new mongoose.Types.ObjectId(req.params.userId) } },
      {
        $lookup: {
          from: postsCollection,
          let: { userId: '$_id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$author', '$$userId'] } } },
            { $sort: { _id: -1 } },
            { $skip: skip },
            { $limit: limit },
          ],
          as: 'posts',
        },
      },
      {
        $lookup: {
          from: postsCollection,
          let: { userId: '$_id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$author', '$$userId'] } } },
            { $count: 'count' },
          ],
          as: 'postCount',
        },
      },
      {
        $project: {
          _id: 1,
          name: 1,
          posts: 1,
          total: { $ifNull: [{ $arrayElemAt: ['$postCount.count', 0] }, 0] },
        },
      },
    ]);

    if (!user) return res.status(404).json({ error: 'User not found.' });
    return res.json({
      user: { _id: user._id, name: user.name },
      data: user.posts,
      pagination: pageMeta(page, limit, user.total),
    });
  } catch (error) { return next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid post ID.' });
    const post = await Post.findById(req.params.id).populate('author', 'name').lean();
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    return res.json(post);
  } catch (error) { return next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const { title, content = '' } = req.body;
    if (!isString(title, 1, 200)) return res.status(400).json({ error: 'Title is required (maximum 200 characters).' });
    if (typeof content !== 'string' || content.length > 20000) {
      return res.status(400).json({ error: 'Content must be a string up to 20,000 characters.' });
    }
    return res.status(201).json(await Post.create({ author: req.user._id, title: title.trim(), content }));
  } catch (error) { return next(error); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid post ID.' });
    const update = {};
    if (req.body.title !== undefined) {
      if (!isString(req.body.title, 1, 200)) return res.status(400).json({ error: 'Invalid title.' });
      update.title = req.body.title.trim();
    }
    if (req.body.content !== undefined) {
      if (typeof req.body.content !== 'string' || req.body.content.length > 20000) {
        return res.status(400).json({ error: 'Invalid content.' });
      }
      update.content = req.body.content;
    }
    if (!Object.keys(update).length) return res.status(400).json({ error: 'No valid fields to update.' });
    const post = await Post.findOneAndUpdate(
      { _id: req.params.id, author: req.user._id }, update, { new: true, runValidators: true }
    );
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    return res.json(post);
  } catch (error) { return next(error); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid post ID.' });
    const post = await Post.findOneAndDelete({ _id: req.params.id, author: req.user._id });
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    return res.status(204).end();
  } catch (error) { return next(error); }
});

module.exports = router;
