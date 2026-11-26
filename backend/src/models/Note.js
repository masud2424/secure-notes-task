const mongoose = require('mongoose');

const noteSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
  content: { type: String, default: '', maxlength: 20000 },
}, { timestamps: true, versionKey: false });

/** Supports owner-scoped pagination/sort and deletion of a user's notes. */
noteSchema.index({ owner: 1, _id: -1 });

module.exports = mongoose.model('Note', noteSchema);
