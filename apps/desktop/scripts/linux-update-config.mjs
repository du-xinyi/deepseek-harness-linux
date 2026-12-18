/** Resolve and embed the independent Linux desktop update feed. */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dump } from 'js-yaml'
import { resolveDesktopUpdateChannel } from '@deepseek-ai/dsh-desktop-publisher/desktop-auto-update-environment.mjs'

/** Default generic feed served by the Linux distribution repository. */
export const DEFAULT_LINUX_UPDATE_URL = 'https://github.com/du-xinyi/deepseek-harness-linux/releases/latest/download/'

/**
 * Report whether a Linux build produces the deb package instead of the official AppImage.
 * @param {NodeJS.ProcessEnv} environment - Build settings; package-linux.ts selects deb.
 * @returns {boolean} True when DSH_DESKTOP_LINUX_PACKAGE selects deb; an absent value selects AppImage.
 */
export function packagesLinuxDeb(environment = process.env) {
  const format = environment.DSH_DESKTOP_LINUX_PACKAGE
  if (format !== undefined && format !== 'deb' && format !== 'appimage') {
    throw new Error('desktop package: DSH_DESKTOP_LINUX_PACKAGE must be deb or appimage')
  }
  return format === 'deb'
}

/**
 * Validate a generic Linux feed directory without URL credentials or request parameters.
 * @param {NodeJS.ProcessEnv} environment - Build settings; HTTP is restricted to loopback test servers.
 * @returns {{ publicUrl: string, channel: 'nightly' | 'stable' | 'develop' }} Normalized feed directory and selected channel.
 */
export function resolveLinuxDesktopUpdateConfig(environment = process.env) {
  const value = environment.DSH_DESKTOP_LINUX_UPDATE_URL ?? DEFAULT_LINUX_UPDATE_URL
  let url
  try { url = new URL(value) }
  catch { throw new Error('desktop Linux update: DSH_DESKTOP_LINUX_UPDATE_URL must be an absolute feed directory URL') }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
    || url.username || url.password || url.search || url.hash || value.includes('?') || value.includes('#')) {
    throw new Error('desktop Linux update: feed requires HTTPS, or HTTP loopback, without credentials, query or fragment')
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  // The community feed publishes nightly metadata; the shared resolver defaults to stable.
  const channel = resolveDesktopUpdateChannel({ DSH_DESKTOP_UPDATE_CHANNEL: environment.DSH_DESKTOP_UPDATE_CHANNEL || 'nightly' })
  return { publicUrl: url.href, channel }
}

/**
 * Write the configuration consumed by electron-updater in Linux packages.
 * @param {string} resourcesDir - Assembled application resources directory.
 * @param {{ publicUrl: string, channel: 'nightly' | 'stable' | 'develop' }} update - Validated feed selection.
 * @param {string} updaterCacheDirName - Electron-builder cache directory for this application.
 * @returns {Promise<void>} Resolves after app-update.yml is written.
 */
export async function writeLinuxAppUpdateConfig(resourcesDir, update, updaterCacheDirName) {
  await writeFile(join(resourcesDir, 'app-update.yml'), dump({
    provider: 'generic', url: update.publicUrl, channel: update.channel, updaterCacheDirName,
  }, { lineWidth: -1, noRefs: true }))
}
