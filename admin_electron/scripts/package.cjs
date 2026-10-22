'use strict';

const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const adminDir = path.resolve(__dirname, '..');
const assetsDir = path.join(adminDir, 'assets');

async function runPackaging() {
  console.log('[Package] Starting TrustNest Admin Electron packaging process...');

  // Step 1: Ensure bundle is fresh
  console.log('[Package] Step 1/3: Compiling application bundle via build.cjs...');
  require('./build.cjs');

  // Step 2: Ensure icons exist
  console.log('[Package] Step 2/3: Verifying application icons...');
  const icoPath = path.join(assetsDir, 'icon.ico');
  const pngPath = path.join(assetsDir, 'icon.png');

  if (!fs.existsSync(icoPath) && fs.existsSync(pngPath)) {
    console.log('[Package] Generating icon.ico from icon.png...');
    execSync('powershell -ExecutionPolicy Bypass -File scripts/convert-icon.ps1', {
      cwd: adminDir,
      stdio: 'inherit',
    });
  }

  // Step 3: Run electron-builder
  console.log('[Package] Step 3/3: Running electron-builder packaging...');
  const builder = require('electron-builder');

  const targets = process.platform === 'win32'
    ? builder.Platform.WINDOWS.createTarget(['nsis', 'portable'], builder.Arch.x64)
    : process.platform === 'darwin'
      ? builder.Platform.MAC.createTarget(['dmg'], builder.Arch.x64, builder.Arch.arm64)
      : builder.Platform.LINUX.createTarget(['AppImage'], builder.Arch.x64);

  const result = await builder.build({
    targets,
    config: {
      appId: 'com.trustnest.admin',
      productName: 'Home Essential & Tools Admin Portal',
      copyright: 'Copyright © 2026 Home Essential & Tools',
      asar: true,
      electronVersion: '44.2.0',
      directories: {
        output: path.join(adminDir, 'release'),
        app: adminDir,
      },
      files: [
        'dist/**/*',
        '!dist/**/*.map',
      ],
      win: {
        target: [
          { target: 'nsis', arch: ['x64'] },
          { target: 'portable', arch: ['x64'] },
        ],
        icon: icoPath,
        requestedExecutionLevel: 'asInvoker',
      },
      nsis: {
        oneClick: false,
        perMachine: true,
        allowToChangeInstallationDirectory: true,
        installerIcon: icoPath,
        uninstallerIcon: icoPath,
        installerHeaderIcon: icoPath,
        createDesktopShortcut: true,
        createStartMenuShortcut: true,
        shortcutName: 'Home Essential & Tools Admin Portal',
      },
      publish: null,
    },
  });

  console.log('[Package] Successfully generated installer artifacts:');
  if (Array.isArray(result)) {
    result.forEach((f) => console.log('  - ' + f));
  }
}

runPackaging().catch((err) => {
  console.error('[Package] Packaging failed:', err);
  process.exit(1);
});
