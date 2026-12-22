import { Router } from 'express';
import { col } from '../db/connection.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

// Permanent image retrieval endpoint backed by MongoDB media_assets
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(404).end();

    const asset = await col('media_assets').findOne({ id }, { projection: { _id: 0 } });
    if (!asset || !asset.data) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    if (asset.etag && req.headers['if-none-match'] === asset.etag) {
      return res.status(304).end();
    }

    // MongoDB Binary returns { buffer } or Buffer depending on driver version
    const raw = asset.data;
    const buf = Buffer.isBuffer(raw)
      ? raw
      : raw.buffer
        ? Buffer.from(raw.buffer)
        : Buffer.from(raw);

    res.setHeader('Content-Type', asset.content_type || 'image/jpeg');
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (asset.etag) res.setHeader('ETag', asset.etag);
    res.send(buf);
  })
);

export default router;
