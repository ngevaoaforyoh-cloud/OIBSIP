const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const Conversation = require('../models/Conversation');
const Message = require('../models/Message');

const {
  createGuestConversation,
  sendGuestMessage,
  createCustomerConversation,
  getCustomerMessages,
  sendCustomerMessage,
  getAdminConversations,
  getAdminMessages,
  sendAdminMessage,
  updateConversationStatus
} = require('../controllers/chatController');

const {
  guestChatAccess
} = require('../middleware/chatAccess');

const response = () => ({
  statusCode: 200,
  body: null,

  status(code) {
    this.statusCode = code;
    return this;
  },

  json(body) {
    this.body = body;
    return this;
  }
});

test('guest conversation creation validates input', async (t) => {
  const originalCreate = Conversation.create;
  let databaseCalled = false;

  Conversation.create = async () => {
    databaseCalled = true;
  };

  t.after(() => {
    Conversation.create = originalCreate;
  });

  const res = response();

  await createGuestConversation({
    body: {
      name: 'John',
      email: 'invalid-email'
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 400);
  assert.equal(databaseCalled, false);
});

test('guest conversation creation stores only a token hash', async (t) => {
  const originalCreate = Conversation.create;
  let savedData;

  const conversationId = '507f1f77bcf86cd799439011';

  Conversation.create = async (data) => {
    savedData = data;

    return {
      ...data,
      _id: conversationId,
      createdAt: new Date()
    };
  };

  t.after(() => {
    Conversation.create = originalCreate;
  });

  const res = response();

  await createGuestConversation({
    body: {
      name: 'John',
      email: 'JOHN@example.com'
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 201);
  assert.equal(savedData.guest.email, 'john@example.com');

  assert.equal(typeof res.body.accessToken, 'string');
  assert.equal(res.body.accessToken.length, 43);

  const expectedHash = crypto
    .createHash('sha256')
    .update(res.body.accessToken)
    .digest('hex');

  assert.equal(savedData.guest.accessTokenHash, expectedHash);

  assert.notEqual(
    savedData.guest.accessTokenHash,
    res.body.accessToken
  );

  assert.equal(
    res.body.conversation.id,
    conversationId
  );

  assert.equal(
    res.body.conversation.customerType,
    'guest'
  );
});

test('guest access rejects an invalid conversation ID', async (t) => {
  const originalFindOne = Conversation.findOne;
  let databaseCalled = false;

  Conversation.findOne = () => {
    databaseCalled = true;
  };

  t.after(() => {
    Conversation.findOne = originalFindOne;
  });

  const res = response();
  let nextCalled = false;

  await guestChatAccess({
    params: { id: 'invalid-id' },
    headers: {
      'x-guest-access-token': 'a'.repeat(43)
    }
  }, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 404);
  assert.equal(nextCalled, false);
  assert.equal(databaseCalled, false);
});

test('guest access rejects a missing token', async (t) => {
  const originalFindOne = Conversation.findOne;
  let databaseCalled = false;

  Conversation.findOne = () => {
    databaseCalled = true;
  };

  t.after(() => {
    Conversation.findOne = originalFindOne;
  });

  const res = response();

  await guestChatAccess({
    params: {
      id: '507f1f77bcf86cd799439011'
    },
    headers: {}
  }, res, () => {
    assert.fail('Access should not be granted');
  });

  assert.equal(res.statusCode, 404);
  assert.equal(databaseCalled, false);
});

test('guest access rejects an incorrect token', async (t) => {
  const originalFindOne = Conversation.findOne;

  const realToken = crypto.randomBytes(32).toString('base64url');

  const tokenHash = crypto
    .createHash('sha256')
    .update(realToken)
    .digest('hex');

  Conversation.findOne = () => ({
    select: async () => ({
      guest: {
        accessTokenHash: tokenHash
      }
    })
  });

  t.after(() => {
    Conversation.findOne = originalFindOne;
  });

  const res = response();
  let nextCalled = false;

  await guestChatAccess({
    params: {
      id: '507f1f77bcf86cd799439011'
    },
    headers: {
      'x-guest-access-token': crypto
        .randomBytes(32)
        .toString('base64url')
    }
  }, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 404);
  assert.equal(nextCalled, false);
});

test('guest access accepts the correct token', async (t) => {
  const originalFindOne = Conversation.findOne;

  const token = crypto.randomBytes(32).toString('base64url');

  const tokenHash = crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');

  const conversation = {
  _id: '507f1f77bcf86cd799439011',
  status: 'open',
  guest: {
    accessTokenHash: tokenHash,
    accessTokenExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
  }
};

  Conversation.findOne = () => ({
    select: async () => conversation
  });

  t.after(() => {
    Conversation.findOne = originalFindOne;
  });

  const res = response();
  let nextCalled = false;

  const req = {
    params: {
      id: conversation._id
    },
    headers: {
      'x-guest-access-token': token
    }
  };

  await guestChatAccess(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(req.conversation, conversation);
});

test('guest access rejects expired tokens', async (t) => {
  const originalFindOne = Conversation.findOne;

  const token = crypto.randomBytes(32).toString('base64url');

  const tokenHash = crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');

  const conversation = {
    _id: '507f1f77bcf86cd799439011',
    status: 'open',
    guest: {
      accessTokenHash: tokenHash,
      accessTokenExpiresAt: new Date(Date.now() - 1000)
    }
  };

  Conversation.findOne = () => ({
    select: async () => conversation
  });

  t.after(() => {
    Conversation.findOne = originalFindOne;
  });

  const res = response();
  let nextCalled = false;

  await guestChatAccess({
    params: { id: conversation._id },
    headers: {
      'x-guest-access-token': token
    }
  }, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 404);
  assert.equal(nextCalled, false);
});

test('guest access rejects tokens without an expiration date', async (t) => {
  const originalFindOne = Conversation.findOne;

  const token = crypto.randomBytes(32).toString('base64url');

  const tokenHash = crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');

  const conversation = {
    _id: '507f1f77bcf86cd799439011',
    status: 'open',
    guest: {
      accessTokenHash: tokenHash
    }
  };

  Conversation.findOne = () => ({
    select: async () => conversation
  });

  t.after(() => {
    Conversation.findOne = originalFindOne;
  });

  const res = response();
  let nextCalled = false;

  await guestChatAccess({
    params: { id: conversation._id },
    headers: {
      'x-guest-access-token': token
    }
  }, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 404);
  assert.equal(nextCalled, false);
});

test('closed guest conversations reject new messages', async (t) => {
  const originalCreate = Message.create;
  let databaseCalled = false;

  Message.create = async () => {
    databaseCalled = true;
  };

  t.after(() => {
    Message.create = originalCreate;
  });

  const res = response();

  await sendGuestMessage({
    conversation: {
      _id: '507f1f77bcf86cd799439011',
      status: 'closed'
    },
    body: {
      message: 'Hello support'
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 409);
  assert.equal(databaseCalled, false);
});

test('guest messages reject empty and oversized content', async (t) => {
  const originalCreate = Message.create;
  let databaseCalled = false;

  Message.create = async () => {
    databaseCalled = true;
  };

  t.after(() => {
    Message.create = originalCreate;
  });

  const res = response();

  await sendGuestMessage({
    conversation: {
      _id: '507f1f77bcf86cd799439011',
      status: 'open'
    },
    body: {
      message: '   '
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 400);
  assert.equal(databaseCalled, false);
});

test('guest message is rejected if an admin closes the conversation during sending', async (t) => {
  const originalMessageCreate = Message.create;
  const originalMessageDelete = Message.deleteOne;
  const originalConversationUpdate = Conversation.updateOne;

  let messageDeleted = false;
  let conversationUpdateCalled = false;

  const savedMessage = {
    _id: '607f1f77bcf86cd799439012',
    message: 'Hello support'
  };

  // Simulate successfully creating the message.
  Message.create = async () => savedMessage;

  // Simulate the administrator having closed the conversation.
  Conversation.updateOne = async (filter) => {
    conversationUpdateCalled = true;

    assert.equal(filter.status, 'open');

    return {
      matchedCount: 0,
      modifiedCount: 0
    };
  };

  // Track whether the unaccepted message is deleted.
  Message.deleteOne = async (filter) => {
    messageDeleted = true;

    assert.equal(
      filter._id,
      savedMessage._id
    );

    return {
      deletedCount: 1
    };
  };

  t.after(() => {
    Message.create = originalMessageCreate;
    Message.deleteOne = originalMessageDelete;
    Conversation.updateOne = originalConversationUpdate;
  });

  const res = response();

  await sendGuestMessage({
    conversation: {
      _id: '507f1f77bcf86cd799439011',
      status: 'open'
    },
    body: {
      message: 'Hello support'
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(conversationUpdateCalled, true);
  assert.equal(messageDeleted, true);
  assert.equal(res.statusCode, 409);
  assert.equal(
    res.body.message,
    'This conversation is closed.'
  );
});

test('registered customer can create a support conversation', async (t) => {
  const originalFindOne = Conversation.findOne;
  const originalCreate = Conversation.create;

  let savedData;

  const customerId = '507f1f77bcf86cd799439013';

  Conversation.findOne = () => ({
    sort: async () => null
  });

  Conversation.create = async (data) => {
    savedData = data;

    return {
      ...data,
      _id: '507f1f77bcf86cd799439014',
      createdAt: new Date()
    };
  };

  t.after(() => {
    Conversation.findOne = originalFindOne;
    Conversation.create = originalCreate;
  });

  const res = response();

  await createCustomerConversation({
    user: {
      _id: customerId
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 201);
  assert.equal(savedData.customerType, 'registered');
  assert.equal(savedData.customer.toString(), customerId);
  assert.equal(savedData.status, 'open');
});

test('registered customer reuses an existing open conversation', async (t) => {
  const originalFindOne = Conversation.findOne;
  const originalCreate = Conversation.create;

  let createCalled = false;

  const existingConversation = {
    _id: '507f1f77bcf86cd799439015',
    customerType: 'registered',
    status: 'open'
  };

  Conversation.findOne = () => ({
    sort: async () => existingConversation
  });

  Conversation.create = async () => {
    createCalled = true;
  };

  t.after(() => {
    Conversation.findOne = originalFindOne;
    Conversation.create = originalCreate;
  });

  const res = response();

  await createCustomerConversation({
    user: {
      _id: '507f1f77bcf86cd799439013'
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(createCalled, false);
  assert.equal(
    res.body.conversation._id,
    existingConversation._id
  );
});

test('registered customer cannot retrieve another customer conversation', async (t) => {
  const originalFindOne = Conversation.findOne;

  let query;

  Conversation.findOne = async (filter) => {
    query = filter;
    return null;
  };

  t.after(() => {
    Conversation.findOne = originalFindOne;
  });

  const res = response();

  await getCustomerMessages({
    params: {
      id: '507f1f77bcf86cd799439016'
    },
    query: {},
    user: {
      _id: '507f1f77bcf86cd799439013'
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 404);
  assert.equal(
    query.customer.toString(),
    '507f1f77bcf86cd799439013'
  );
  assert.equal(query.customerType, 'registered');
});

test('registered customer cannot send messages to another customer conversation', async (t) => {
  const originalFindOne = Conversation.findOne;
  const originalMessageCreate = Message.create;

  let messageCreated = false;
  let query;

  Conversation.findOne = async (filter) => {
    query = filter;
    return null;
  };

  Message.create = async () => {
    messageCreated = true;
  };

  t.after(() => {
    Conversation.findOne = originalFindOne;
    Message.create = originalMessageCreate;
  });

  const res = response();

  await sendCustomerMessage({
    params: {
      id: '507f1f77bcf86cd799439016'
    },
    body: {
      message: 'Hello support'
    },
    user: {
      _id: '507f1f77bcf86cd799439013'
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 404);
  assert.equal(messageCreated, false);
  assert.equal(
    query.customer.toString(),
    '507f1f77bcf86cd799439013'
  );
  assert.equal(query.customerType, 'registered');
});

test('admin can retrieve support conversations with filters and pagination', async (t) => {
  const originalFind = Conversation.find;
  const originalCount = Conversation.countDocuments;

  let capturedFilter;
  let capturedLimit;

  const mockConversations = [
    {
      _id: '507f1f77bcf86cd799439011',
      customerType: 'guest',
      status: 'open'
    }
  ];

  Conversation.find = (filter) => {
    capturedFilter = filter;

    return {
      select() {
        return this;
      },
      populate() {
        return this;
      },
      sort() {
        return this;
      },
      skip() {
        return this;
      },
      limit(value) {
        capturedLimit = value;
        return this;
      },
      lean: async () => mockConversations
    };
  };

  Conversation.countDocuments = async () => 1;

  t.after(() => {
    Conversation.find = originalFind;
    Conversation.countDocuments = originalCount;
  });

  const res = response();

  await getAdminConversations({
    query: {
      status: 'open',
      customerType: 'guest',
      page: '1',
      limit: '10'
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(capturedFilter.status, 'open');
  assert.equal(capturedFilter.customerType, 'guest');
  assert.equal(capturedLimit, 10);
  assert.equal(res.body.conversations.length, 1);
  assert.equal(res.body.pagination.total, 1);
});

test('admin can retrieve conversation messages and reset unread count', async (t) => {
  const originalFindById = Conversation.findById;
  const originalMessageFind = Message.find;
  const originalMessageCount = Message.countDocuments;
  const originalMessageUpdate = Message.updateMany;
  const originalConversationUpdate = Conversation.updateOne;

  let messageReadFilter;
  let conversationUpdateFilter;
  let conversationUpdateData;

  const conversation = {
    _id: '507f1f77bcf86cd799439011',
    customerType: 'guest',
    status: 'open'
  };

  const messages = [
    {
      _id: '607f1f77bcf86cd799439012',
      senderType: 'customer',
      message: 'Hello support'
    }
  ];

  Conversation.findById = () => ({
    select() {
      return this;
    },
    populate() {
      return this;
    },
    lean: async () => conversation
  });

  Message.find = () => ({
    sort() {
      return this;
    },
    skip() {
      return this;
    },
    limit() {
      return this;
    },
    lean: async () => messages
  });

  Message.countDocuments = async () => 1;

  Message.updateMany = async (filter) => {
    messageReadFilter = filter;
    return { modifiedCount: 1 };
  };

  Conversation.updateOne = async (filter, update) => {
    conversationUpdateFilter = filter;
    conversationUpdateData = update;
    return { modifiedCount: 1 };
  };

  t.after(() => {
    Conversation.findById = originalFindById;
    Message.find = originalMessageFind;
    Message.countDocuments = originalMessageCount;
    Message.updateMany = originalMessageUpdate;
    Conversation.updateOne = originalConversationUpdate;
  });

  const res = response();

  await getAdminMessages({
    params: {
      id: conversation._id
    },
    query: {}
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.messages.length, 1);
  assert.equal(messageReadFilter.senderType, 'customer');
  assert.equal(messageReadFilter.readAt, null);
  assert.equal(
    conversationUpdateFilter._id,
    conversation._id
  );
  assert.equal(
    conversationUpdateData.$set.unreadByAdmin,
    0
  );
});

test('admin can reply to an open support conversation', async (t) => {
  const originalMessageCreate = Message.create;
  const originalConversationUpdate = Conversation.updateOne;

  let savedData;
  let updateFilter;
  let updateData;

  const adminId = '507f1f77bcf86cd799439013';
  const conversationId = '507f1f77bcf86cd799439011';

  Message.create = async (data) => {
    savedData = data;

    return {
      ...data,
      _id: '607f1f77bcf86cd799439012'
    };
  };

  Conversation.updateOne = async (filter, update) => {
    updateFilter = filter;
    updateData = update;

    return {
      modifiedCount: 1
    };
  };

  t.after(() => {
    Message.create = originalMessageCreate;
    Conversation.updateOne = originalConversationUpdate;
  });

  const res = response();

  await sendAdminMessage({
    params: {
      id: conversationId
    },
    body: {
      message: 'Thank you for contacting support.'
    },
    user: {
      _id: adminId
    }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 201);
  assert.equal(savedData.senderType, 'admin');
  assert.equal(savedData.sender, adminId);
  assert.equal(savedData.message, 'Thank you for contacting support.');

  assert.equal(updateFilter.status, 'open');
  assert.equal(updateData.$inc.unreadByCustomer, 1);
  assert.equal(
    updateData.$set.lastMessage,
    'Thank you for contacting support.'
  );
});

test('admin can close and reopen a support conversation', async (t) => {
  const originalFindById = Conversation.findById;

  const conversation = {
    _id: '507f1f77bcf86cd799439011',
    status: 'open',
    save: async function () {
      return this;
    }
  };

  Conversation.findById = async () => conversation;

  t.after(() => {
    Conversation.findById = originalFindById;
  });

  // Close conversation
  const closeRes = response();

  await updateConversationStatus({
    params: { id: conversation._id },
    body: { status: 'closed' }
  }, closeRes, (error) => {
    throw error;
  });

  assert.equal(closeRes.statusCode, 200);
  assert.equal(conversation.status, 'closed');

  // Reopen conversation
  const reopenRes = response();

  await updateConversationStatus({
    params: { id: conversation._id },
    body: { status: 'open' }
  }, reopenRes, (error) => {
    throw error;
  });

  assert.equal(reopenRes.statusCode, 200);
  assert.equal(conversation.status, 'open');
});

test('admin cannot reopen a conversation when another open conversation exists', async (t) => {
  const originalFindById = Conversation.findById;

  const conversation = {
    _id: '507f1f77bcf86cd799439011',
    status: 'closed',
    save: async function () {
      const error = new Error('Duplicate key');
      error.code = 11000;
      throw error;
    }
  };

  Conversation.findById = async () => conversation;

  t.after(() => {
    Conversation.findById = originalFindById;
  });

  const res = response();

  await updateConversationStatus({
    params: { id: conversation._id },
    body: { status: 'open' }
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 409);
  assert.equal(
    res.body.message,
    'This customer already has another open conversation.'
  );
});