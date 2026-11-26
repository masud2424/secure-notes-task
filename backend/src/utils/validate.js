const mongoose = require('mongoose');

const isObjectId = (value) =>
  typeof value === 'string' && mongoose.isValidObjectId(value) &&
  String(new mongoose.Types.ObjectId(value)) === value;

const isEmail = (value) =>
  typeof value === 'string' && value.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

const isString = (value, min = 1, max = 1000) =>
  typeof value === 'string' && value.trim().length >= min && value.length <= max;

function cleanInterests(value) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return null;
  return [...new Set(value.map((item) => item.trim().toLowerCase()).filter(Boolean))]
    .slice(0, 30);
}

module.exports = { isObjectId, isEmail, isString, isStr: isString, cleanInterests };
