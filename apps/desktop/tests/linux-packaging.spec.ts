import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { resolveLinuxPackageTarget, writeLinuxChannelMetadata } from '../scripts/package-linux.ts'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { DEFAULT_LINUX_UPDATE_URL } from '../scripts/linux-update-config.mjs'
import { desktopBuildVersionPrefix } from '../scripts/desktop-build-version.mjs'

it.each(['x64', 'arm64'] as const)('selects a native Linux %s package', (arch) => {
  expect(resolveLinuxPackageTarget(undefined, 'linux', arch)).toBe(`linux-${arch}`)
  const config = createElectronBuilderConfig({ DSH_DESKTOP_APP_ID: 'com.deepseek.harness', DSH_DESKTOP_LINUX_PACKAGE: 'deb' }, 'linux', arch)
  expect(config.linux).toMatchObject({ executableName: 'deepseek-harness', target: ['deb'] })
  expect(config.linux.icon).toContain(join(`linux-${arch}`, 'icons'))
  expect(config.directories.output).toContain(join(`linux-${arch}`, 'unsigned-artifacts'))
  expect(config.publish).toEqual([{ provider: 'generic', url: DEFAULT_LINUX_UPDATE_URL, channel: 'nightly' }])
  expect(config.extraMetadata).not.toHaveProperty('dshMandatoryUpdatePolicy')
})

it('embeds a newer Linux build version and independently configured update channel', () => {
  const { version: productVersion } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
  const buildVersion = `${desktopBuildVersionPrefix(productVersion)}linux.1`
  const config = createElectronBuilderConfig({
    DSH_DESKTOP_APP_ID: 'com.deepseek.harness',
    DSH_DESKTOP_LINUX_PACKAGE: 'deb',
    DSH_DESKTOP_BUILD_VERSION: buildVersion,
    DSH_DESKTOP_LINUX_UPDATE_URL: 'http://127.0.0.1:3089/releases/',
    DSH_DESKTOP_UPDATE_CHANNEL: 'nightly',
    DSH_DESKTOP_UNSIGNED: '1',
  }, 'linux', 'x64')
  expect(config.extraMetadata).toMatchObject({ version: buildVersion, dshDesktopUpdateChannel: 'nightly' })
  expect(config.extraMetadata).not.toHaveProperty('dshMandatoryUpdatePolicy')
  expect(config.publish).toEqual([{ provider: 'generic', url: 'http://127.0.0.1:3089/releases/', channel: 'nightly' }])
  expect(config.artifactName).toContain('-unsigned.')
  expect(config.detectUpdateChannel).toBe(false)
})

it.each([['x64', '-linux.yml'], ['arm64', '-linux-arm64.yml']] as const)('offers one %s release on every update channel', (arch, suffix) => {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-linux-channels-'))
  try {
    writeFileSync(join(directory, `nightly${suffix}`), 'version: 1.0.0\n')
    writeLinuxChannelMetadata(directory, 'nightly', arch)
    expect(readdirSync(directory).sort()).toEqual([`develop${suffix}`, `nightly${suffix}`, `stable${suffix}`])
    expect(readFileSync(join(directory, `stable${suffix}`), 'utf8')).toBe('version: 1.0.0\n')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

it('rejects an unknown Linux package format', () => {
  expect(() => createElectronBuilderConfig({
    DSH_DESKTOP_APP_ID: 'com.deepseek.harness', DSH_DESKTOP_LINUX_PACKAGE: 'rpm',
  }, 'linux', 'x64')).toThrow('DSH_DESKTOP_LINUX_PACKAGE must be deb or appimage')
})

it('rejects a mismatching host before preparing executable runtimes', () => {
  expect(() => resolveLinuxPackageTarget('linux-arm64', 'linux', 'x64')).toThrow('matching Linux build host')
  expect(() => resolveLinuxPackageTarget('linux-x64', 'darwin', 'x64')).toThrow('matching Linux build host')
  expect(() => resolveLinuxPackageTarget('linux-riscv64', 'linux', 'riscv64')).toThrow('expected linux-x64 or linux-arm64')
})
