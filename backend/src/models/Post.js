const mongoose = require('mongoose');

const postSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
  content: { type: String, default: '', maxlength: 20000 },
}, { timestamps: true, versionKey: false });

/** Supports the user's post $lookup, newest-first ordering and author cleanup. */
postSchema.index({ author: 1, _id: -1 });

module.exports = mongoose.model('Post', postSchema);
