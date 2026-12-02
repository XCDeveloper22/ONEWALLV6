import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function hasWineInstalled() {
  try {
    execFileSync('which', ['wine'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function run() {
  const distDir = path.join(rootDir, 'dist');
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html not found. Run "npm run build" before packaging Windows binaries.');
  }

  // On Linux hosts without Wine, electron-builder's NsisTarget only tries to invoke Wine
  // unless isMacOsCatalina() returns true, in which case it uses the built-in pure-JS UninstallerReader.
  if (process.platform === 'linux' && !hasWineInstalled()) {
    const macosVersion = require('app-builder-lib/out/util/macosVersion');
    macosVersion.isMacOsCatalina = () => true;
  }

  const builder = require('electron-builder');
  const { Platform, Arch } = builder;

  const customOutDir = process.env.ONEWALL_DESKTOP_OUT_DIR?.trim();
  const buildOptions = {
    targets: Platform.WINDOWS.createTarget(['nsis', 'portable'], Arch.x64),
    config: path.join(rootDir, 'electron-builder.yml'),
  };

  if (customOutDir) {
    buildOptions.config = {
      extends: path.join(rootDir, 'electron-builder.yml'),
      directories: {
        output: customOutDir,
        buildResources: 'electron/resources',
      },
    };
  }

  const artifacts = await builder.build(buildOptions);
  console.log('Windows desktop artifacts generated:');
  for (const artifact of artifacts) {
    console.log(` - ${artifact}`);
  }
}

run().catch((err) => {
  console.error('Windows desktop build failed:', err);
  process.exit(1);
});
