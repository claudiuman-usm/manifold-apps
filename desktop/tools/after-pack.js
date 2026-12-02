/*
 * electron-builder hook: give the packaged app an ad-hoc signature carrying
 * its own identifier.
 *
 * Without this the app ships with the signature baked into the prebuilt
 * Electron binary, whose identifier is literally "Electron". macOS identifies
 * apps by that signature, so ours looked like every other unsigned Electron
 * app on the Mac — Notification Center never registered it (no permission
 * prompt, no banners) and its menu-bar item had nowhere stable to live.
 *
 * `codesign --sign -` is the free ad-hoc signature: no Apple Developer ID, so
 * Gatekeeper still asks on first open, but the app now has an identity of its
 * own on this Mac.
 */
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');

exports.default = async function afterPack(context) {
    if (context.electronPlatformName !== 'darwin') return;

    // A universal build packs x64 and arm64 first and merges them; signing the
    // halves would make the merge fail, so only the merged app is signed.
    if (!context.appOutDir.endsWith('mac-universal')) return;

    const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
    const id = context.packager.appInfo.id;

    execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--identifier', id, app], { stdio: 'inherit' });

    // codesign reports on stderr, so read that rather than stdout.
    const shown = spawnSync('codesign', ['-dv', app], { encoding: 'utf8' }).stderr || '';
    if (!shown.includes(`Identifier=${id}`)) throw new Error(`codesign kept the wrong identifier:\n${shown}`);
    console.log(`  • ad-hoc signed  identifier=${id}`);
};
