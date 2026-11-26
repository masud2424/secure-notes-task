const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  interests: { type: [{ type: String, trim: true, lowercase: true, maxlength: 50 }], default: [] },
}, { timestamps: true, versionKey: false });

/** Required for normalized login lookup and uniqueness. */
userSchema.index({ email: 1 }, { unique: true });
/** Required for interest match/unwind/group aggregation (multikey index). */
userSchema.index({ interests: 1 });

module.exports = mongoose.model('User', userSchema);
