const mongoose = require('mongoose');

const propertyDocumentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    docType: { type: String, default: 'PDF', trim: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const propertySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    category: {
      type: String,
      enum: ['Featured', 'Residential', 'Commercial', 'Mixed-Use', 'Logistics'],
      default: 'Residential',
    },
    price: { type: Number, required: true, min: 100 },
    imageUrl: { type: String, required: true },
    documents: [propertyDocumentSchema],
    availabilityStatus: {
      type: String,
      enum: ['available', 'limited', 'sold_out'],
      default: 'available',
    },
    totalUnits: { type: Number, default: 500, min: 1 },
    isArchived: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Property', propertySchema);
