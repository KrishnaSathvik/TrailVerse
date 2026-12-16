'use strict';

const mongoose = require('mongoose');

// Shared generation-budget counters (see services/trailieGenerationBudget).
// _id is the counter key:
//   day:<YYYY-MM-DD>:<scope>    spentUsd + reservedUsd for one UTC day
//   win:<source>:<windowStart>  admitted turns in one rate window
// Every write is a single atomic findOneAndUpdate whose filter carries the
// limit check, so any number of app instances share one limit. New
// collection; nothing existing is migrated. The TTL index only garbage
// collects old counters.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  kind: { type: String, enum: ['day', 'window'], required: true },
  spentUsd: { type: Number, default: 0 },
  reservedUsd: { type: Number, default: 0 },
  count: { type: Number, default: 0 },
  createdAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false, collection: 'trailie_generation_budget' });

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.TrailieGenerationBudget
  || mongoose.model('TrailieGenerationBudget', schema);
