const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  conversation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true,
    index: true
  },

  senderType: {
    type: String,
    enum: ['customer', 'admin'],
    required: true
  },

  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },

  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2000
  },

  readAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true,
  bufferCommands: false
});

messageSchema.index({ conversation: 1, createdAt: 1 });

module.exports = mongoose.model('Message', messageSchema);