import { bookmarkRequest } from './bookmarks.js';
import axios from 'axios';
import { readDraftSession } from '../../Features/LegalHubMain/draftClient.js';

import { getNodeApi } from '../../nodeApi.js';

const api = axios.create({
  timeout : 20000,
  adapter : config => axios.getAdapter(config.judgementSession ? 'fetch' : axios.defaults.adapter)(config),
  headers : { 'Content-Type': 'application/json' },
});

const verifySession = config => {
  if (config?.judgementSession && readDraftSession() !== config.judgementSession) {
    throw new Error('Your session changed. Reload your judgements.');
  }
};

api.interceptors.request.use(async config => {
  verifySession(config);
  config.baseURL = await getNodeApi();
  verifySession(config);
  if (config.judgementSession) {
    config.headers.set('Authorization', 'Bearer ' + config.judgementSession);
  }
  return config;
});

api.interceptors.response.use(
  (res) => { verifySession(res.config); return res.data; },
  async (err) => {
    verifySession(err.config);
    if (err.response?.data instanceof Blob) {
      try { err.response.data = JSON.parse(await err.response.data.text()); } catch { /* Use generic error below. */ }
    }
    return Promise.reject(new Error(err.response?.data?.error || err.message || 'Unknown error'));
  }
);

async function paidGet(path, options = {}) {
  const session = readDraftSession();
  if (!session || !/^[a-f0-9]{64}$/.test(session)) throw new Error('Sign in again to access judgements.');
  return api.get(path, {
    ...options,
    judgementSession: session,
    // Match the secure draft/bookmark clients: never forward credentials on redirects.
    fetchOptions: { redirect: 'error', cache: 'no-store' },
  });
}

export const searchJudgements     = (query, page = 0, filters = {}) =>
  api.get('/judgements/search', { params: { q: query, page, ...filters } });
export const getLatestJudgements  = () => api.get('/judgements/latest');
export const getJudgement         = (docid) => api.get(`/judgements/${docid}`);
export const getOriginalCourtPdf = (docid) => paidGet(`/judgements/${encodeURIComponent(docid)}/original`, { responseType: 'blob' });
export const getJudgementFragment = (docid, query) =>
  api.get(`/judgements/${docid}/fragment`, { params: { q: query } });
export const getSaved      = ()      => bookmarkRequest();
export const saveJudgement = (data)  => bookmarkRequest('', { method:'POST', body:data });
export const removeSaved   = (docid) => bookmarkRequest('/'+encodeURIComponent(docid), { method:'DELETE' });

export default api;
