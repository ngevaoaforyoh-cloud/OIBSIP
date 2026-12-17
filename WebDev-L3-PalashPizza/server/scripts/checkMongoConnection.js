const path = require('node:path');
const envPath = path.join(__dirname, '..', '.env');
const inheritedMongoUri = process.env.MONGO_URI;
const dotenvResult = require('dotenv').config({ path: envPath, quiet: true });

const mongoose = require('mongoose');
const { MongoClient } = require('mongodb');
const connectDB = require('../config/db');
const { getAuthSource, getDatabaseName, configureMongoDns } = connectDB;

function inspectUri(uri) {
  try {
    const parsed = new URL(uri);
    const authority = uri.match(/^mongodb(?:\+srv)?:\/\/([^/?#]*)/i)?.[1] || '';
    const at = authority.lastIndexOf('@');
    const userInfo = at >= 0 ? authority.slice(0, at) : '';
    const colon = userInfo.indexOf(':');
    const rawUsername = colon >= 0 ? userInfo.slice(0, colon) : userInfo;
    const rawPassword = colon >= 0 ? userInfo.slice(colon + 1) : '';
    const options = { dbName: getDatabaseName(uri), serverSelectionTimeoutMS: 3000 };
    const authSourceOption = getAuthSource(uri);
    if (authSourceOption) options.authSource = authSourceOption;

    const client = new MongoClient(uri, options);
    const driverUsername = client.options.credentials?.username;
    const driverPassword = client.options.credentials?.password;
    let decodedPassword;
    try { decodedPassword = decodeURIComponent(parsed.password); } catch { decodedPassword = null; }
    const encodingValid = Boolean(parsed.password)
      && !/[$:/?#\[\]@\s]/.test(rawPassword)
      && !/%(?![a-f\d]{2})/i.test(rawPassword)
      && decodedPassword !== null
      && driverPassword === decodedPassword;
    const usernamePassed = Boolean(parsed.username)
      && driverUsername === decodeURIComponent(parsed.username)
      && rawUsername.length > 0;
    const result = {
      usernamePresent: Boolean(driverUsername),
      usernamePassed,
      passwordPresent: Boolean(driverPassword),
      passwordEncodingValid: encodingValid,
      passwordDecodedOnce: driverPassword === decodedPassword,
      residualEscapePattern: typeof driverPassword === 'string' && /%[a-f\d]{2}/i.test(driverPassword),
      authSource: client.options.credentials?.source || 'not configured',
      host: parsed.hostname.toLowerCase(),
    };
    client.close().catch(() => {});
    return result;
  } catch {
    return {
      usernamePresent: false,
      usernamePassed: false,
      passwordPresent: false,
      passwordEncodingValid: false,
      passwordDecodedOnce: false,
      residualEscapePattern: false,
      authSource: 'not configured',
      host: '',
    };
  }
}

async function main() {
  const uri = process.env.MONGO_URI || '';
  const state = inspectUri(uri);
  const expectedHost = (process.env.MONGODB_EXPECTED_HOST || '').trim().toLowerCase();
  let authentication = 'not reached';

  if (uri && dotenvResult.error == null) {
    try {
      configureMongoDns();
      const originalLog = console.log;
      console.log = () => {};
      try {
        await connectDB();
        authentication = state.usernamePresent ? 'accepted' : 'connected without URI credentials';
      } finally {
        console.log = originalLog;
      }
    } catch (error) {
      authentication = error.name === 'MongoServerError' && /bad auth|authentication failed/i.test(error.message)
        ? 'rejected'
        : 'not confirmed';
    } finally {
      await mongoose.disconnect().catch(() => {});
    }
  }

  const source = inheritedMongoUri ? 'inherited environment' : 'server/.env';
  console.log(`DOTENV_SOURCE=${dotenvResult.error ? 'load failed' : source}`);
  console.log(`USERNAME_EXISTS=${state.usernamePresent}`);
  console.log(`USERNAME_PASSED_TO_DRIVER=${state.usernamePassed}`);
  console.log(`PASSWORD_EXISTS=${state.passwordPresent}`);
  console.log(`PASSWORD_ENCODING_VALID=${state.passwordEncodingValid}`);
  console.log(`PASSWORD_DECODED_ONCE_BY_DRIVER=${state.passwordDecodedOnce}`);
  console.log(`RESIDUAL_PERCENT_ESCAPE_PATTERN=${state.residualEscapePattern}`);
  console.log(`EFFECTIVE_AUTHSOURCE=${state.authSource}`);
  console.log(`CLUSTER_HOST_MATCHES_EXPECTED=${expectedHost ? state.host === expectedHost : 'expected host not configured'}`);
  console.log(`AUTHENTICATION=${authentication}`);

  if (dotenvResult.error || !uri || authentication === 'rejected' || authentication === 'not confirmed') {
    process.exitCode = 1;
  }
}

main().catch(async () => {
  console.log('DOTENV_SOURCE=load failed');
  console.log('USERNAME_EXISTS=false');
  console.log('USERNAME_PASSED_TO_DRIVER=false');
  console.log('PASSWORD_EXISTS=false');
  console.log('PASSWORD_ENCODING_VALID=false');
  console.log('PASSWORD_DECODED_ONCE_BY_DRIVER=false');
  console.log('RESIDUAL_PERCENT_ESCAPE_PATTERN=false');
  console.log('EFFECTIVE_AUTHSOURCE=not configured');
  console.log(`CLUSTER_HOST_MATCHES_EXPECTED=${process.env.MONGODB_EXPECTED_HOST ? 'false' : 'expected host not configured'}`);
  console.log('AUTHENTICATION=not reached');
  process.exitCode = 1;
}).finally(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect().catch(() => {});
});
