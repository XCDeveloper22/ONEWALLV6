import type { FrameworkRecommendation, HostingFrameworkId } from '../../src/types/hosting';
import type { ValidatedArchiveFile } from './security';

export const FRAMEWORK_DEFAULTS: Record<
  HostingFrameworkId,
  {
    label: string;
    defaultBuildCommand: string;
    defaultOutputDir: string;
    description: string;
  }
> = {
  static: {
    label: 'Static HTML / CSS / JS',
    defaultBuildCommand: '',
    defaultOutputDir: '.',
    description: 'Pre-built static assets served directly with index.html.',
  },
  vite: {
    label: 'Vite (React / TS / SPA)',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'dist',
    description: 'Vite bundler outputting production static assets to dist/.',
  },
  'react-cra': {
    label: 'React (Create React App)',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'build',
    description: 'React scripts project outputting static build to build/.',
  },
  vue: {
    label: 'Vue (Vite / Vue CLI)',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'dist',
    description: 'Vue application outputting production bundle to dist/.',
  },
  svelte: {
    label: 'Svelte / SvelteKit Static',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'build',
    description: 'Svelte/SvelteKit project compiled with static adapter.',
  },
  astro: {
    label: 'Astro Static Site',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'dist',
    description: 'Astro project compiled to static HTML/CSS/JS in dist/.',
  },
  'nextjs-static': {
    label: 'Next.js Static Export',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'out',
    description: 'Next.js configured with output: "export" producing out/.',
  },
};

export function detectProjectFramework(files: ValidatedArchiveFile[]): FrameworkRecommendation {
  const pathSet = new Set(files.map((f) => f.path));
  const pkgFile = files.find((f) => f.path === 'package.json');

  // If pre-built dist/index.html or build/index.html exists without package.json, serve that directly
  if (!pkgFile) {
    if (pathSet.has('dist/index.html')) {
      return {
        framework: 'static',
        label: FRAMEWORK_DEFAULTS.static.label,
        confidence: 'high',
        buildCommand: '',
        outputDirectory: 'dist',
        reason: 'Detected pre-built static bundle inside dist/index.html.',
      };
    }
    if (pathSet.has('build/index.html')) {
      return {
        framework: 'static',
        label: FRAMEWORK_DEFAULTS.static.label,
        confidence: 'high',
        buildCommand: '',
        outputDirectory: 'build',
        reason: 'Detected pre-built static bundle inside build/index.html.',
      };
    }
    return {
      framework: 'static',
      label: FRAMEWORK_DEFAULTS.static.label,
      confidence: pathSet.has('index.html') ? 'high' : 'fallback',
      buildCommand: '',
      outputDirectory: '.',
      reason: pathSet.has('index.html')
        ? 'Detected root index.html without package.json build pipeline.'
        : 'Defaulted to static site root directory.',
    };
  }

  let pkg: {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  } = {};

  try {
    pkg = JSON.parse(pkgFile.buffer.toString('utf8')) as typeof pkg;
  } catch {
    return {
      framework: 'static',
      label: FRAMEWORK_DEFAULTS.static.label,
      confidence: 'fallback',
      buildCommand: '',
      outputDirectory: '.',
      reason: 'Could not parse package.json; falling back to static root.',
    };
  }

  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
  };

  if (allDeps.astro || files.some((f) => /^astro\.config\.(?:mjs|js|ts)$/.test(f.path))) {
    return {
      framework: 'astro',
      label: FRAMEWORK_DEFAULTS.astro.label,
      confidence: 'high',
      buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx astro build',
      outputDirectory: 'dist',
      reason: 'Detected Astro dependency/configuration.',
    };
  }

  if (allDeps.next || files.some((f) => /^next\.config\.(?:mjs|js|ts)$/.test(f.path))) {
    return {
      framework: 'nextjs-static',
      label: FRAMEWORK_DEFAULTS['nextjs-static'].label,
      confidence: 'high',
      buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx next build',
      outputDirectory: 'out',
      reason: 'Detected Next.js project; expects static export output in out/.',
    };
  }

  if (allDeps['@sveltejs/kit'] || allDeps.svelte) {
    return {
      framework: 'svelte',
      label: FRAMEWORK_DEFAULTS.svelte.label,
      confidence: 'high',
      buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx vite build',
      outputDirectory: allDeps['@sveltejs/kit'] ? 'build' : 'dist',
      reason: 'Detected Svelte/SvelteKit dependencies.',
    };
  }

  if (allDeps.vue || allDeps['@vue/cli-service']) {
    return {
      framework: 'vue',
      label: FRAMEWORK_DEFAULTS.vue.label,
      confidence: 'high',
      buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx vite build',
      outputDirectory: 'dist',
      reason: 'Detected Vue dependencies in package.json.',
    };
  }

  if (allDeps['react-scripts']) {
    return {
      framework: 'react-cra',
      label: FRAMEWORK_DEFAULTS['react-cra'].label,
      confidence: 'high',
      buildCommand: 'npm run build',
      outputDirectory: 'build',
      reason: 'Detected Create React App (react-scripts).',
    };
  }

  if (allDeps.vite || files.some((f) => /^vite\.config\.(?:mjs|js|ts)$/.test(f.path))) {
    return {
      framework: 'vite',
      label: FRAMEWORK_DEFAULTS.vite.label,
      confidence: 'high',
      buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx vite build',
      outputDirectory: 'dist',
      reason: 'Detected Vite bundler configuration.',
    };
  }

  if (allDeps.react && pkg.scripts?.build) {
    return {
      framework: 'vite',
      label: FRAMEWORK_DEFAULTS.vite.label,
      confidence: 'medium',
      buildCommand: 'npm run build',
      outputDirectory: 'dist',
      reason: 'Detected React project with build script.',
    };
  }

  return {
    framework: 'static',
    label: FRAMEWORK_DEFAULTS.static.label,
    confidence: 'medium',
    buildCommand: pkg.scripts?.build ? 'npm run build' : '',
    outputDirectory: pathSet.has('dist/index.html') ? 'dist' : '.',
    reason: 'General static or pre-built frontend workspace.',
  };
}
