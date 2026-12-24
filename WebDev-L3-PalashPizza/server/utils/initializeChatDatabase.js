const mongoose = require('mongoose');

const Conversation = require('../models/Conversation');
const Message = require('../models/Message');

const initializeChatDatabase = async () => {
  const db = mongoose.connection.db;

  if (!db) {
    throw new Error('MongoDB connection is not available.');
  }

  const models = [
    Conversation,
    Message
  ];

  for (const model of models) {
    const collectionName = model.collection.collectionName;

    const collectionExists = await db
      .listCollections({ name: collectionName }, {
        nameOnly: true
      })
      .hasNext();

    if (!collectionExists) {
      await db.createCollection(collectionName);
      console.log(`[Chat DB] Created collection: ${collectionName}`);
    } else {
      console.log(`[Chat DB] Collection exists: ${collectionName}`);
    }

    await model.createIndexes();

    console.log(`[Chat DB] Indexes verified: ${collectionName}`);
  }

  console.log('[Chat DB] Initialization completed successfully.');
};

module.exports = initializeChatDatabase;