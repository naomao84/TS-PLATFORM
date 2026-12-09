import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import fs from 'fs';
import fsPromises from 'fs/promises';
import { build } from 'vite';
import ExcelJS from 'exceljs';
import { handleExportExcel } from './exportExcelHandler.ts';

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: '*' }
  });

  const PORT = 3000;

  // Add JSON, URL-encoded, and Raw Binary parsing middlewares with 100MB limit
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ extended: true, limit: '100mb' }));
  app.use(express.raw({ type: ['image/*', 'application/octet-stream'], limit: '100mb' }));

  // 1. Socket.IO Lock Event Handlers
  const editingStatus: Record<string, string> = {}; // id -> socketId

  io.on('connection', (socket) => {
    socket.on('request-lock', (id: string, callback: (res: { success: boolean }) => void) => {
      if (editingStatus[id] && editingStatus[id] !== socket.id) {
        callback({ success: false });
      } else {
        editingStatus[id] = socket.id;
        callback({ success: true });
        io.emit('editing-status-update', editingStatus);
      }
    });

    socket.on('release-lock', (id: string) => {
      if (editingStatus[id] === socket.id) {
        delete editingStatus[id];
        io.emit('editing-status-update', editingStatus);
      }
    });

    socket.on('disconnect', () => {
      let changed = false;
      for (const [id, sId] of Object.entries(editingStatus)) {
        if (sId === socket.id) {
          delete editingStatus[id];
          changed = true;
        }
      }
      if (changed) {
        io.emit('editing-status-update', editingStatus);
      }
    });
  });

  // 2. Server setup scaffolding
  const dataDir = path.join(process.cwd(), 'data');
  const serverConfigPath = path.join(dataDir, 'server_config.json');
  const workspaceActivePath = path.join(dataDir, 'workspace_active.json');
  const dataJsonPath = path.join(dataDir, 'data.json');
  const drawingsDir = path.join(dataDir, 'drawings');

  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(drawingsDir)) fs.mkdirSync(drawingsDir, { recursive: true });

  // Helper: Check if a filename is a valid main workspace JSON file (not sidecars or configs)
  const isValidMainWorkspaceJson = (fileName: string): boolean => {
    const lower = fileName.toLowerCase();
    if (!lower.endsWith('.json')) return false;
    if (
      lower === 'server_config.json' ||
      lower === 'user_config.json' ||
      lower === 'ga_drawing.json' ||
      lower === 'ga_data.json' ||
      lower === 'pocket_plan.json' ||
      lower === 'pocket_plan_data.json' ||
      lower === 'package.json' ||
      lower === 'package-lock.json' ||
      lower === 'tsconfig.json' ||
      lower === 'metadata.json' ||
      lower.endsWith('_ga.json') ||
      lower.endsWith('_pocket_plan.json') ||
      lower.endsWith('.wal.json') ||
      lower.startsWith('excel_snapshot_') ||
      lower.startsWith('.')
    ) {
      return false;
    }
    return true;
  };

  // Helper: Find latest valid main workspace JSON in data/ directory
  const findLatestMainWorkspaceJsonInDataDir = (): string => {
    try {
      if (fs.existsSync(dataDir)) {
        const entries = fs.readdirSync(dataDir);
        let latestCustomPath = '';
        let latestCustomMtime = -1;
        let latestAnyPath = '';
        let latestAnyMtime = -1;

        for (const name of entries) {
          if (!isValidMainWorkspaceJson(name)) continue;
          const full = path.join(dataDir, name);
          try {
            const st = fs.statSync(full);
            if (!st.isFile() || st.size <= 2) continue;
            if (st.mtimeMs > latestAnyMtime) {
              latestAnyMtime = st.mtimeMs;
              latestAnyPath = full;
            }
            if (name.toLowerCase() !== 'workspace_active.json' && st.mtimeMs > latestCustomMtime) {
              latestCustomMtime = st.mtimeMs;
              latestCustomPath = full;
            }
          } catch {}
        }
        if (latestCustomPath) return latestCustomPath;
        if (latestAnyPath) return latestAnyPath;
      }
    } catch {}
    return workspaceActivePath;
  };

  // Helper: Resolve any requested filePath (including (data).json, workspace_active.json, or paths from another OS/PC)
  const resolveServerDataFilePath = (requestedPath?: string, forWrite: boolean = false): string => {
    const raw = (requestedPath && String(requestedPath).trim()) ? String(requestedPath).trim() : '';
    if (raw) {
      const normalized = raw.replace(/\\/g, '/');
      const directCandidate = path.isAbsolute(normalized) ? normalized : path.join(process.cwd(), normalized);
      if (fs.existsSync(directCandidate) && fs.statSync(directCandidate).isFile()) {
        return directCandidate;
      }
      const baseName = path.basename(normalized);
      if (baseName && isValidMainWorkspaceJson(baseName)) {
        const inDataDir = path.join(dataDir, baseName);
        if (fs.existsSync(inDataDir) && fs.statSync(inDataDir).isFile()) {
          return inDataDir;
        }
        const inRootDir = path.join(process.cwd(), baseName);
        if (fs.existsSync(inRootDir) && fs.statSync(inRootDir).isFile()) {
          return inRootDir;
        }
        if (forWrite) {
          const directParent = path.dirname(directCandidate);
          if (fs.existsSync(directParent)) {
            return directCandidate;
          }
          return inDataDir;
        }
      }
    }
    return findLatestMainWorkspaceJsonInDataDir();
  };
  
  // Serve static drawings directory directly (supports both /api/drawings and /data/drawings paths)
  app.use('/api/drawings', express.static(drawingsDir));
  app.use('/data/drawings', express.static(drawingsDir));

  // Explicit drawing file serving handler with case-insensitive and partial name fallback
  const serveDrawingImageFile = (req: express.Request, res: express.Response) => {
    try {
      const rawName = (req.params.fileName || '').trim();
      const fileName = path.basename(decodeURIComponent(rawName));
      if (!fileName) {
        return res.status(400).send('File name is required');
      }

      const directPath = path.join(drawingsDir, fileName);
      if (fs.existsSync(directPath)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.sendFile(directPath);
      }

      // Case-insensitive or partial filename search
      if (fs.existsSync(drawingsDir)) {
        const fileList = fs.readdirSync(drawingsDir);
        const match = fileList.find(f => f.toLowerCase() === fileName.toLowerCase())
                   || fileList.find(f => f.includes(fileName) || fileName.includes(f));
        if (match) {
          res.setHeader('Cache-Control', 'public, max-age=86400');
          return res.sendFile(path.join(drawingsDir, match));
        }
      }

      res.status(404).send(`Drawing image not found: ${fileName}`);
    } catch (err) {
      res.status(500).send(String(err));
    }
  };

  app.get('/api/drawings/:fileName', serveDrawingImageFile);
  app.get('/data/drawings/:fileName', serveDrawingImageFile);

  if (!fs.existsSync(workspaceActivePath)) {
    fs.writeFileSync(workspaceActivePath, JSON.stringify({}));
  }

  if (!fs.existsSync(serverConfigPath)) {
    fs.writeFileSync(serverConfigPath, JSON.stringify({}, null, 2));
  }

  // GA (General Arrangement Plan) Drawing Image Upload API (Up to 100MB)
  app.post('/api/ga/upload-image', express.raw({ type: '*/*', limit: '100mb' }), async (req, res) => {
    try {
      const sheetId = (req.query.sheetId as string) || (req.headers['x-sheet-id'] as string) || 'sheet-1';
      const rawFileName = (req.query.fileName as string) || (req.headers['x-file-name'] as string) || 'drawing.png';
      const decodedFileName = decodeURIComponent(rawFileName);
      const ext = path.extname(decodedFileName) || '.png';

      const timestamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
      const safeFileName = `${sheetId}_${timestamp}${ext}`;
      const targetFilePath = path.join(drawingsDir, safeFileName);

      // Check if body is raw binary Buffer
      if (Buffer.isBuffer(req.body) && req.body.length > 0) {
        fs.writeFileSync(targetFilePath, req.body);
      } else if (req.body && typeof req.body === 'object') {
        if (req.body.base64Data) {
          const matches = req.body.base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
          const buffer = matches ? Buffer.from(matches[2], 'base64') : Buffer.from(req.body.base64Data, 'base64');
          fs.writeFileSync(targetFilePath, buffer);
        } else if (req.body.buffer && Array.isArray(req.body.buffer)) {
          fs.writeFileSync(targetFilePath, Buffer.from(req.body.buffer));
        } else {
          // If express.raw was bypassed, stream directly from req to target file
          await new Promise<void>((resolve, reject) => {
            const writeStream = fs.createWriteStream(targetFilePath);
            req.pipe(writeStream);
            writeStream.on('finish', resolve);
            writeStream.on('error', reject);
          });
        }
      } else {
        // Direct stream fallback
        await new Promise<void>((resolve, reject) => {
          const writeStream = fs.createWriteStream(targetFilePath);
          req.pipe(writeStream);
          writeStream.on('finish', resolve);
          writeStream.on('error', reject);
        });
      }

      const relativeUrl = `/api/drawings/${safeFileName}`;
      const relativePath = path.relative(process.cwd(), targetFilePath).replace(/\\/g, '/');
      const stat = fs.statSync(targetFilePath);

      console.log(`[GA Drawing] Image saved successfully to path: ${relativePath} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);

      // Automatically sync to data/ga_drawing.json, workspace_active_ga.json, and data/pocket_plan.json if matching sheetId
      const syncDrawingMetaToStoreFile = (storeFilePath: string) => {
        if (!fs.existsSync(storeFilePath)) return;
        try {
          const storeData = JSON.parse(fs.readFileSync(storeFilePath, 'utf-8'));
          if (storeData && Array.isArray(storeData.sheets)) {
            const sheet = storeData.sheets.find((s: any) => s.id === sheetId);
            if (sheet) {
              sheet.imageUrl = relativeUrl;
              sheet.filePath = relativePath;
              sheet.fileName = decodedFileName;
              sheet.fileSize = stat.size;
              sheet.uploadedAt = new Date().toISOString();
              fs.writeFileSync(storeFilePath, JSON.stringify(storeData, null, 2));
            }
          }
        } catch (e) {
          console.warn(`[Drawing Server] Failed to update ${storeFilePath}:`, e);
        }
      };

      syncDrawingMetaToStoreFile(path.join(dataDir, 'ga_drawing.json'));
      syncDrawingMetaToStoreFile(path.join(dataDir, 'workspace_active_ga.json'));
      syncDrawingMetaToStoreFile(path.join(dataDir, 'pocket_plan.json'));
      syncDrawingMetaToStoreFile(path.join(dataDir, 'workspace_active_pocket_plan.json'));

      const reqPathQuery = req.query.path as string;
      if (reqPathQuery && typeof reqPathQuery === 'string') {
        const customGa = reqPathQuery.replace(/\.json$/i, '') + '_ga.json';
        const resolvedCustomGa = path.isAbsolute(customGa) ? customGa : path.join(process.cwd(), customGa);
        syncDrawingMetaToStoreFile(resolvedCustomGa);

        const customPp = reqPathQuery.replace(/\.json$/i, '') + '_pocket_plan.json';
        const resolvedCustomPp = path.isAbsolute(customPp) ? customPp : path.join(process.cwd(), customPp);
        syncDrawingMetaToStoreFile(resolvedCustomPp);
      }

      io.emit('ga-data-updated', { sheetId, imageUrl: relativeUrl, filePath: relativePath });

      res.json({
        success: true,
        imageUrl: relativeUrl,
        filePath: relativePath,
        fileName: decodedFileName,
        fileSize: stat.size,
      });
    } catch (error) {
      console.error('GA Image upload error:', error);
      res.status(500).json({ error: String(error) });
    }
  });

  const SAMPLE_ANNO_IDS = new Set(['sample-note-1', 'sample-shape-cloud', 'sample-note-2']);

  function isSheetCustomJson(s: any): boolean {
    if (!s || typeof s !== 'object') return false;
    if (s.sharedDataUrl && String(s.sharedDataUrl).startsWith('data:')) return true;
    if (s.fileSize && Number(s.fileSize) > 50000) return true;
    if (s.filePath && String(s.filePath).trim().length > 0) return true;
    if (s.fileName && String(s.fileName) !== 'GA_174K_Profile_UpperDeck.svg') return true;
    if (s.imageUrl && !String(s.imageUrl).startsWith('data:image/svg+xml')) return true;
    return false;
  }

  function isRealGAJson(val: any): boolean {
    if (!val || typeof val !== 'object') return false;
    if (val.updatedAt && String(val.updatedAt).trim().length > 0) return true;
    if (Number(val.version || 0) > 1) return true;
    if (Array.isArray(val.sheets)) {
      if (val.sheets.length > 1) return true;
      if (val.sheets.some((s: any) => isSheetCustomJson(s))) return true;
      if (
        val.sheets.some(
          (s: any) =>
            (s && s.title && s.title !== '도면-1' && s.title !== '도면-2') ||
            (s && s.lineEnhancement && (s.lineEnhancement.enabled || s.lineEnhancement.darkness > 0))
        )
      ) {
        return true;
      }
    }
    if (Array.isArray(val.annotations)) {
      if (val.annotations.length !== 3) return true;
      if (val.annotations.some((a: any) => a && a.id && !SAMPLE_ANNO_IDS.has(a.id))) {
        return true;
      }
    }
    return false;
  }

  function mergeGAJsonOnDisk(existing: any, incoming: any): any {
    if (!existing || typeof existing !== 'object' || !Array.isArray(existing.sheets)) {
      return incoming;
    }
    if (!incoming || typeof incoming !== 'object' || !Array.isArray(incoming.sheets)) {
      return existing;
    }
    const merged = { ...incoming };
    merged.sheets = incoming.sheets.map((incSheet: any) => {
      const exSheet = existing.sheets.find((es: any) => es && es.id === incSheet.id);
      if (!exSheet) return incSheet;
      // 기존 디스크에 실제 업로드된 도면이 있는데 들어온 요청이 기본 샘플 SVG라면 기존 업로드 도면 유지하되 최신 타이틀/선보정/보정좌표 보존!
      if (isSheetCustomJson(exSheet) && !isSheetCustomJson(incSheet)) {
        return {
          ...exSheet,
          title: incSheet.title || exSheet.title,
          lineEnhancement: incSheet.lineEnhancement || exSheet.lineEnhancement,
          calibration: incSheet.calibration || exSheet.calibration,
        };
      }
      return {
        ...incSheet,
        sharedDataUrl: incSheet.sharedDataUrl || exSheet.sharedDataUrl,
        lineEnhancement: incSheet.lineEnhancement || exSheet.lineEnhancement,
      };
    });
    return merged;
  }

  // GA Data Store API (Web fallback for local file persistence)
  const gaDataPath = path.join(dataDir, 'ga_drawing.json');
  app.get('/api/ga/data', (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      let customParsed: any = null;
      let customMtime = 0;

      const reqPath = req.query.path as string;
      if (reqPath && typeof reqPath === 'string') {
        const customGaPath = reqPath.replace(/\.json$/i, '') + '_ga.json';
        const resolvedCustomPath = path.isAbsolute(customGaPath)
          ? customGaPath
          : path.join(process.cwd(), customGaPath);

        if (fs.existsSync(resolvedCustomPath)) {
          try {
            const content = fs.readFileSync(resolvedCustomPath, 'utf-8');
            customParsed = JSON.parse(content);
            customMtime = fs.statSync(resolvedCustomPath).mtimeMs;
          } catch {}
        }
      }

      let defaultParsed: any = null;
      let defaultMtime = 0;
      if (fs.existsSync(gaDataPath)) {
        try {
          defaultParsed = JSON.parse(fs.readFileSync(gaDataPath, 'utf-8'));
          defaultMtime = fs.statSync(gaDataPath).mtimeMs;
        } catch (pe) {
          console.warn('[GA Server] Corrupted ga_drawing.json, returning null:', pe);
        }
      }

      // 둘 다 존재할 경우 최신 updatedAt / version / mtime을 가진 쪽을 incoming(기준)으로 삼고 무손실 병합
      if (customParsed && defaultParsed) {
        const customTime = customParsed.updatedAt ? new Date(customParsed.updatedAt).getTime() : 0;
        const defaultTime = defaultParsed.updatedAt ? new Date(defaultParsed.updatedAt).getTime() : 0;
        const customVer = Number(customParsed.version || 0);
        const defaultVer = Number(defaultParsed.version || 0);

        const isCustomNewer =
          customTime !== defaultTime
            ? customTime > defaultTime
            : customVer !== defaultVer
            ? customVer > defaultVer
            : customMtime >= defaultMtime;

        const merged = isCustomNewer
          ? mergeGAJsonOnDisk(defaultParsed, customParsed)
          : mergeGAJsonOnDisk(customParsed, defaultParsed);
        return res.json({ data: merged, lastModified: Math.max(customMtime, defaultMtime) });
      }
      if (customParsed && isRealGAJson(customParsed)) {
        return res.json({ data: customParsed, lastModified: customMtime });
      }
      if (defaultParsed) {
        return res.json({ data: defaultParsed, lastModified: defaultMtime });
      }
      if (customParsed) {
        return res.json({ data: customParsed, lastModified: customMtime });
      }

      res.json({ data: null, lastModified: 0 });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  app.post('/api/ga/data', (req, res) => {
    try {
      const { data, path: reqPath } = req.body;
      if (!data) {
        return res.status(400).json({ error: 'Data payload is required' });
      }

      let existingDisk: any = null;
      if (fs.existsSync(gaDataPath)) {
        try {
          existingDisk = JSON.parse(fs.readFileSync(gaDataPath, 'utf-8'));
        } catch {}
      }

      const safeData = mergeGAJsonOnDisk(existingDisk, data);
      const serialized = JSON.stringify(safeData, null, 2);

      fs.writeFileSync(gaDataPath, serialized);
      const stat = fs.statSync(gaDataPath);

      const targetQueryPath = (reqPath || req.query.path) as string;
      if (targetQueryPath && typeof targetQueryPath === 'string') {
        try {
          const customGaPath = targetQueryPath.replace(/\.json$/i, '') + '_ga.json';
          const resolvedCustomPath = path.isAbsolute(customGaPath)
            ? customGaPath
            : path.join(process.cwd(), customGaPath);
          const customDir = path.dirname(resolvedCustomPath);
          if (!fs.existsSync(customDir)) fs.mkdirSync(customDir, { recursive: true });
          fs.writeFileSync(resolvedCustomPath, serialized);
        } catch (ce) {
          console.warn('[GA Server] Custom path sync warning:', ce);
        }
      }

      io.emit('ga-data-updated', { lastModified: stat.mtimeMs });
      console.log(`[GA Server] ga_drawing.json saved: ${(safeData.sheets || []).length} sheets, ${(safeData.annotations || []).length} annotations`);
      res.json({ success: true, lastModified: stat.mtimeMs });
    } catch (error) {
      console.error('[GA Server] Error saving ga_drawing.json:', error);
      res.status(500).json({ error: String(error) });
    }
  });

  // Pocket Plan Data Store API (Web & multi-user persistence)
  const pocketPlanDataPath = path.join(dataDir, 'pocket_plan.json');
  app.get('/api/pocket-plan/data', (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      const reqPath = req.query.path as string;
      if (reqPath && typeof reqPath === 'string') {
        const customPpPath = reqPath.replace(/\.json$/i, '') + '_pocket_plan.json';
        const resolvedCustomPath = path.isAbsolute(customPpPath)
          ? customPpPath
          : path.join(process.cwd(), customPpPath);
        if (fs.existsSync(resolvedCustomPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(resolvedCustomPath, 'utf-8'));
            const stat = fs.statSync(resolvedCustomPath);
            if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
              return res.json({ data: parsed, lastModified: stat.mtimeMs });
            }
          } catch {}
        }
      }

      if (fs.existsSync(pocketPlanDataPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(pocketPlanDataPath, 'utf-8'));
          const stat = fs.statSync(pocketPlanDataPath);
          return res.json({ data: parsed, lastModified: stat.mtimeMs });
        } catch {}
      }

      res.json({ data: null, lastModified: 0 });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  app.post('/api/pocket-plan/data', (req, res) => {
    try {
      const { data, path: reqPath } = req.body;
      if (!data) {
        return res.status(400).json({ error: 'Data payload is required' });
      }
      const serialized = JSON.stringify(data, null, 2);
      fs.writeFileSync(pocketPlanDataPath, serialized);
      const stat = fs.statSync(pocketPlanDataPath);

      const targetQueryPath = (reqPath || req.query.path) as string;
      if (targetQueryPath && typeof targetQueryPath === 'string') {
        try {
          const customPpPath = targetQueryPath.replace(/\.json$/i, '') + '_pocket_plan.json';
          const resolvedCustomPath = path.isAbsolute(customPpPath)
            ? customPpPath
            : path.join(process.cwd(), customPpPath);
          const customDir = path.dirname(resolvedCustomPath);
          if (!fs.existsSync(customDir)) fs.mkdirSync(customDir, { recursive: true });
          fs.writeFileSync(resolvedCustomPath, serialized);
        } catch {}
      }

      res.json({ success: true, lastModified: stat.mtimeMs });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  // Server Storage Diagnostics API for Multi-User Data Governance Agent
  app.get('/api/storage-diagnostics', (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      const reqPath = (req.query.path as string) || 'data/workspace_active.json';
      const resolvedMain = path.isAbsolute(reqPath) ? reqPath : path.join(process.cwd(), reqPath);
      const gaSidecar = resolvedMain.replace(/\.json$/i, '') + '_ga.json';
      const ppSidecar = resolvedMain.replace(/\.json$/i, '') + '_pocket_plan.json';

      const statFile = (fp: string) => {
        if (!fs.existsSync(fp)) return { exists: false, size: 0, mtimeMs: 0, path: fp };
        const st = fs.statSync(fp);
        return { exists: true, size: st.size, mtimeMs: st.mtimeMs, path: fp };
      };

      const drawingsCount = fs.existsSync(drawingsDir)
        ? fs.readdirSync(drawingsDir).filter((f) => !f.startsWith('.')).length
        : 0;

      res.json({
        mainJson: statFile(resolvedMain),
        gaSidecar: statFile(fs.existsSync(gaSidecar) ? gaSidecar : gaDataPath),
        pocketPlanSidecar: statFile(fs.existsSync(ppSidecar) ? ppSidecar : pocketPlanDataPath),
        drawingsCount,
      });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  // Config APIs
  app.get('/api/config/server-config', (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      let config: any = {};
      if (fs.existsSync(serverConfigPath)) {
        try {
          config = JSON.parse(fs.readFileSync(serverConfigPath, 'utf-8'));
        } catch {}
      }
      const resolvedActive = resolveServerDataFilePath(config.activeDataPath, false);
      const relActive = resolvedActive.startsWith(dataDir)
        ? `data/${path.basename(resolvedActive)}`
        : resolvedActive;
      config.activeDataPath = relActive;
      // Inject current working directory so the frontend can know desktop running path
      config.cwd = process.cwd();
      res.json(config);
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  app.post('/api/config/server-config', (req, res) => {
    try {
      const body = { ...(req.body || {}) };
      if (body.activeDataPath) {
        const resolved = resolveServerDataFilePath(body.activeDataPath, true);
        body.activeDataPath = resolved.startsWith(dataDir)
          ? `data/${path.basename(resolved)}`
          : resolved;
      }
      fs.writeFileSync(serverConfigPath, JSON.stringify(body, null, 2));
      res.json({ success: true, activeDataPath: body.activeDataPath });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  // Helper: optional mirror only if both files explicitly already exist on disk
  const mirrorDefaultServerJsonWrite = (writtenPath: string, serialized: string, newVersion: number) => {
    try {
      const base = path.basename(writtenPath).toLowerCase();
      if (base === 'workspace_active.json' && writtenPath !== dataJsonPath && fs.existsSync(dataJsonPath)) {
        fs.writeFileSync(dataJsonPath, serialized, 'utf-8');
        fs.writeFileSync(`${dataJsonPath}.version`, String(newVersion), 'utf-8');
      } else if (base === 'data.json' && writtenPath !== workspaceActivePath && fs.existsSync(workspaceActivePath)) {
        fs.writeFileSync(workspaceActivePath, serialized, 'utf-8');
        fs.writeFileSync(`${workspaceActivePath}.version`, String(newVersion), 'utf-8');
      }
    } catch {}
  };

  // 3. Local file JSON API + Server Save Diagnostics & Force Save APIs
  app.post('/api/save-to-path', (req, res) => {
    try {
      const { filePath, content } = req.body || {};
      const resolvedPath = resolveServerDataFilePath(filePath, true);
      const dir = path.dirname(resolvedPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const serialized = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
      // Validate JSON before writing
      JSON.parse(serialized);

      if (fs.existsSync(resolvedPath)) {
        try {
          fs.copyFileSync(resolvedPath, `${resolvedPath}.bak`);
          if (serialized.length >= 15000) {
            fs.copyFileSync(resolvedPath, `${resolvedPath}.safeguard.bak`);
          }
        } catch {}
      }
      fs.writeFileSync(resolvedPath, serialized, 'utf-8');
      const versionFile = `${resolvedPath}.version`;
      let curVer = 1;
      try {
        if (fs.existsSync(versionFile)) {
          curVer = parseInt(fs.readFileSync(versionFile, 'utf-8').trim(), 10) || 1;
        }
      } catch {}
      const newVersion = curVer + 1;
      fs.writeFileSync(versionFile, String(newVersion), 'utf-8');
      mirrorDefaultServerJsonWrite(resolvedPath, serialized, newVersion);
      res.json({
        success: true,
        targetPath: resolvedPath,
        newVersion,
        writtenBytes: Buffer.byteLength(serialized, 'utf-8'),
      });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  const handleDiagnoseSave = (req: express.Request, res: express.Response) => {
    try {
      const body = req.body || {};
      const reqPath = body.path || body.filePath;
      const clientVersion = Number(body.clientVersion || 0);
      const clientPayloadLen = Number(body.clientPayloadLen || body.clientPayloadBytes || 0);
      const targetPath = (reqPath && String(reqPath).trim()) ? String(reqPath).trim() : 'data/workspace_active.json';
      const resolvedPath = resolveServerDataFilePath(targetPath, false);
      const parentDir = path.dirname(resolvedPath);
      const parentExists = fs.existsSync(parentDir);

      const rootCauses: string[] = [];
      const recommendations: string[] = [];

      let writeProbeOk = false;
      let renameProbeOk = false;
      let writeProbeError = '';
      if (parentExists) {
        const probeTmp = path.join(parentDir, `.save_diag_${process.pid}.tmp`);
        const probeDst = path.join(parentDir, `.save_diag_${process.pid}.ok`);
        try {
          fs.writeFileSync(probeTmp, 'DIAG_PROBE_OK');
          writeProbeOk = true;
          fs.renameSync(probeTmp, probeDst);
          renameProbeOk = true;
          fs.unlinkSync(probeDst);
        } catch (pe: any) {
          writeProbeError = String(pe);
          try { if (fs.existsSync(probeTmp)) fs.unlinkSync(probeTmp); } catch {}
          try { if (fs.existsSync(probeDst)) fs.unlinkSync(probeDst); } catch {}
        }
      } else {
        rootCauses.push(`상위 폴더(${parentDir})가 존재하지 않습니다.`);
      }

      const mainExists = fs.existsSync(resolvedPath);
      let mainSize = 0;
      let mainMtimeMs = 0;
      let mainValidJson = false;
      let mainJsonError = '';
      let diskRowCount = 0;
      let diskTabCount = 0;

      if (mainExists) {
        const st = fs.statSync(resolvedPath);
        mainSize = st.size;
        mainMtimeMs = st.mtimeMs;
        try {
          const parsed = JSON.parse(fs.readFileSync(resolvedPath, 'utf-8'));
          mainValidJson = true;
          const tmap = parsed?.tabDataMap || {};
          diskTabCount = Object.keys(tmap).length;
          for (const k of Object.keys(tmap)) {
            diskRowCount += Array.isArray(tmap[k]?.requirements) ? tmap[k].requirements.length : 0;
            const subs = tmap[k]?.subTabs || {};
            for (const sk of Object.keys(subs)) {
              diskRowCount += Array.isArray(subs[sk]?.requirements) ? subs[sk].requirements.length : 0;
            }
          }
        } catch (je: any) {
          mainJsonError = String(je);
          rootCauses.push(`서버.JSON 파싱 오류: ${mainJsonError}`);
        }
      } else {
        rootCauses.push(`지정된 경로(${targetPath})에 메인 서버.JSON 파일이 없습니다.`);
      }

      const versionPath = `${resolvedPath}.version`;
      const versionExists = fs.existsSync(versionPath);
      let serverVersion = 0;
      if (versionExists) {
        serverVersion = parseInt(fs.readFileSync(versionPath, 'utf-8').trim(), 10) || 0;
      }

      const lockPath = `${resolvedPath}.lock`;
      if (fs.existsSync(lockPath)) {
        try {
          const rawCheck = fs.readFileSync(lockPath, 'utf-8').trim();
          if (!rawCheck) {
            fs.unlinkSync(lockPath);
          } else {
            const parsedLock = JSON.parse(rawCheck);
            const ageMs = parsedLock.timestamp ? Date.now() - Number(parsedLock.timestamp) : 999999;
            if (!parsedLock.machine || !parsedLock.pid || ageMs > 10000) {
              fs.unlinkSync(lockPath);
            }
          }
        } catch {
          try { fs.unlinkSync(lockPath); } catch {}
        }
      }
      const lockExists = fs.existsSync(lockPath);
      let lockOwnerMachine = '';
      let lockOwnerPid = 0;
      let lockAgeSecs = 0;
      let lockRaw = '';
      if (lockExists) {
        try {
          lockRaw = fs.readFileSync(lockPath, 'utf-8').trim();
          const lj = JSON.parse(lockRaw);
          lockOwnerMachine = lj.machine || 'Unknown';
          lockOwnerPid = lj.pid || 0;
          if (lj.timestamp) lockAgeSecs = Math.max(0, Math.round((Date.now() - Number(lj.timestamp)) / 1000));
        } catch {}
        rootCauses.push(`잠금 파일(.lock) 점유 중: ${lockOwnerMachine} (PID: ${lockOwnerPid})`);
      }

      const bakPath = `${resolvedPath}.bak`;
      const safeguardPath = `${resolvedPath}.safeguard.bak`;
      const bakSize = fs.existsSync(bakPath) ? fs.statSync(bakPath).size : 0;
      const safeguardSize = fs.existsSync(safeguardPath) ? fs.statSync(safeguardPath).size : 0;

      const versionState = !versionExists
        ? 'VERSION_FILE_MISSING'
        : clientVersion === 0
        ? 'CLIENT_UNINITIALIZED'
        : serverVersion > clientVersion
        ? 'SERVER_NEWER_CONFLICT'
        : serverVersion === clientVersion
        ? 'MATCH'
        : 'CLIENT_AHEAD';

      if (versionState === 'SERVER_NEWER_CONFLICT') {
        rootCauses.push(`버전 충돌(VERSION_CONFLICT): 내 기준 버전(${clientVersion}) < 서버 버전(${serverVersion})`);
      }

      const verdict = (!writeProbeOk || !mainExists || !mainValidJson)
        ? 'CRITICAL_BLOCKED'
        : (lockExists || versionState === 'SERVER_NEWER_CONFLICT')
        ? 'WARNING_CONFLICT_OR_LOCKED'
        : 'HEALTHY';

      if (rootCauses.length === 0) {
        rootCauses.push('현재 서버.JSON 경로의 쓰기 권한 및 잠금/버전 상태가 모두 정상입니다.');
      }

      res.json({
        timestamp: Date.now(),
        targetPath: resolvedPath,
        machineName: 'WebServer',
        pid: process.pid,
        verdict,
        writeProbe: {
          parentExists,
          writeOk: writeProbeOk,
          renameOk: renameProbeOk,
          error: writeProbeError,
        },
        mainFile: {
          exists: mainExists,
          sizeBytes: mainSize,
          clientPayloadBytes: clientPayloadLen,
          sizeDiffBytes: clientPayloadLen - mainSize,
          mtimeMs: mainMtimeMs,
          isReadOnly: false,
          isValidJson: mainValidJson,
          jsonError: mainJsonError,
          diskTabCount,
          diskRowCount,
        },
        versionStatus: {
          versionFileExists: versionExists,
          serverVersion,
          clientVersion,
          state: versionState,
        },
        lockStatus: {
          lockExists,
          lockPath,
          ownerMachine: lockOwnerMachine,
          ownerPid: lockOwnerPid,
          ageSeconds: lockAgeSecs,
          rawContent: lockRaw,
        },
        backupStatus: {
          bakExists: fs.existsSync(bakPath),
          bakSizeBytes: bakSize,
          safeguardExists: fs.existsSync(safeguardPath),
          safeguardSizeBytes: safeguardSize,
          hadLegacyRollbackRisk: safeguardSize > 0 && mainSize > 0 && (mainSize < 100000 || mainSize < safeguardSize / 2),
        },
        rootCauses,
        recommendations,
      });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  };

  app.post('/api/diagnose-save', handleDiagnoseSave);
  app.post('/api/diagnose-save-state', handleDiagnoseSave);

  app.post('/api/force-save-to-path', (req, res) => {
    try {
      const { filePath, data } = req.body || {};
      const resolvedPath = resolveServerDataFilePath(filePath, true);
      const dir = path.dirname(resolvedPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const serialized = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
      // Verify JSON validity
      JSON.parse(serialized);

      const lockPath = `${resolvedPath}.lock`;
      const versionPath = `${resolvedPath}.version`;
      const bakPath = `${resolvedPath}.bak`;
      const safeguardPath = `${resolvedPath}.safeguard.bak`;

      const steps: string[] = [];
      if (fs.existsSync(lockPath)) {
        try { fs.unlinkSync(lockPath); } catch {}
        steps.push('잔존 .lock 잠금 파일 강제 해제 완료');
      }

      fs.writeFileSync(resolvedPath, serialized, 'utf-8');
      steps.push(`서버.JSON 데이터 강제 덮어쓰기 완료 (${Buffer.byteLength(serialized, 'utf-8')} bytes)`);

      try {
        fs.copyFileSync(resolvedPath, bakPath);
        fs.copyFileSync(resolvedPath, safeguardPath);
        steps.push('.bak 및 .safeguard.bak 백업본 동기화 완료 (롤백 차단)');
      } catch {}

      let prevVer = 1;
      try {
        if (fs.existsSync(versionPath)) {
          prevVer = parseInt(fs.readFileSync(versionPath, 'utf-8').trim(), 10) || 1;
        }
      } catch {}
      const newVersion = prevVer + 1;
      fs.writeFileSync(versionPath, String(newVersion), 'utf-8');
      mirrorDefaultServerJsonWrite(resolvedPath, serialized, newVersion);
      steps.push(`서버 버전(.version) 강제 갱신 완료: v${prevVer} -> v${newVersion}`);

      const readBack = fs.readFileSync(resolvedPath, 'utf-8');
      const diskBytes = Buffer.byteLength(readBack, 'utf-8');
      JSON.parse(readBack);
      steps.push(`디스크 실물 Read-Back 검증 통과 (${diskBytes} bytes)`);

      res.json({
        success: true,
        targetPath: resolvedPath,
        writeMethod: 'DIRECT_FORCE_WRITE',
        previousVersion: prevVer,
        newVersion,
        writtenBytes: Buffer.byteLength(serialized, 'utf-8'),
        diskVerifiedBytes: diskBytes,
        verifiedOnDisk: true,
        steps,
        timestamp: Date.now(),
      });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  const readJsonWithBackupFallback = (resolvedPath: string): { parsed: any; version: number } => {
    const versionFile = `${resolvedPath}.version`;
    let version = 1;
    try {
      if (fs.existsSync(versionFile)) {
        version = parseInt(fs.readFileSync(versionFile, 'utf-8').trim(), 10) || 1;
      }
    } catch {}

    const candidates = [
      resolvedPath,
      `${resolvedPath}.bak`,
      `${resolvedPath}.safeguard.bak`,
      dataJsonPath,
      workspaceActivePath,
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        try {
          const raw = fs.readFileSync(candidate, 'utf-8').trim();
          if (raw.length > 0) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              return { parsed, version };
            }
          }
        } catch {}
      }
    }
    return { parsed: {}, version };
  };

  app.post('/api/load-from-path', (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      const { filePath } = req.body || {};
      const resolvedPath = resolveServerDataFilePath(filePath, false);
      if (!fs.existsSync(resolvedPath)) {
        return res.status(404).json({ error: 'File not found' });
      }
      const { parsed, version } = readJsonWithBackupFallback(resolvedPath);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        parsed._serverVersion = version;
        parsed._resolvedPath = resolvedPath;
      }
      res.json(parsed);
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  app.get('/api/read-from-path', (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      const reqPath = (req.query.filePath as string) || (req.query.path as string) || 'data/workspace_active.json';
      const resolvedPath = resolveServerDataFilePath(reqPath, false);
      if (!fs.existsSync(resolvedPath)) {
        return res.status(404).json({ error: 'File not found' });
      }
      const { parsed, version } = readJsonWithBackupFallback(resolvedPath);
      res.json({
        success: true,
        targetPath: resolvedPath,
        version,
        content: parsed,
      });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  app.post('/api/import-to-shared', (req, res) => {
    try {
      const { state } = req.body;
      let activePath = workspaceActivePath;
      if (fs.existsSync(serverConfigPath)) {
        try {
          const config = JSON.parse(fs.readFileSync(serverConfigPath, 'utf-8'));
          if (config.activeDataPath) {
            activePath = resolveServerDataFilePath(config.activeDataPath, true);
          }
        } catch {}
      }
      const dir = path.dirname(activePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const serialized = JSON.stringify(state, null, 2);
      fs.writeFileSync(activePath, serialized, 'utf-8');
      mirrorDefaultServerJsonWrite(activePath, serialized, 1);

      io.emit('force-reload-data');
      res.json({ success: true, activeDataPath: activePath });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  // Helper: 2-stage physical verification against main JSON file on disk
  const verifyDeltaAgainstMainJson = (
    mainRoot: any,
    delta: any,
    requireExactValue: boolean
  ): { ok: boolean; reason: string } => {
    const tabIdRaw = String(delta?.tabId || '');
    const rowId = String(delta?.rowId || '');
    const colId = String(delta?.colId || '');
    const newVal = String(delta?.newValue ?? '');
    const recordType = String(delta?.recordType || '');

    if (!tabIdRaw || !rowId || rowId === 'CURRENT_BATCH' || colId === 'all') {
      return { ok: true, reason: 'batch_ok' };
    }

    const tabDataMap = mainRoot?.tabDataMap;
    if (!tabDataMap || typeof tabDataMap !== 'object') {
      return { ok: false, reason: 'MAIN_JSON_NO_TAB_DATA_MAP' };
    }

    let tabObj: any = null;
    if (tabIdRaw.includes(':')) {
      const [baseTab, subTab] = tabIdRaw.split(':');
      tabObj = tabDataMap[baseTab]?.subTabs?.[subTab];
    } else {
      tabObj = tabDataMap[tabIdRaw];
    }

    if (!tabObj || typeof tabObj !== 'object') {
      return { ok: false, reason: `MAIN_JSON_MISSING_TAB:${tabIdRaw}` };
    }

    const isColumnSpec =
      recordType === 'column_spec' ||
      colId === '__new_spec_row__' ||
      colId === '__deleted_spec_row__' ||
      (rowId.startsWith('SPEC-') && ['label', 'description', 'formula', 'memo'].includes(colId));

    if (isColumnSpec) {
      const colsArr = Array.isArray(tabObj.columns) ? tabObj.columns : null;
      if (!colsArr) {
        return { ok: false, reason: `MAIN_JSON_NO_COLUMNS:${tabIdRaw}` };
      }

      if (colId === '__deleted_spec_row__') {
        const stillExists = colsArr.some((c: any) => c && c.id === rowId);
        return stillExists
          ? { ok: false, reason: `SPEC_ROW_STILL_EXISTS:${rowId}` }
          : { ok: true, reason: 'deleted_spec_verified' };
      }

      const colItem = colsArr.find((c: any) => c && c.id === rowId);
      if (!colItem) {
        return { ok: false, reason: `MAIN_JSON_SPEC_ROW_MISSING:${rowId}` };
      }

      if (tabIdRaw === 'ship_info' && colId === '__new_spec_row__') {
        const visArr = tabObj.shipInfoConfig?.visibleRowIds;
        if (Array.isArray(visArr) && !visArr.includes(rowId)) {
          return { ok: false, reason: `SHIP_INFO_VISIBLE_ROW_IDS_MISSING:${rowId}` };
        }
      }

      if (requireExactValue && ['label', 'description', 'formula', 'memo'].includes(colId)) {
        const diskVal = String(colItem[colId] ?? '');
        if (diskVal !== newVal) {
          return {
            ok: false,
            reason: `MAIN_JSON_SPEC_VAL_MISMATCH:${rowId}.${colId} (disk='${diskVal}', expected='${newVal}')`,
          };
        }
      }

      return { ok: true, reason: 'spec_row_verified' };
    }

    const reqsArr = Array.isArray(tabObj.requirements) ? tabObj.requirements : null;
    if (!reqsArr) {
      return { ok: false, reason: `MAIN_JSON_NO_REQUIREMENTS:${tabIdRaw}` };
    }

    if (colId === '__deleted_row__') {
      const stillExists = reqsArr.some((r: any) => r && r.id === rowId);
      return stillExists
        ? { ok: false, reason: `ROW_STILL_EXISTS:${rowId}` }
        : { ok: true, reason: 'deleted_row_verified' };
    }

    const reqItem = reqsArr.find((r: any) => r && r.id === rowId);
    if (!reqItem) {
      return { ok: false, reason: `MAIN_JSON_ROW_MISSING:${rowId}` };
    }

    if (colId === '__new_row__' || !requireExactValue) {
      return { ok: true, reason: 'row_exists_verified' };
    }

    const rawVal =
      reqItem.customColumns && colId in reqItem.customColumns
        ? reqItem.customColumns[colId]
        : reqItem[colId];
    const diskValStr =
      typeof rawVal === 'object' && rawVal !== null ? JSON.stringify(rawVal) : String(rawVal ?? '');

    if (diskValStr !== newVal) {
      return {
        ok: false,
        reason: `MAIN_JSON_CELL_MISMATCH:${rowId}.${colId} (disk='${diskValStr}', expected='${newVal}')`,
      };
    }

    return { ok: true, reason: 'cell_verified' };
  };

  // Delta append & live audit endpoints for web/preview environment
  app.post('/api/delta/append', (req, res) => {
    try {
      const { projectPath, userId, userName, deltas } = req.body;
      const targetDir = path.join(dataDir, 'deltas');
      if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

      const safeUserId = String(userId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
      const userDeltaFile = path.join(targetDir, `user_${safeUserId}.jsonl`);

      const now = Date.now();
      const opIds: string[] = [];
      const normalizedDeltas: any[] = [];
      let appendContent = '';

      for (const d of deltas || []) {
        const opId = d.opId || `${safeUserId}_${now}_${Math.floor(Math.random() * 10000)}`;
        opIds.push(opId);
        const enriched = {
          ...d,
          opId,
          serverTimestamp: now,
          userId,
          userName,
          machine: 'WebServer'
        };
        normalizedDeltas.push(enriched);
        appendContent += JSON.stringify(enriched) + '\n';
      }

      if (appendContent) {
        fs.appendFileSync(userDeltaFile, appendContent);
      }

      // 1단계: .jsonl Read-Back 검증
      const verifyContent = fs.existsSync(userDeltaFile) ? fs.readFileSync(userDeltaFile, 'utf-8') : '';
      const verifiedOpIds = opIds.filter((id) => verifyContent.includes(id));
      const missingOpIds = opIds.filter((id) => !verifyContent.includes(id));

      // 2단계: 메인 JSON 실물 대조 검증
      const mainJsonPath = projectPath
        ? path.isAbsolute(projectPath)
          ? projectPath
          : path.join(process.cwd(), projectPath)
        : path.join(dataDir, 'workspace_active.json');

      const mainJsonVerifiedOpIds: string[] = [];
      const missingFromMainJson: any[] = [];

      const latestOpForTarget = new Map<string, string>();
      for (const d of normalizedDeltas) {
        latestOpForTarget.set(`${d.tabId || ''}|${d.rowId || ''}|${d.colId || ''}`, d.opId);
      }

      try {
        if (fs.existsSync(mainJsonPath)) {
          const mainRoot = JSON.parse(fs.readFileSync(mainJsonPath, 'utf-8'));
          for (const d of normalizedDeltas) {
            const key = `${d.tabId || ''}|${d.rowId || ''}|${d.colId || ''}`;
            const isLatest = latestOpForTarget.get(key) === d.opId;
            const check = verifyDeltaAgainstMainJson(mainRoot, d, isLatest);
            if (check.ok) {
              mainJsonVerifiedOpIds.push(d.opId);
            } else {
              missingFromMainJson.push({
                opId: d.opId,
                tabId: d.tabId,
                rowId: d.rowId,
                colId: d.colId,
                reason: check.reason,
              });
            }
          }
        } else {
          opIds.forEach((opId) =>
            missingFromMainJson.push({ opId, reason: 'MAIN_JSON_FILE_NOT_FOUND' })
          );
        }
      } catch (parseErr) {
        opIds.forEach((opId) =>
          missingFromMainJson.push({ opId, reason: `MAIN_JSON_PARSE_ERROR:${String(parseErr)}` })
        );
      }

      const verified = missingOpIds.length === 0 && missingFromMainJson.length === 0;

      // Read current .version without incrementing again (since save-to-path already incremented it)
      const versionFile = path.join(dataDir, 'workspace_active.json.version');
      let curVer = 1;
      try {
        if (fs.existsSync(versionFile)) curVer = parseInt(fs.readFileSync(versionFile, 'utf-8').trim(), 10) || 1;
      } catch {}

      res.json({
        success: true,
        writtenCount: opIds.length,
        opIds,
        verifiedOpIds,
        mainJsonVerifiedOpIds,
        missingOpIds,
        missingFromMainJson,
        verified,
        newVersion: curVer,
        serverTimestamp: now
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/delta/verify', (req, res) => {
    try {
      const { projectPath, userId, opIds } = req.body;
      const safeUserId = String(userId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
      const userDeltaFile = path.join(dataDir, 'deltas', `user_${safeUserId}.jsonl`);

      if (!fs.existsSync(userDeltaFile)) {
        return res.json({
          fileExists: false,
          verifiedCount: 0,
          verifiedOpIds: [],
          mainJsonVerifiedOpIds: [],
        });
      }

      const content = fs.readFileSync(userDeltaFile, 'utf-8');
      const deltaMap = new Map<string, any>();
      const latestOpForTarget = new Map<string, string>();

      content.split('\n').forEach((line) => {
        if (!line.trim()) return;
        try {
          const parsed = JSON.parse(line);
          if (parsed && parsed.opId) {
            deltaMap.set(parsed.opId, parsed);
            latestOpForTarget.set(
              `${parsed.tabId || ''}|${parsed.rowId || ''}|${parsed.colId || ''}`,
              parsed.opId
            );
          }
        } catch {}
      });

      const mainJsonPath = projectPath
        ? path.isAbsolute(projectPath)
          ? projectPath
          : path.join(process.cwd(), projectPath)
        : path.join(dataDir, 'workspace_active.json');

      let mainRoot: any = null;
      try {
        if (fs.existsSync(mainJsonPath)) {
          mainRoot = JSON.parse(fs.readFileSync(mainJsonPath, 'utf-8'));
        }
      } catch {}

      const verifiedOpIds: string[] = [];
      const mainJsonVerifiedOpIds: string[] = [];
      const missingFromMainJson: any[] = [];

      for (const id of opIds || []) {
        const dVal = deltaMap.get(id);
        if (dVal) {
          verifiedOpIds.push(id);
          if (mainRoot) {
            const key = `${dVal.tabId || ''}|${dVal.rowId || ''}|${dVal.colId || ''}`;
            const isLatest = latestOpForTarget.get(key) === id;
            const check = verifyDeltaAgainstMainJson(mainRoot, dVal, isLatest);
            if (check.ok) {
              mainJsonVerifiedOpIds.push(id);
            } else {
              missingFromMainJson.push({
                opId: id,
                tabId: dVal.tabId,
                rowId: dVal.rowId,
                colId: dVal.colId,
                reason: check.reason,
              });
            }
          }
        } else if (content.includes(id)) {
          verifiedOpIds.push(id);
          mainJsonVerifiedOpIds.push(id);
        }
      }

      res.json({
        fileExists: true,
        verifiedCount: mainJsonVerifiedOpIds.length,
        totalChecked: (opIds || []).length,
        verifiedOpIds,
        mainJsonVerifiedOpIds,
        missingFromMainJson,
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // 4. Changelog APIs
  app.post('/api/append-changelog', (req, res) => {
    try {
      const { projectPath, log } = req.body;
      const parentDir = path.dirname(projectPath) || process.cwd();
      const changelogDir = path.join(parentDir, 'changelogs');
      if (!fs.existsSync(changelogDir)) {
         fs.mkdirSync(changelogDir, { recursive: true });
      }
      
      const today = new Date().toISOString().split('T')[0];
      const filepath = path.join(changelogDir, `${today}.jsonl`);
      
      fs.appendFileSync(filepath, JSON.stringify(log) + '\n');
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  app.post('/api/export-excel', (req, res) => handleExportExcel(req, res, serverConfigPath));

  // 4-1. Excel COM Bridge & 3-Way Merge Snapshot APIs
  const snapshotsDir = path.join(dataDir, 'snapshots');
  const openComDir = path.join(dataDir, 'open_excel_com');
  if (!fs.existsSync(snapshotsDir)) fs.mkdirSync(snapshotsDir, { recursive: true });
  if (!fs.existsSync(openComDir)) fs.mkdirSync(openComDir, { recursive: true });

  app.post('/api/excel-com/save-snapshot', (req, res) => {
    try {
      const { tabId, snapshotId, snapshot } = req.body;
      const safeTab = String(tabId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeId = String(snapshotId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
      const payloadStr = typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot);
      fs.writeFileSync(path.join(snapshotsDir, `excel_snapshot_${safeTab}_latest.json`), payloadStr);
      fs.writeFileSync(path.join(snapshotsDir, `excel_snapshot_${safeTab}_${safeId}.json`), payloadStr);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/excel-com/load-snapshot', (req, res) => {
    try {
      const { tabId, snapshotId } = req.body;
      const safeTab = String(tabId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
      if (snapshotId) {
        const safeId = String(snapshotId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const idFile = path.join(snapshotsDir, `excel_snapshot_${safeTab}_${safeId}.json`);
        if (fs.existsSync(idFile)) {
          return res.json({ snapshot: JSON.parse(fs.readFileSync(idFile, 'utf-8')) });
        }
      }
      const latestFile = path.join(snapshotsDir, `excel_snapshot_${safeTab}_latest.json`);
      if (fs.existsSync(latestFile)) {
        return res.json({ snapshot: JSON.parse(fs.readFileSync(latestFile, 'utf-8')) });
      }
      res.json({ snapshot: null });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/excel-com/save-open-workbook', (req, res) => {
    try {
      const { workbookName, payload } = req.body;
      const safeName = String(workbookName || 'Workbook.xlsx').replace(/[^a-zA-Z0-9_.\-가-힣]/g, '_');
      fs.writeFileSync(path.join(openComDir, `${safeName}.json`), JSON.stringify(payload, null, 2));
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.get('/api/excel-com/list-workbooks', async (_req, res) => {
    try {
      const workbooks: any[] = [];
      if (fs.existsSync(openComDir)) {
        const files = fs.readdirSync(openComDir).filter(f => f.endsWith('.json'));
        for (const f of files) {
          try {
            const parsed = JSON.parse(fs.readFileSync(path.join(openComDir, f), 'utf-8'));
            workbooks.push({
              name: parsed.workbookName || f.replace(/\.json$/, ''),
              fullName: parsed.fullName || `C:\\Users\\Engineer\\Documents\\${parsed.workbookName || f.replace(/\.json$/, '')}`,
              sheetNames: (parsed.sheets || []).map((s: any) => s.sheetName),
              hasMetaSheet: Boolean(parsed.metaSnapshot),
              metaPreview: parsed.metaSnapshot ? {
                snapshotId: parsed.metaSnapshot.snapshotId,
                tabId: parsed.metaSnapshot.tabId,
                exportedAt: parsed.metaSnapshot.exportedAt,
              } : null,
              isSimulatedMemory: true,
            });
          } catch {}
        }
      }
      res.json({
        status: 'success',
        comAvailable: true,
        excelRunning: workbooks.length > 0,
        workbooks,
      });
    } catch (err) {
      res.status(500).json({ status: 'error', message: String(err), workbooks: [] });
    }
  });

  app.post('/api/excel-com/extract', async (req, res) => {
    try {
      const { workbookName } = req.body;
      if (fs.existsSync(openComDir)) {
        const files = fs.readdirSync(openComDir).filter(f => f.endsWith('.json'));
        for (const f of files) {
          try {
            const parsed = JSON.parse(fs.readFileSync(path.join(openComDir, f), 'utf-8'));
            if (!workbookName || parsed.workbookName === workbookName || f.replace(/\.json$/, '') === workbookName) {
              return res.json({
                status: 'success',
                ...parsed,
              });
            }
          } catch {}
        }
      }
      res.status(404).json({ status: 'error', message: '열려 있는 Excel COM 워크북을 찾을 수 없습니다.' });
    } catch (err) {
      res.status(500).json({ status: 'error', message: String(err) });
    }
  });

  app.post('/api/read-changelog', (req, res) => {
    try {
      const { projectPath, date } = req.body;
      const today = date || new Date().toISOString().split('T')[0];
      const parentDir = path.dirname(projectPath) || process.cwd();
      const filepath = path.join(parentDir, 'changelogs', `${today}.jsonl`);
      
      if (!fs.existsSync(filepath)) {
        return res.json([]);
      }
      
      const lines = fs.readFileSync(filepath, 'utf-8').split('\n').filter(Boolean);
      const parsedLogs = lines.map(line => {
        try {
          return JSON.parse(line);
        } catch (e) {
          return null;
        }
      }).filter(Boolean);
      
      res.json(parsedLogs);
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  // 4-B. 3-App Multi-Process Stress Test Journal APIs (Web Fallback)
  const getStressJournalsDir = (projectPath?: string) => {
    const baseDir = projectPath && projectPath.trim()
      ? path.dirname(path.isAbsolute(projectPath) ? projectPath : path.join(process.cwd(), projectPath))
      : dataDir;
    const jDir = path.join(baseDir, 'stress_journals');
    if (!fs.existsSync(jDir)) {
      fs.mkdirSync(jDir, { recursive: true });
    }
    return jDir;
  };

  app.post('/api/stress-journal/append', (req, res) => {
    try {
      const { projectPath, appId, entry } = req.body;
      const jDir = getStressJournalsDir(projectPath);
      const safeAppId = String(appId || 'APP-1').replace(/[^a-zA-Z0-9_-]/g, '_');
      const journalFile = path.join(jDir, `journal_${safeAppId}.json`);
      const parsedEntry = typeof entry === 'string' ? JSON.parse(entry) : entry;

      let entries: any[] = [];
      if (fs.existsSync(journalFile)) {
        try {
          entries = JSON.parse(fs.readFileSync(journalFile, 'utf-8'));
          if (!Array.isArray(entries)) entries = [];
        } catch {
          entries = [];
        }
      }

      if (parsedEntry && parsedEntry.opId) {
        const idx = entries.findIndex((x: any) => x && x.opId === parsedEntry.opId);
        if (idx !== -1) {
          entries[idx] = parsedEntry;
        } else {
          entries.push(parsedEntry);
        }
      } else if (parsedEntry) {
        entries.push(parsedEntry);
      }

      fs.writeFileSync(journalFile, JSON.stringify(entries, null, 2));
      res.json({
        success: true,
        appId: safeAppId,
        totalEntries: entries.length,
        journalPath: journalFile,
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/stress-journal/read-all', (req, res) => {
    try {
      const { projectPath } = req.body || {};
      const jDir = getStressJournalsDir(projectPath);
      const allEntries: any[] = [];
      const byApp: Record<string, any[]> = {};

      if (fs.existsSync(jDir)) {
        const files = fs.readdirSync(jDir).filter(f => f.startsWith('journal_') && f.endsWith('.json'));
        for (const fname of files) {
          const appKey = fname.replace(/^journal_/, '').replace(/\.json$/, '');
          try {
            const arr = JSON.parse(fs.readFileSync(path.join(jDir, fname), 'utf-8'));
            if (Array.isArray(arr)) {
              byApp[appKey] = arr;
              allEntries.push(...arr);
            }
          } catch {}
        }
      }

      allEntries.sort((a, b) => Number(a?.timestamp || 0) - Number(b?.timestamp || 0));
      res.json({
        entries: allEntries,
        byApp,
        journalsDir: jDir,
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/stress-journal/clear', (req, res) => {
    try {
      const { projectPath, appId } = req.body || {};
      const jDir = getStressJournalsDir(projectPath);
      let removedCount = 0;

      if (fs.existsSync(jDir)) {
        if (appId && String(appId).trim()) {
          const safeAppId = String(appId).replace(/[^a-zA-Z0-9_-]/g, '_');
          const targetFile = path.join(jDir, `journal_${safeAppId}.json`);
          if (fs.existsSync(targetFile)) {
            fs.unlinkSync(targetFile);
            removedCount++;
          }
        } else {
          const files = fs.readdirSync(jDir).filter(f => f.startsWith('journal_') && f.endsWith('.json'));
          for (const fname of files) {
            fs.unlinkSync(path.join(jDir, fname));
            removedCount++;
          }
        }
      }

      res.json({
        success: true,
        removedFiles: removedCount,
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // Helper: Strip any static <script id="offline-data-bundle">window.OFFLINE_DATA = ...</script>
  // so exported HTML bundles always load and save the server's (data).json in Tauri/server environments.
  const stripOfflineStateFromHtml = (rawHtml: string): string => {
    const buildTag = (inner: string) => ['<', inner, '>'].join('');
    const openMarker = buildTag('script id="offline-data-bundle"');
    const closeMarker = buildTag('/script');
    const headCloseTag = buildTag('/head');
    const headCloseIdx = rawHtml.lastIndexOf(headCloseTag);
    const searchStart = headCloseIdx !== -1 ? headCloseIdx : 0;
    const tail = rawHtml.slice(searchStart);
    const existingStartInTail = tail.indexOf(openMarker);
    if (existingStartInTail !== -1) {
      const existingEndInTail = tail.indexOf(closeMarker, existingStartInTail + openMarker.length);
      if (existingEndInTail !== -1) {
        const absStart = searchStart + existingStartInTail;
        const absEnd = searchStart + existingEndInTail + closeMarker.length;
        return rawHtml.slice(0, absStart) + rawHtml.slice(absEnd);
      }
    }
    return rawHtml;
  };

  // 5. Offline Build API (Supports 'index', 'pdf', and 'hulloutf' targets)
  app.post('/api/download-offline', async (req, res) => {
    try {
      const { target } = req.body || {};
      const isPdfTarget = target === 'pdf';
      const isHullOutfTarget = target === 'hulloutf' || target === 'hullouft';

      if (isPdfTarget) {
        const distPdfPath = path.join(process.cwd(), 'dist', 'pdf.html');
        if (!fs.existsSync(distPdfPath)) {
          await build({
            configFile: path.join(process.cwd(), 'vite.pdf.config.ts'),
            build: {
              emptyOutDir: false,
            },
          });
        }
        const pdfHtml = await fsPromises.readFile(distPdfPath, 'utf-8');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="pdf.html"');
        return res.send(pdfHtml);
      }

      if (isHullOutfTarget) {
        const distHullPath = path.join(process.cwd(), 'dist', 'hulloutf.html');
        const srcHullPath = path.join(process.cwd(), 'src', 'HullOutfApp.tsx');
        const needRebuildHull =
          !fs.existsSync(distHullPath) ||
          (fs.existsSync(srcHullPath) && fs.statSync(srcHullPath).mtimeMs > fs.statSync(distHullPath).mtimeMs);
        if (needRebuildHull) {
          await build({
            configFile: path.join(process.cwd(), 'vite.hulloutf.config.ts'),
            build: {
              emptyOutDir: false,
            },
          });
        }
        let hullHtml = await fsPromises.readFile(distHullPath, 'utf-8');
        hullHtml = stripOfflineStateFromHtml(hullHtml);

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="hulloutf.html"');
        return res.send(hullHtml);
      }

      // Default: Main app index.html (clean single-file bundle without window.OFFLINE_DATA override)
      const distIndexPath = path.join(process.cwd(), 'dist', 'index.html');
      const srcAppPath = path.join(process.cwd(), 'src', 'App.tsx');
      const needRebuildIndex =
        !fs.existsSync(distIndexPath) ||
        (fs.existsSync(srcAppPath) && fs.statSync(srcAppPath).mtimeMs > fs.statSync(distIndexPath).mtimeMs);
      if (needRebuildIndex) {
        await build({
          configFile: path.join(process.cwd(), 'vite.config.ts'),
          build: {
            emptyOutDir: false,
          },
        });
      }
      let html = await fsPromises.readFile(distIndexPath, 'utf-8');
      html = stripOfflineStateFromHtml(html);

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="index.html"');
      res.send(html);
    } catch (error) {
      console.error('Download offline build error:', error);
      res.status(500).json({ error: String(error) });
    }
  });

  app.get('/api/download-pdf-html', async (req, res) => {
    try {
      const distPdfPath = path.join(process.cwd(), 'dist', 'pdf.html');
      if (!fs.existsSync(distPdfPath)) {
        await build({
          configFile: path.join(process.cwd(), 'vite.pdf.config.ts'),
          build: {
            emptyOutDir: false,
          },
        });
      }
      const pdfHtml = await fsPromises.readFile(distPdfPath, 'utf-8');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="pdf.html"');
      res.send(pdfHtml);
    } catch (error) {
      console.error('Download PDF html error:', error);
      res.status(500).json({ error: String(error) });
    }
  });

  app.get('/api/download-hulloutf-html', async (req, res) => {
    try {
      const distHullPath = path.join(process.cwd(), 'dist', 'hulloutf.html');
      if (!fs.existsSync(distHullPath)) {
        await build({
          configFile: path.join(process.cwd(), 'vite.hulloutf.config.ts'),
          build: {
            emptyOutDir: false,
          },
        });
      }
      let hullHtml = await fsPromises.readFile(distHullPath, 'utf-8');
      hullHtml = stripOfflineStateFromHtml(hullHtml);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="hulloutf.html"');
      res.send(hullHtml);
    } catch (error) {
      console.error('Download HULLOUTF html error:', error);
      res.status(500).json({ error: String(error) });
    }
  });

  // 6. Vite Express route handling
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    
    // Explicitly handle /pdf.html in dev mode to ensure it serves the Vite-transformed pdf.html
    app.get('/pdf.html', async (req, res, next) => {
      try {
        const url = req.originalUrl;
        const pdfHtmlPath = path.join(process.cwd(), 'pdf.html');
        if (fs.existsSync(pdfHtmlPath)) {
          let template = await fsPromises.readFile(pdfHtmlPath, 'utf-8');
          template = await vite.transformIndexHtml(url, template);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
          return;
        }
        next();
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });

    // Explicitly handle /hulloutf.html and /hullouft.html in dev mode
    app.get(['/hulloutf.html', '/hullouft.html'], async (req, res, next) => {
      try {
        const url = req.originalUrl;
        const hullHtmlPath = path.join(process.cwd(), 'hulloutf.html');
        if (fs.existsSync(hullHtmlPath)) {
          let template = await fsPromises.readFile(hullHtmlPath, 'utf-8');
          template = await vite.transformIndexHtml(url, template);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
          return;
        }
        next();
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
