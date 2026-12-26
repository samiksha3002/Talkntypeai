import express from "express";
import DraftTemplate from "../models/DraftTemplate.js"; 
import { motorTemplates, motorTemplate } from '../services/motorClaimTemplates.js';
import { exportDraft } from '../services/draftExport.js';

const router = express.Router();
router.post('/download', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const bytes = await exportDraft(req.body?.content, req.body?.format);
    res.type(req.body.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', 'attachment; filename="legal-draft.' + req.body.format + '"');
    res.send(bytes);
  } catch { res.status(503).json({success:false,error:'Document conversion failed. Check that Microsoft Word (Windows) or LibreOffice (SOFFICE_PATH) is available, then retry.'}); }
});

// Route 1: Fetch ALL drafts (Used by DraftStudio list)
router.get("/all", async (req, res) => {
  try {
    const drafts = await DraftTemplate.find({}).select('_id title category');
    res.status(200).json({ success: true, data: [...drafts, ...motorTemplates] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Route 2: Fetch a SINGLE draft by ID (Used by DraftCreate page)
// THIS IS THE ROUTE THAT WAS MISSING
router.get("/:id", async (req, res) => {
  try {
    const draft = motorTemplate(req.params.id) || await DraftTemplate.findById(req.params.id);
    
    if (!draft) {
      return res.status(404).json({ success: false, message: "Draft not found in DB" });
    }
    
    res.status(200).json({ success: true, data: draft });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
