const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const { isEmail } = require('../middleware/requestSecurity');


const emitSupportEvent = (req, conversationId, event, payload) => {
  try {
    const io = req.app?.get?.('io');

    // Socket.IO is optional in isolated controller tests.
    if (
      !io ||
      typeof io.to !== 'function'
    ) {
      return;
    }

    const conversationRoom = `support:conversation:${conversationId}`;
    const conversationTarget = io.to(conversationRoom);

    if (typeof conversationTarget?.emit === 'function') {
      conversationTarget.emit(event, payload);
    }

    const adminTarget = io.to('support:admins');

    if (typeof adminTarget?.emit === 'function') {
      adminTarget.emit('support:conversation-updated', {
        conversationId: String(conversationId),
        ...payload
      });
    }
  } catch (error) {
    console.error('[Chat] Socket notification failed:', error.message);
  }
};
const createGuestConversation = async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string'
      ? req.body.name.trim()
      : '';

    const email = typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : '';

    if (!name || name.length > 80) {
      return res.status(400).json({
        message: 'Please provide a name between 1 and 80 characters.'
      });
    }

    if (!isEmail(email)) {
      return res.status(400).json({
        message: 'Please provide a valid email address.'
      });
    }

    const accessToken = crypto.randomBytes(32).toString('base64url');

    const accessTokenHash = crypto
      .createHash('sha256')
      .update(accessToken)
      .digest('hex');
      const accessTokenExpiresAt = new Date(
     Date.now() + 30 * 24 * 60 * 60 * 1000
     );

    const conversation = await Conversation.create({
  customerType: 'guest',
  guest: {
    name,
    email,
    accessTokenHash,
    accessTokenExpiresAt
  },
  status: 'open',
  lastMessage: '',
  unreadByAdmin: 0,
  unreadByCustomer: 0
});
    return res.status(201).json({
      message: 'Your support conversation has been created.',
      conversation: {
        id: conversation._id,
        customerType: conversation.customerType,
        status: conversation.status,
        createdAt: conversation.createdAt
      },
      accessToken
    });
  } catch (error) {
    next(error);
  }
};

const getGuestMessages = async (req, res, next) => {
  try {
    const conversation = req.conversation;

    const page = Math.max(
      1,
      Number.parseInt(req.query.page, 10) || 1
    );

    const limit = 50;
    const skip = (page - 1) * limit;

    const [messages, total] = await Promise.all([
      Message.find({ conversation: conversation._id })
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Message.countDocuments({
        conversation: conversation._id
      })
    ]);

    await Message.updateMany(
      {
        conversation: conversation._id,
        senderType: 'admin',
        readAt: null
      },
      {
        $set: { readAt: new Date() }
      }
    );

    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { unreadByCustomer: 0 } }
    );

    return res.json({
      conversation: {
        id: conversation._id,
        status: conversation.status,
        customerType: 'guest'
      },
      messages,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    next(error);
  }
};

const sendGuestMessage = async (req, res, next) => {
  let savedMessage = null;

  try {
    const conversation = req.conversation;

    if (conversation.status !== 'open') {
      return res.status(409).json({
        message: 'This conversation is closed.'
      });
    }

    const message = typeof req.body?.message === 'string'
      ? req.body.message.trim()
      : '';

    if (!message || message.length > 2000) {
      return res.status(400).json({
        message: 'Message must contain between 1 and 2000 characters.'
      });
    }

    savedMessage = await Message.create({
      conversation: conversation._id,
      senderType: 'customer',
      sender: null,
      message
    });

    const updateResult = await Conversation.updateOne(
      {
        _id: conversation._id,
        customerType: 'guest',
        status: 'open'
      },
      {
        $set: {
          lastMessage: message.slice(0, 1000),
          lastMessageAt: new Date()
        },
        $inc: {
          unreadByAdmin: 1
        }
      }
    );

    if (updateResult.modifiedCount !== 1) {
      await Message.deleteOne({ _id: savedMessage._id });

      return res.status(409).json({
        message: 'This conversation is closed.'
      });
    }
    emitSupportEvent(
  req,
  conversation._id,
  'support:message',
  {
    conversationId: conversation._id.toString(),
    message: savedMessage
  }
);
  return res.status(201).json({
      message: 'Message sent successfully.',
      data: savedMessage
    });
  } catch (error) {
    if (savedMessage?._id) {
      try {
        await Message.deleteOne({ _id: savedMessage._id });
      } catch (cleanupError) {
        console.error(
          '[Chat] Failed to clean up an unaccepted message:',
          cleanupError.message
        );
      }
    }
     next(error);
  }
};

// --------------------------------------------------
// REGISTERED CUSTOMER SUPPORT
// --------------------------------------------------

const createCustomerConversation = async (req, res, next) => {
  try {
    const customerId = req.user._id;

    const existingConversation = await Conversation.findOne({
      customerType: 'registered',
      customer: customerId,
      status: 'open'
    }).sort({ updatedAt: -1 });

    if (existingConversation) {
      return res.status(200).json({
        message: 'You already have an open support conversation.',
        conversation: existingConversation
      });
    }

    try {
      const conversation = await Conversation.create({
        customerType: 'registered',
        customer: customerId,
        status: 'open',
        lastMessage: '',
        unreadByAdmin: 0,
        unreadByCustomer: 0
      });

      return res.status(201).json({
        message: 'Your support conversation has been created.',
        conversation
      });
    } catch (error) {
      // Another simultaneous request may have created the conversation.
      if (error.code === 11000) {
        const existing = await Conversation.findOne({
          customerType: 'registered',
          customer: customerId,
          status: 'open'
        });

        if (existing) {
          return res.status(200).json({
            message: 'You already have an open support conversation.',
            conversation: existing
          });
        }
      }

      throw error;
    }
  } catch (error) {
    next(error);
  }
};

const getCustomerConversations = async (req, res, next) => {
  try {
    const conversations = await Conversation.find({
      customerType: 'registered',
      customer: req.user._id
    })
      .sort({ updatedAt: -1 })
      .select('-guest.accessTokenHash')
      .lean();

    return res.json({
      conversations
    });
  } catch (error) {
    next(error);
  }
};

const getCustomerMessages = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Ownership is checked in the database query itself.
    const conversation = await Conversation.findOne({
      _id: id,
      customerType: 'registered',
      customer: req.user._id
    });

    if (!conversation) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    const page = Math.max(
      1,
      Number.parseInt(req.query.page, 10) || 1
    );

    const limit = 50;
    const skip = (page - 1) * limit;

    const [messages, total] = await Promise.all([
      Message.find({ conversation: conversation._id })
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Message.countDocuments({
        conversation: conversation._id
      })
    ]);

    await Message.updateMany(
      {
        conversation: conversation._id,
        senderType: 'admin',
        readAt: null
      },
      {
        $set: { readAt: new Date() }
      }
    );

    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { unreadByCustomer: 0 } }
    );

    return res.json({
      conversation: {
        id: conversation._id,
        status: conversation.status,
        customerType: conversation.customerType
      },
      messages,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    next(error);
  }
};

const sendCustomerMessage = async (req, res, next) => {
  let savedMessage = null;

  try {
    const message = typeof req.body?.message === 'string'
      ? req.body.message.trim()
      : '';

    if (!message || message.length > 2000) {
      return res.status(400).json({
        message: 'Message must contain between 1 and 2000 characters.'
      });
    }

    const conversation = await Conversation.findOne({
      _id: req.params.id,
      customerType: 'registered',
      customer: req.user._id
    });

    if (!conversation) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    if (conversation.status !== 'open') {
      return res.status(409).json({
        message: 'This conversation is closed.'
      });
    }

    savedMessage = await Message.create({
      conversation: conversation._id,
      senderType: 'customer',
      sender: req.user._id,
      message
    });

    const updateResult = await Conversation.updateOne(
      {
        _id: conversation._id,
        customerType: 'registered',
        customer: req.user._id,
        status: 'open'
      },
      {
        $set: {
          lastMessage: message.slice(0, 1000),
          lastMessageAt: new Date()
        },
        $inc: {
          unreadByAdmin: 1
        }
      }
    );

    if (updateResult.modifiedCount !== 1) {
      await Message.deleteOne({ _id: savedMessage._id });

      return res.status(409).json({
        message: 'This conversation is closed.'
      });
    }
    emitSupportEvent(
  req,
  conversation._id,
  'support:message',
  {
    conversationId: conversation._id.toString(),
    message: savedMessage
  }
);

    return res.status(201).json({
      message: 'Message sent successfully.',
      data: savedMessage
    });
  } catch (error) {
    if (savedMessage?._id) {
      try {
        await Message.deleteOne({ _id: savedMessage._id });
      } catch (cleanupError) {
        console.error(
          '[Chat] Failed to clean up an unaccepted message:',
          cleanupError.message
        );
      }
    }

    next(error);
  }
};
// --------------------------------------------------
// ADMIN SUPPORT
// --------------------------------------------------

// GET ALL SUPPORT CONVERSATIONS
const getAdminConversations = async (req, res, next) => {
  try {
    const page = Math.max(
      1,
      Number.parseInt(req.query.page, 10) || 1
    );

    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 20)
    );

    const skip = (page - 1) * limit;

    const filter = {};

    if (req.query.status) {
      if (!['open', 'closed'].includes(req.query.status)) {
        return res.status(400).json({
          message: 'Invalid conversation status.'
        });
      }

      filter.status = req.query.status;
    }

    if (
      req.query.customerType &&
      !['guest', 'registered'].includes(req.query.customerType)
    ) {
      return res.status(400).json({
        message: 'Invalid customer type.'
      });
    }

    if (req.query.customerType) {
      filter.customerType = req.query.customerType;
    }

    const [conversations, total] = await Promise.all([
      Conversation.find(filter)
        .select('-guest.accessTokenHash')
        .populate('customer', 'name email phone')
        .sort({ lastMessageAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Conversation.countDocuments(filter)
    ]);

    return res.json({
      conversations,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    next(error);
  }
};

// GET SUPPORT DASHBOARD STATISTICS
const getAdminSupportStatistics = async (req, res, next) => {
  try {
    const [
      totalConversations,
      openConversations,
      closedConversations,
      unreadConversations,
      unreadMessages
    ] = await Promise.all([
      Conversation.countDocuments(),

      Conversation.countDocuments({
        status: 'open'
      }),

      Conversation.countDocuments({
        status: 'closed'
      }),

      Conversation.countDocuments({
        unreadByAdmin: { $gt: 0 }
      }),

      Conversation.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: '$unreadByAdmin' }
          }
        }
      ])
    ]);

    return res.json({
      totalConversations,
      openConversations,
      closedConversations,
      unreadConversations,
      unreadMessages: unreadMessages[0]?.total || 0
    });
  } catch (error) {
    next(error);
  }
};
// GET MESSAGES FOR A CONVERSATION
const getAdminMessages = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid conversation ID.'
      });
    }

    const conversation = await Conversation.findById(id)
      .select('-guest.accessTokenHash')
      .populate('customer', 'name email phone')
      .lean();

    if (!conversation) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    const page = Math.max(
      1,
      Number.parseInt(req.query.page, 10) || 1
    );

    const limit = 50;
    const skip = (page - 1) * limit;

    const [messages, total] = await Promise.all([
      Message.find({ conversation: id })
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Message.countDocuments({ conversation: id })
    ]);

    await Message.updateMany(
      {
        conversation: id,
        senderType: 'customer',
        readAt: null
      },
      {
        $set: { readAt: new Date() }
      }
    );

    await Conversation.updateOne(
      { _id: id },
      { $set: { unreadByAdmin: 0 } }
    );

    return res.json({
      conversation,
      messages,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    next(error);
  }
};


// SEND ADMIN REPLY
const sendAdminMessage = async (req, res, next) => {
  let savedMessage = null;

  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid conversation ID.'
      });
    }

    const message = typeof req.body?.message === 'string'
      ? req.body.message.trim()
      : '';

    if (!message || message.length > 2000) {
      return res.status(400).json({
        message: 'Message must contain between 1 and 2000 characters.'
      });
    }

    savedMessage = await Message.create({
      conversation: id,
      senderType: 'admin',
      sender: req.user._id,
      message
    });

    const updateResult = await Conversation.updateOne(
      {
        _id: id,
        status: 'open'
      },
      {
        $set: {
          lastMessage: message.slice(0, 1000),
          lastMessageAt: new Date()
        },
        $inc: {
          unreadByCustomer: 1
        }
      }
    );

    if (updateResult.modifiedCount !== 1) {
      await Message.deleteOne({ _id: savedMessage._id });

      return res.status(409).json({
        message: 'Conversation not found or is closed.'
      });
    }
    emitSupportEvent(
  req,
  id,
  'support:message',
  {
    conversationId: String(id),
    message: savedMessage
  }
);

    return res.status(201).json({
      message: 'Admin reply sent successfully.',
      data: savedMessage
    });
  } catch (error) {
    if (savedMessage?._id) {
      try {
        await Message.deleteOne({ _id: savedMessage._id });
      } catch (cleanupError) {
        console.error(
          '[Chat] Failed to clean up an unaccepted admin message:',
          cleanupError.message
        );
      }
    }

    next(error);
  }
};


// CLOSE OR REOPEN A CONVERSATION
const updateConversationStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid conversation ID.'
      });
    }

    if (!['open', 'closed'].includes(status)) {
      return res.status(400).json({
        message: 'Status must be either open or closed.'
      });
    }

    const conversation = await Conversation.findById(id);

    if (!conversation) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    try {
     conversation.status = status;
await conversation.save();
} catch (error) {
  // Reopening a registered conversation may conflict
  // with the unique open-conversation index.
  if (error.code === 11000) {
    return res.status(409).json({
      message: 'This customer already has another open conversation.'
    });
  }

  throw error;
}

emitSupportEvent(
  req,
  conversation._id,
  'support:status-updated',
  {
    conversationId: conversation._id.toString(),
    status: conversation.status
  }
);

return res.json({      message: `Conversation ${status} successfully.`,
      conversation: {
        id: conversation._id,
        status: conversation.status
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createGuestConversation,
  getGuestMessages,
  sendGuestMessage,

  createCustomerConversation,
  getCustomerConversations,
  getCustomerMessages,
  sendCustomerMessage,

  getAdminConversations,
  getAdminSupportStatistics,
  getAdminMessages,
  sendAdminMessage,
  updateConversationStatus
};
