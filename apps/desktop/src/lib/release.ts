import { version as appVersion } from "../../package.json";

/**
 * The macOS release the download page and its structured data point at. It follows the app
 * version in package.json, which the release bump changes, so the site links the new build
 * as soon as it is deployed. Publish the GitHub release before deploying the site.
 */
const version = `${appVersion}-unsigned`;

export const RELEASE = {
  version,
  tag: `v${version}`,
  repo: "https://github.com/vinchtech/editfiles",
  get page() {
    return `${this.repo}/releases/tag/${this.tag}`;
  },
  get dmg() {
    return `${this.repo}/releases/download/${this.tag}/EditFiles-${this.version}-aarch64.dmg`;
  },
  get zip() {
    return `${this.repo}/releases/download/${this.tag}/EditFiles-${this.version}-aarch64.zip`;
  },
} as const;

/**
 * The Linux release has a tag of its own, because the two apps are not always released together.
 * Its version is written out here, so a version bump without Linux packages keeps the last link
 * that works. Change it after the packages of a new version are on GitHub.
 */
const linuxVersion = "1.3.2";
const linuxFile = (kind: string) =>
  `${RELEASE.repo}/releases/download/v${linuxVersion}-linux/EditFiles-${linuxVersion}-x86_64.${kind}`;

export const LINUX_RELEASE = {
  version: linuxVersion,
  page: `${RELEASE.repo}/releases/tag/v${linuxVersion}-linux`,
  deb: linuxFile("deb"),
  rpm: linuxFile("rpm"),
  appImage: linuxFile("AppImage"),
} as const;
