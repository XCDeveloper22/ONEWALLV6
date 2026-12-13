import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { HostingFrameworkId } from '../../src/types/hosting';
import { inferMimeType, sanitizeArchivePath, type ValidatedArchiveFile } from './security';

const SAFE_BUILD_COMMANDS: Array<{ pattern: RegExp; bin: string; args: string[] }> = [
  { pattern: /^npm run build$/i, bin: 'npm', args: ['run', 'build'] },
  { pattern: /^npm run export$/i, bin: 'npm', args: ['run', 'export'] },
  { pattern: /^npx vite build$/i, bin: 'npx', args: ['vite', 'build'] },
  { pattern: /^npx astro build$/i, bin: 'npx', args: ['astro', 'build'] },
  { pattern: /^npx next build$/i, bin: 'npx', args: ['next', 'build'] },
  { pattern: /^yarn build$/i, bin: 'yarn', args: ['build'] },
  { pattern: /^pnpm build$/i, bin: 'pnpm', args: ['build'] },
];

export interface IsolatedBuildResult {
  outputFiles: ValidatedArchiveFile[];
  totalOutputBytes: number;
  buildLogs: string[];
  usedIsolatedBuild: boolean;
}

function runIsolatedCommand(params: {
  bin: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  onLog: (line: string) => void;
}): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(params.bin, params.args, {
      cwd: params.cwd,
      env: params.env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    const MAX_CAPTURE = 48_000;
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore kill failures
      }
      reject(new Error(`Build process timed out after ${Math.round(params.timeoutMs / 1000)}s.`));
    }, params.timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (stdout.length < MAX_CAPTURE) {
        stdout += text.slice(0, MAX_CAPTURE - stdout.length);
      }
      const trimmed = text.trim();
      if (trimmed) {
        params.onLog(trimmed.slice(0, 400));
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (stderr.length < MAX_CAPTURE) {
        stderr += text.slice(0, MAX_CAPTURE - stderr.length);
      }
      const trimmed = text.trim();
      if (trimmed) {
        params.onLog(trimmed.slice(0, 400));
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function collectFilesFromDir(rootDir: string, currentDir: string, out: ValidatedArchiveFile[], maxBytes: number): void {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const fullPath = path.resolve(currentDir, entry.name);
    if (!fullPath.startsWith(rootDir + path.sep) && fullPath !== rootDir) continue;
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      collectFilesFromDir(rootDir, fullPath, out, maxBytes);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      const sanitized = sanitizeArchivePath(rel);
      if (!sanitized.ok) continue;
      const buf = fs.readFileSync(fullPath);
      const runningTotal = out.reduce((acc, f) => acc + f.size, 0) + buf.length;
      if (runningTotal > maxBytes) {
        throw new Error('Build output exceeded workspace storage safety limit.');
      }
      out.push({
        path: sanitized.path,
        mimeType: inferMimeType(sanitized.path),
        size: buf.length,
        sha256: crypto.createHash('sha256').update(buf).digest('hex'),
        buffer: buf,
      });
    }
  }
}

export async function runIsolatedBuildWorkspace(params: {
  deploymentId: string;
  files: ValidatedArchiveFile[];
  framework: HostingFrameworkId;
  buildCommand: string;
  outputDirectory: string;
  envVars: Record<string, string>;
  timeoutSeconds: number;
  maxOutputBytes: number;
  onLog: (line: string) => void;
}): Promise<IsolatedBuildResult> {
  const workspaceRoot = path.resolve(os.tmpdir(), 'onewall-host-builds', params.deploymentId.replace(/[^a-zA-Z0-9_-]/g, ''));
  const buildLogs: string[] = [];
  const log = (msg: string) => {
    buildLogs.push(msg);
    params.onLog(msg);
  };

  fs.mkdirSync(workspaceRoot, { recursive: true });

  try {
    // Write every validated file strictly confined inside workspaceRoot
    for (const file of params.files) {
      const targetPath = path.resolve(workspaceRoot, file.path);
      if (!targetPath.startsWith(workspaceRoot + path.sep)) {
        throw new Error(`Blocked path traversal attempt during workspace extraction: ${file.path}`);
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, file.buffer);
    }

    const cleanBuildCmd = params.buildCommand.trim();
    const cleanOutDir = (params.outputDirectory || '.').trim().replace(/^\/+/, '').replace(/\/+$/, '') || '.';
    const hasPkgJson = fs.existsSync(path.resolve(workspaceRoot, 'package.json'));
    const prebuiltOutPath = cleanOutDir === '.' ? workspaceRoot : path.resolve(workspaceRoot, cleanOutDir);
    const hasPrebuiltOutput =
      fs.existsSync(prebuiltOutPath) &&
      fs.existsSync(path.resolve(prebuiltOutPath, 'index.html'));

    let usedIsolatedBuild = false;

    if (params.framework !== 'static' && cleanBuildCmd && hasPkgJson && !hasPrebuiltOutput) {
      const matchedCmd = SAFE_BUILD_COMMANDS.find((entry) => entry.pattern.test(cleanBuildCmd));
      if (!matchedCmd) {
        throw new Error(
          `Build command "${cleanBuildCmd}" is not in the permitted build runner allowlist (allowed: npm run build, npm run export, npx vite build, npx astro build, npx next build, yarn build, pnpm build).`,
        );
      }

      // Scrubbed isolated environment: NEVER pass OneWall server secrets or provider tokens to user builds
      const isolatedEnv: Record<string, string> = {
        PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
        HOME: workspaceRoot,
        TMPDIR: workspaceRoot,
        NODE_ENV: 'production',
        CI: 'true',
      };
      for (const [k, v] of Object.entries(params.envVars)) {
        if (/^[A-Z0-9_]{1,64}$/i.test(k) && !/^(PATH|HOME|NODE_OPTIONS|LD_PRELOAD)$/i.test(k)) {
          isolatedEnv[k] = String(v).slice(0, 4096);
        }
      }

      usedIsolatedBuild = true;
      const timeoutMs = Math.min(Math.max(params.timeoutSeconds, 30), 180) * 1000;

      log('Installing dependencies inside isolated sandbox (--ignore-scripts --no-audit --no-fund)...');
      const installRes = await runIsolatedCommand({
        bin: 'npm',
        args: ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--loglevel=error'],
        cwd: workspaceRoot,
        env: isolatedEnv,
        timeoutMs,
        onLog: log,
      });

      if (installRes.code !== 0) {
        throw new Error(`Dependency installation failed (exit ${installRes.code}): ${(installRes.stderr || installRes.stdout).slice(0, 500)}`);
      }

      log(`Executing isolated build command: ${cleanBuildCmd}`);
      const buildRes = await runIsolatedCommand({
        bin: matchedCmd.bin,
        args: matchedCmd.args,
        cwd: workspaceRoot,
        env: isolatedEnv,
        timeoutMs,
        onLog: log,
      });

      if (buildRes.code !== 0) {
        throw new Error(`Build command failed (exit ${buildRes.code}): ${(buildRes.stderr || buildRes.stdout).slice(0, 500)}`);
      }
    } else if (cleanBuildCmd && hasPrebuiltOutput) {
      log(`Pre-built "${cleanOutDir}/index.html" detected; validating existing production output.`);
    } else {
      log(`Preparing static files from "${cleanOutDir}".`);
    }

    const resolvedOutputDir = cleanOutDir === '.' ? workspaceRoot : path.resolve(workspaceRoot, cleanOutDir);
    if (resolvedOutputDir !== workspaceRoot && !resolvedOutputDir.startsWith(workspaceRoot + path.sep)) {
      throw new Error('Invalid output directory outside workspace.');
    }

    if (!fs.existsSync(resolvedOutputDir)) {
      throw new Error(
        `Configured output directory "${cleanOutDir}" was not found after build. Verify Framework / Output Directory settings.`,
      );
    }

    const outputFiles: ValidatedArchiveFile[] = [];
    collectFilesFromDir(resolvedOutputDir, resolvedOutputDir, outputFiles, params.maxOutputBytes);

    if (outputFiles.length === 0) {
      throw new Error(`Output directory "${cleanOutDir}" is empty.`);
    }

    const hasHtmlEntry = outputFiles.some(
      (f) => f.path.toLowerCase() === 'index.html' || f.path.toLowerCase().endsWith('.html'),
    );
    if (!hasHtmlEntry) {
      throw new Error(`Build output in "${cleanOutDir}" does not contain an index.html or HTML entry page.`);
    }

    const totalOutputBytes = outputFiles.reduce((acc, f) => acc + f.size, 0);
    return {
      outputFiles,
      totalOutputBytes,
      buildLogs,
      usedIsolatedBuild,
    };
  } finally {
    try {
      fs.rmSync(workspaceRoot, { recursive: true, force: true });
    } catch {
      // Best-effort temp cleanup
    }
  }
}
