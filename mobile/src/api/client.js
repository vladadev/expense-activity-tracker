import axios from 'axios';
import { API_BASE_URL } from '../config/env';
import { reportError } from '../utils/errorReporting';
import { offerToQueue, queueOwner, serverAnswered } from './offlineHooks';
import { KEY_HEADER, mayWait, newKey } from './queueRules';
import { getActiveHouseholdId, HOUSEHOLD_HEADER } from './activeHousehold';
import { dropMemory } from './memoryCache';
import { answersForm, isRevocation, notifyRevoked, revocationPaused } from './sessionRevoked';
import { canRenew, connect, currentToken, ready, renew, sessionNumber } from './session';
import { isLostMembership, membershipLostPaused, notifyMembershipLost } from './membershipLost';

const client = axios.create({ baseURL: API_BASE_URL });
connect((url, body, config) => client.post(url, body, config));

const RENEWAL = '/auth/refresh';
const TOKENS_ONLY = [RENEWAL, '/auth/session'];

// The same as having no connection, for a request that was never carried out:
// screens fall back to their last copy, and an entry waits in the queue.
const noAnswer = (config) => new axios.AxiosError('Network Error', 'ERR_NETWORK', config);

client.interceptors.request.use(async (config) => {
  // Kept when a request is repeated, so it stays with whoever made it.
  if (config.__owner === undefined) config.__owner = queueOwner();
  // Asks with the long token in its body, and everything else waits for it.
  if (config.url === RENEWAL) return config;

  const session = config.__session ?? sessionNumber();
  config.__session = session;
  await ready();
  // Somebody signed out, or somebody else in, while this waited.
  if (session !== sessionNumber()) throw noAnswer(config);
  const token = currentToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  // Which household this request acts in, stamped on now rather than decided
  // by the server later. A write made offline can sit in the queue for days
  // and go out after its author has switched elsewhere; because the header
  // was written here, at the moment they pressed save, it still lands where
  // they meant it to.
  //
  // A queued request already carries its own header and must keep it. The list
  // of households goes without one: it is about the person, and it is what
  // finds the way out of a household they are no longer in.
  const household = config.noHousehold ? null : getActiveHouseholdId();
  if (household && !config.headers[HOUSEHOLD_HEADER]) {
    config.headers[HOUSEHOLD_HEADER] = household;
  }

  // Numbered on the first attempt already: an answer can be lost after the
  // server has saved the record, and then the repeat is the second one.
  if (mayWait(config) && !config.headers[KEY_HEADER]) {
    const key = newKey();
    if (key) config.headers[KEY_HEADER] = key;
  }
  return config;
});

// Anything that changed data on the server makes every cached answer suspect.
// Working out which entries a given write touched is bookkeeping that goes
// wrong six months later; dropping the lot costs one round trip on the next
// screen and cannot be wrong. Exported because it is the whole rule, and a
// rule worth a comment is worth a test.
export function shouldDropCache(method) {
  const m = (method || '').toLowerCase();
  return m !== '' && m !== 'get' && m !== 'head';
}

const tokenOf = (config) => {
  const sent = config?.headers?.Authorization;
  return typeof sent === 'string' ? sent.replace(/^Bearer /, '') : null;
};

// Whether a refusal may only mean that the short token has run out. Whatever
// the server said about it, the long one is asked before anything is decided:
// an answer can be about a token this phone has replaced in the meantime.
function mayRenew({ config, response }) {
  if (response?.status !== 401 || !config || config.__repeated || config.url === RENEWAL) return false;
  if (!canRenew() || config.__session !== sessionNumber()) return false;
  // A form's own "wrong password" carries no code; a refused token does.
  return !answersForm(config.url) || !!response.data?.code;
}

async function handleFailure(refused) {
  let error = refused;
  let over = false;
  let reason;

  if (mayRenew(refused)) {
    const { config } = refused;
    // Another request may have renewed it since this one went out.
    const outcome = tokenOf(config) === currentToken() ? await renew() : 'renewed';
    if (outcome === 'renewed') return client.request({ ...config, __repeated: true });
    if (outcome && !revocationPaused()) {
      // Said once: hearing it signs the phone out, and the rest find it so.
      over = config.__session === sessionNumber();
      reason = outcome;
    } else {
      error = noAnswer(config);
    }
  } else {
    over = isRevocation({
      status: refused.response?.status,
      url: refused.config?.url,
      sentToken: tokenOf(refused.config),
      currentToken: currentToken(),
      paused: revocationPaused(),
    });
    reason = refused.response?.data?.code;
  }
  if (over) notifyRevoked(reason);
  return fail(error);
}

// Screens catch their own load failures and log them to the console — which
// on a phone goes nowhere. Reporting centrally here covers every request in
// the app without touching each screen, and keeps the noise out of Sentry:
//
//   skipped: no connection, timeouts, 401 (expired session), 4xx (validation)
//   sent:    5xx server faults and anything genuinely unexpected
function fail(error) {
  const status = error.response?.status;

  const sentHousehold = error.config?.headers?.[HOUSEHOLD_HEADER];
  const lost = isLostMembership({
    status,
    code: error.response?.data?.code,
    sentHousehold,
    activeHousehold: getActiveHouseholdId(),
    paused: membershipLostPaused(),
  });
  if (lost) notifyMembershipLost(sentHousehold);
  const isServerFault = status >= 500;
  const isUnexpected = !status && error.code !== 'ECONNABORTED' && error.message !== 'Network Error';

  if (isServerFault || isUnexpected) {
    reportError(error, {
      endpoint: `${error.config?.method?.toUpperCase() || '?'} ${error.config?.url || '?'}`,
      status: status ? String(status) : 'no-response',
    });
  }

  // A write that failed because the phone had no connection is not a failed
  // write — it is one that has not happened yet. Handing it to the queue
  // lets the change stay on screen and go out when the connection returns,
  // instead of being rolled back under someone who did nothing wrong.
  //
  // Only records, and only when there was no response at all: a 4xx means the
  // server saw it and refused, which retrying would not fix. Anything about
  // the account or a household fails here and now, see queueRules.
  const noResponse = !error.response;
  if (noResponse && mayWait(error.config) && !error.config?.__fromQueue && offerToQueue(error.config)) {
    error.queued = true;
  }
  return Promise.reject(error);
}

client.interceptors.response.use((response) => {
  // New tokens are not new data, and they come just as a screen is opening.
  if (shouldDropCache(response.config?.method) && !TOKENS_ONLY.includes(response.config.url)) dropMemory();
  if (!response.config?.__fromQueue) serverAnswered();
  return response;
}, handleFailure);

export default client;
