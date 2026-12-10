  /**
   * fontConverter.route.js
   * ─────────────────────────────────────────────────────────────────
   * Express router handling all font-conversion API endpoints.
   *
   * Mount in your app:
   *   import fontConverterRouter from "./fontConverter.route.js";
   *   app.use("/api/font", fontConverterRouter);
   *
   * Endpoints:
   *   POST /api/font/convert              — universal endpoint (recommended)
   *   POST /api/font/krutidev-to-unicode  — legacy compat
   *   POST /api/font/unicode-to-krutidev
   *   POST /api/font/shivaji-to-unicode
   *   POST /api/font/preeti-to-unicode
   *   POST /api/font/mangal-to-krutidev
   *   POST /api/font/mangal-to-unicode
   *   GET  /api/font/supported            — list supported conversions
   * ─────────────────────────────────────────────────────────────────
   */

  import express from "express";

  import { convert, SUPPORTED_CONVERSIONS } from "../utils/fontConverterUtils.js";
  import { conversionUnavailable } from '../utils/legacyFontSupport.js';

  const router = express.Router();

  /* ------------------------------------------------------------------ */
  /* Shared validation + conversion helper                               */
  /* ------------------------------------------------------------------ */

  function runConversion(conversionType, req, res) {
    const unavailable = conversionUnavailable(conversionType);
    if (unavailable) return res.status(503).json({ success: false, error: unavailable });
    const { text } = req.body;

    // Validate input
    if (text === undefined || text === null) {
      return res.status(400).json({
        success: false,
        error: "Missing required field: text",
      });
    }

    if (typeof text !== "string") {
      return res.status(400).json({
        success: false,
        error: "Field 'text' must be a string",
      });
    }

    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Field 'text' must not be empty",
      });
    }

    if (trimmed.length > 100_000) {
      return res.status(413).json({
        success: false,
        error: "Text exceeds the 100,000 character limit",
      });
    }

    try {
      const convertedText = convert(conversionType, text);
      return res.status(200).json({
        success: true,
        conversionType,
        originalText: text,
        convertedText,
      });
    } catch (err) {
      console.error(`[FontConverter] Error during "${conversionType}":`, err);
      return res.status(500).json({
        success: false,
        error: "Conversion failed. Please check your input text.",
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* GET /api/font/supported                                              */
  /* ------------------------------------------------------------------ */

  router.get("/supported", (_req, res) => {
    const supported = Object.entries(SUPPORTED_CONVERSIONS).filter(([key]) => !conversionUnavailable(key)).map(([key, val]) => ({
      id: key,
      label: val.label,
    }));
    res.status(200).json({ success: true, supported });
  });

  /* ------------------------------------------------------------------ */
  /* POST /api/font/convert  (universal — recommended)                   */
  /* Body: { text: string, conversionType: string }                      */
  /* ------------------------------------------------------------------ */

  // One bounded unit of CPU work; the shared API limiter still counts each batch.
  router.post("/batch", (req, res) => {
    const { texts, conversionType } = req.body || {};
    const unavailable = conversionUnavailable(conversionType);
    if (unavailable) return res.status(503).json({ success: false, error: unavailable });
    if (!Object.hasOwn(SUPPORTED_CONVERSIONS, conversionType) || !Array.isArray(texts) || !texts.length || texts.length > 500 ||
        texts.some(text => typeof text !== 'string' || !text.trim()) ||
        texts.reduce((n, text) => n + text.length, 0) > 100_000) {
      return res.status(400).json({ success: false, error: 'Invalid conversion batch (maximum 500 texts and 100,000 characters).' });
    }
    try {
      return res.json({ success: true, convertedTexts: texts.map(text => convert(conversionType, text)) });
    } catch {
      return res.status(500).json({ success: false, error: 'Conversion failed. Original document was kept.' });
    }
  });

  router.post("/convert", (req, res) => {
    const { conversionType } = req.body;

    if (!conversionType) {
      return res.status(400).json({
        success: false,
        error: "Missing required field: conversionType",
      });
    }

    if (conversionUnavailable(conversionType)) return runConversion(conversionType, req, res);
    if (!SUPPORTED_CONVERSIONS[conversionType]) {
      return res.status(400).json({
        success: false,
        error: `Unsupported conversionType: "${conversionType}". Call GET /api/font/supported for the full list.`,
        supported: Object.keys(SUPPORTED_CONVERSIONS),
      });
    }

    return runConversion(conversionType, req, res);
  });

  /* ------------------------------------------------------------------ */
  /* Named endpoints (one per conversion) for legacy compatibility       */
  /* ------------------------------------------------------------------ */

  router.post("/krutidev-to-unicode", (req, res) =>
    runConversion("krutidev-to-unicode", req, res)
  );

  router.post("/unicode-to-krutidev", (req, res) =>
    runConversion("unicode-to-krutidev", req, res)
  );

  router.post("/shivaji-to-unicode", (req, res) =>
    runConversion("shivaji-to-unicode", req, res)
  );

  router.post("/preeti-to-unicode", (req, res) =>
    runConversion("preeti-to-unicode", req, res)
  );

  router.post("/mangal-to-krutidev", (req, res) =>
    runConversion("mangal-to-krutidev", req, res)
  );

  router.post("/mangal-to-unicode", (req, res) =>
    runConversion("mangal-to-unicode", req, res)
  );

  export default router;
