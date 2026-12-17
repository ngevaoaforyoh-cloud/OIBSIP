const mongoose = require('mongoose');

const securityLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
      default: null,
      index: true
    },

    event: {
      type: String,
      enum: [
        'PASSWORD_CHANGE_SUCCESS',
        'PASSWORD_CHANGE_FAILED',
        'LOGIN_SUCCESS',
        'LOGIN_FAILED'
      ],
      required: true
    },

    outcome: {
      type: String,
      enum: ['SUCCESS', 'FAILURE'],
      required: true
    },

    ipAddress: {
      type: String,
      default: 'Unknown'
    },

    userAgent: {
      type: String,
      default: 'Unknown'
    },

    details: {
      type: String,
      maxlength: 200,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('SecurityLog', securityLogSchema);