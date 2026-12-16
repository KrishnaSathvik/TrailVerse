'use strict';

const mongoose = require('mongoose');

// One document per admitted Trailie turn while budget enforcement is on.
// status moves active -> settled (normal end) or active -> expired (crash
// recovery) with a single conditional update, so counters are adjusted at
// most once per reservation. Holds no prompt, user id or trip content.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  source: { type: String, required: true },
  status: { type: String, enum: ['active', 'settled', 'expired'], required: true },
  holds: [{ _id: false, key: { type: String, required: true }, amountUsd: { type: Number, required: true } }],
  chargedUsd: { type: Number, default: null },
  createdAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  purgeAt: { type: Date, required: true },
}, { versionKey: false, collection: 'trailie_generation_reservations' });

schema.index({ status: 1, expiresAt: 1 });
schema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.TrailieGenerationReservation
  || mongoose.model('TrailieGenerationReservation', schema);
