const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
  customerType: {
    type: String,
    enum: ['guest', 'registered'],
    required: true
  },

  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },

  guest: {
  name: {
    type: String,
    trim: true,
    maxlength: 80
  },
  email: {
    type: String,
    lowercase: true,
    trim: true,
    maxlength: 254
  },
  accessTokenHash: {
    type: String,
    select: false
  },
  accessTokenExpiresAt: {
    type: Date,
    default: null
  }
},
  status: {
    type: String,
    enum: ['open', 'closed'],
    default: 'open'
  },

  lastMessage: {
    type: String,
    maxlength: 1000,
    default: ''
  },

  lastMessageAt: {
    type: Date,
    default: Date.now
  },

  unreadByAdmin: {
    type: Number,
    default: 0
  },

  unreadByCustomer: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true,
  bufferCommands: false
});

// Admin inbox: open conversations ordered by latest activity.
conversationSchema.index({
  status: 1,
  lastMessageAt: -1
});

// Customer conversation history.
conversationSchema.index({
  customer: 1,
  updatedAt: -1
});

// Guest conversation lookup.
conversationSchema.index({
  'guest.email': 1
});

// Guarantee one open conversation per registered customer.
conversationSchema.index(
  { customer: 1 },
  {
    unique: true,
    partialFilterExpression: {
      customerType: 'registered',
      status: 'open'
    },
    name: 'unique_open_registered_customer_conversation'
  }
);

module.exports = mongoose.model('Conversation', conversationSchema);