// routes/judgements.js

import express                    from "express";
import ctrl                       from "../controllers/judgementsController.js";
import { cacheMiddleware }        from "../middleware/cache.js";
import { searchLimiter }          from "../middleware/rateLimiter.js";

import { requireDraftAuth } from '../middleware/draftAuth.js';
import { recentJudgementsRequest } from '../services/recentJudgements.js';

export function createJudgementsRouter({ auth = requireDraftAuth, controller = ctrl, now = () => new Date() } = {}) {
  const router = express.Router();
  const paidAccess = [
    (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); },
    auth,
  ];

  // Cache key builders
  const searchKey = (req) => `search:${JSON.stringify(req.query)}`;
  const docKey    = (req) => `doc:${req.params.docid}`;
  const fragKey   = (req) => `frag:${req.params.docid}:${req.query.q}`;

  // ─────────────────────────────────────────────────────────────────────────────

  // GET /api/judgements/latest
  router.get("/latest",
    (req, _res, next) => {
      // Capture once so the cache key and upstream query cannot straddle IST midnight.
      req.recentJudgements = recentJudgementsRequest(req.query?.page, now());
      next();
    },
    cacheMiddleware(req => req.recentJudgements.cacheKey),
    controller.getLatest
  );

  // GET /api/judgements/search?q=maneka+gandhi&page=0&court=Supreme+Court
  router.get("/search",
    searchLimiter,
    cacheMiddleware(searchKey),
    controller.search
  );

  // GET /api/judgements/:docid/fragment?q=article+21
  // NOTE: this must come BEFORE /:docid so Express doesn't match "fragment" as a docid
  router.get("/:docid/fragment",
    cacheMiddleware(fragKey),
    controller.getFragment
  );

  // GET /api/judgements/:docid
  router.get('/:docid/original', ...paidAccess, searchLimiter, controller.getOriginal);

  router.get("/:docid",
    cacheMiddleware(docKey),
    controller.getById
  );

  return router;
}

export default createJudgementsRouter();
